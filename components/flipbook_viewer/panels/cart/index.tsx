"use client";

import { useState, type FormEvent } from "react";
import { ApiRequestError, api_fetch } from "@/common/api_client";
import { format_price } from "@/common/format";
import type { CheckoutCodeResponse, CheckoutVerifyResponse, PlacedOrder } from "@/types/api";
import { CtaButton, TextButton } from "../../reader_ui";
import type { CartItem } from "../../types";
import { CartItems } from "./cart_items";
import { CodeForm } from "./code_form";
import { DetailsForm, type Details } from "./details_form";
import { OrderDone } from "./order_done";
import { read_verified, save_verified } from "./verified_email";

/**
 * The built-in cart and its checkout: cart → details → code (6 digits by email) → done.
 * Draft previews keep a demo checkout: orders only come from published catalogs.
 */

type Step = "cart" | "details" | "code" | "done";

type CartPanelProps = {
  publicationId: string;
  /** Draft preview: a demo checkout, no real orders. */
  preview: boolean;
  /** Settings › Viewer › Online orders. Off: the cart is a shopping list with links to the shop. */
  ordersEnabled: boolean;
  items: CartItem[];
  onChange: (items: CartItem[]) => void;
  onToast: (text: string) => void;
};

const error_message = (error: unknown) => (error instanceof ApiRequestError ? error.message : "Something went wrong. Check your connection and try again.");

export function CartPanel({ publicationId, preview, ordersEnabled, items, onChange, onToast }: CartPanelProps) {
  const [step, set_step] = useState<Step>("cart");
  const [details, set_details] = useState<Details>(() => ({ email: read_verified(publicationId)?.email ?? "", name: "", phone: "", note: "" }));
  const [code_id, set_code_id] = useState<string | null>(null);
  const [test_code, set_test_code] = useState<string | null>(null);
  const [code, set_code] = useState("");
  const [busy, set_busy] = useState(false);
  const [error, set_error] = useState<string | null>(null);
  const [placed, set_placed] = useState<PlacedOrder | null>(null);

  const go_to = (next: Step) => {
    set_error(null);
    set_step(next);
  };

  /** Runs a checkout request with the busy flag on, showing its error if it fails. */
  const run = async (work: () => Promise<void>) => {
    set_error(null);
    set_busy(true);
    try {
      await work();
    } catch (err) {
      set_error(error_message(err));
    } finally {
      set_busy(false);
    }
  };

  const send_code = async (): Promise<void> => {
    const response = await api_fetch<CheckoutCodeResponse>("/v/checkout/code", { method: "POST", body: { publicationId, email: details.email } });
    if (response.verified) {
      // Email codes are off: order straight away.
      save_verified(publicationId, response.verified);
      return place_order(response.verified.token);
    }
    set_code_id(response.codeId);
    set_test_code(response.testCode ?? null);
    set_code("");
    set_step("code");
  };

  const place_order = async (token: string): Promise<void> => {
    try {
      const order = await api_fetch<PlacedOrder>("/v/orders", {
        method: "POST",
        body: {
          publicationId,
          token,
          items: items.map((item) => ({ sku: item.sku, qty: item.qty })),
          name: details.name || undefined,
          phone: details.phone || undefined,
          note: details.note || undefined,
        },
      });
      set_placed(order);
      onChange([]);
      set_step("done");
      onToast(`Order ${order.number} placed`);
    } catch (err) {
      // The remembered email expired on the server: confirm it again.
      if (err instanceof ApiRequestError && err.code === "verify_email") {
        save_verified(publicationId, null);
        return send_code();
      }
      if (err instanceof ApiRequestError && err.code === "unavailable") {
        const skus = (err.details as { skus?: string[] } | undefined)?.skus ?? [];
        const names = items.filter((item) => skus.includes(item.sku)).map((item) => item.title);
        set_error(`No longer available: ${names.join(", ") || skus.join(", ")}. Remove ${names.length === 1 ? "it" : "them"} and try again.`);
        set_step("cart");
        return;
      }
      throw err;
    }
  };

  const known = read_verified(publicationId);
  const known_email = known?.email === details.email.trim().toLowerCase();

  const submit_details = (event: FormEvent) => {
    event.preventDefault();
    void run(() => (known && known_email ? place_order(known.token) : send_code()));
  };

  const submit_code = (event: FormEvent) => {
    event.preventDefault();
    if (!code_id) return;
    void run(async () => {
      const verified = await api_fetch<CheckoutVerifyResponse>("/v/checkout/verify", { method: "POST", body: { codeId: code_id, code } });
      save_verified(publicationId, verified);
      await place_order(verified.token);
    });
  };

  const checkout = () => {
    set_error(null);
    if (!preview) return set_step("details");
    onChange([]);
    set_step("done");
    onToast("Order placed (preview)");
  };

  if (step === "done") return <OrderDone order={placed} onContinue={() => set_step("cart")} />;
  if (items.length === 0) return <p className="text-sm text-reader-muted">Your cart is empty. Open a product and choose Add to cart.</p>;

  const total = items.reduce((sum, item) => sum + (item.price ?? 0) * item.qty, 0);
  const count = items.reduce((sum, item) => sum + item.qty, 0);
  const set_qty = (sku: string, qty: number) =>
    onChange(qty <= 0 ? items.filter((item) => item.sku !== sku) : items.map((item) => (item.sku === sku ? { ...item, qty } : item)));
  const shop_links = items.filter((item) => item.url);

  return (
    <div className="flex flex-col gap-2.5">
      {step === "cart" ? (
        <CartItems items={items} onSetQty={set_qty} />
      ) : (
        <p className="text-reader-muted">
          {count} {count === 1 ? "item" : "items"}
        </p>
      )}

      <div className="flex justify-between border-t border-reader-line pt-2.5 text-[15px]">
        <span>Total</span>
        <b>{format_price(total, items[0].currency)}</b>
      </div>

      {error && (
        <p role="alert" className="rounded-sm bg-[#fdecec] px-2.5 py-2 text-sm text-[#b42318]">
          {error}
        </p>
      )}

      {step === "cart" && !ordersEnabled && !preview && (
        <>
          <p className="text-sm text-reader-muted">To order, open each product on the shop&apos;s website.</p>
          {shop_links.length > 0 && (
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
              {shop_links.map((item) => (
                <li key={item.sku}>
                  <a href={item.url!} target="_blank" rel="noreferrer" className="text-reader-accent">
                    {item.title} ↗
                  </a>
                </li>
              ))}
            </ul>
          )}
          <TextButton onClick={() => onChange([])}>Empty cart</TextButton>
        </>
      )}

      {step === "cart" && (ordersEnabled || preview) && (
        <>
          <CtaButton onClick={checkout}>{preview ? "Place order (preview)" : "Checkout"}</CtaButton>
          <TextButton onClick={() => onChange([])}>Empty cart</TextButton>
        </>
      )}

      {step === "details" && (
        <DetailsForm
          details={details}
          onChange={(patch) => set_details((current) => ({ ...current, ...patch }))}
          knownEmail={known_email}
          busy={busy}
          onSubmit={submit_details}
          onBack={() => go_to("cart")}
        />
      )}

      {step === "code" && (
        <CodeForm
          email={details.email}
          code={code}
          onCode={set_code}
          testCode={test_code}
          busy={busy}
          onSubmit={submit_code}
          onResend={() => void run(() => send_code().then(() => onToast("New code sent")))}
          onChangeEmail={() => go_to("details")}
        />
      )}
    </div>
  );
}
