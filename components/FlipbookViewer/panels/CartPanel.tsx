"use client";

import { useState, type FormEvent } from "react";
import type { CheckoutCodeResponse, CheckoutVerifyResponse, PlacedOrder } from "@/types/api";
import { apiFetch, ApiRequestError } from "@/utils/apiClient";
import { formatPrice } from "@/utils/format";
import styles from "../FlipbookViewer.module.css";
import type { CartItem } from "../types";

/**
 * Sidebar: the built-in cart and its checkout.
 *   cart -> details (email, name, phone, note) -> code (6 digits from the email) -> done
 * A confirmed email is remembered in this browser for 2 hours, so a second order skips the code.
 * Draft previews keep a demo checkout: orders only come from published catalogs.
 */

type Step = "cart" | "details" | "code" | "done";
type Verified = { token: string; email: string; expiresAt: string };
type Details = { email: string; name: string; phone: string; note: string };

const verifiedKey = (publicationId: string) => `fb_checkout_${publicationId}`;

function readVerified(publicationId: string): Verified | null {
  try {
    const v = JSON.parse(localStorage.getItem(verifiedKey(publicationId)) ?? "null") as Verified | null;
    return v && new Date(v.expiresAt).getTime() > Date.now() + 60_000 ? v : null;
  } catch {
    return null;
  }
}

function saveVerified(publicationId: string, v: Verified | null) {
  try {
    if (v) localStorage.setItem(verifiedKey(publicationId), JSON.stringify(v));
    else localStorage.removeItem(verifiedKey(publicationId));
  } catch {}
}

const message = (err: unknown) =>
  err instanceof ApiRequestError ? err.message : "Something went wrong. Check your connection and try again.";

export function CartPanel({
  publicationId,
  preview,
  ordersEnabled,
  items,
  onChange,
  onToast,
}: {
  publicationId: string;
  /** Draft preview: a demo checkout, no real orders. */
  preview: boolean;
  /** Settings › Viewer › Online orders. Off: the cart is a shopping list with links to the shop. */
  ordersEnabled: boolean;
  items: CartItem[];
  onChange: (v: CartItem[]) => void;
  onToast: (t: string) => void;
}) {
  const [step, setStep] = useState<Step>("cart");
  const [details, setDetails] = useState<Details>(() => ({
    email: readVerified(publicationId)?.email ?? "",
    name: "",
    phone: "",
    note: "",
  }));
  const [codeId, setCodeId] = useState<string | null>(null);
  const [testCode, setTestCode] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);

  const set = (patch: Partial<Details>) => setDetails((d) => ({ ...d, ...patch }));

  async function placeOrder(token: string) {
    try {
      const order = await apiFetch<PlacedOrder>("/v/orders", {
        method: "POST",
        body: {
          publicationId,
          token,
          items: items.map((c) => ({ sku: c.sku, qty: c.qty })),
          name: details.name || undefined,
          phone: details.phone || undefined,
          note: details.note || undefined,
        },
      });
      setPlaced(order);
      onChange([]);
      setStep("done");
      onToast(`Order ${order.number} placed`);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "verify_email") {
        saveVerified(publicationId, null);
        await sendCode();
        return;
      }
      if (err instanceof ApiRequestError && err.code === "unavailable") {
        const skus = (err.details as { skus?: string[] } | undefined)?.skus ?? [];
        const names = items.filter((c) => skus.includes(c.sku)).map((c) => c.title);
        setError(`No longer available: ${names.join(", ") || skus.join(", ")}. Remove ${names.length === 1 ? "it" : "them"} and try again.`);
        setStep("cart");
        return;
      }
      setError(message(err));
    }
  }

  async function sendCode() {
    const res = await apiFetch<CheckoutCodeResponse>("/v/checkout/code", {
      method: "POST",
      body: { publicationId, email: details.email },
    });
    setCodeId(res.codeId);
    setTestCode(res.testCode ?? null);
    setCode("");
    setStep("code");
  }

  async function submitDetails(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const known = readVerified(publicationId);
      if (known && known.email === details.email.trim().toLowerCase()) await placeOrder(known.token);
      else await sendCode();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(e: FormEvent) {
    e.preventDefault();
    if (!codeId) return;
    setError(null);
    setBusy(true);
    try {
      const v = await apiFetch<CheckoutVerifyResponse>("/v/checkout/verify", {
        method: "POST",
        body: { codeId, code },
      });
      saveVerified(publicationId, v);
      await placeOrder(v.token);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  if (step === "done") {
    return (
      <div className={styles.cartDone}>
        {placed ? (
          <>
            <span className={styles.doneMark} aria-hidden="true">
              ✓
            </span>
            <b>Thank you! Your order is placed.</b>
            <p className={styles.orderNumber}>
              Order <span>{placed.number}</span>
            </p>
            <p className={styles.muted}>
              {placed.itemCount} {placed.itemCount === 1 ? "item" : "items"} · {formatPrice(placed.total, placed.currency)}. A
              confirmation is on its way to <b>{placed.email}</b>. The shop will contact you about payment and delivery.
            </p>
          </>
        ) : (
          <>
            <b>Order placed (preview)</b>
            <p className={styles.muted}>This is a draft preview, so nothing was sent. Readers of the published catalog place real orders.</p>
          </>
        )}
        <button type="button" className={styles.cta} onClick={() => setStep("cart")}>
          Continue browsing
        </button>
      </div>
    );
  }

  if (items.length === 0)
    return <p className={styles.muted}>Your cart is empty. Open a product and choose Add to cart.</p>;

  const currency = items[0].currency;
  const total = items.reduce((n, c) => n + (c.price ?? 0) * c.qty, 0);
  const count = items.reduce((n, c) => n + c.qty, 0);
  const setQty = (sku: string, qty: number) =>
    onChange(qty <= 0 ? items.filter((c) => c.sku !== sku) : items.map((c) => (c.sku === sku ? { ...c, qty } : c)));

  return (
    <div className={styles.cart}>
      {step === "cart" ? (
        <ul className={styles.cartList}>
          {items.map((c) => (
            <li key={c.sku}>
              {c.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- product image from the retailer's feed
                <img src={c.image} alt="" />
              ) : (
                <span className={styles.noImg} />
              )}
              <span className={styles.cartInfo}>
                <b>{c.title}</b>
                <small>{formatPrice(c.price, c.currency)}</small>
                <span className={styles.qty} role="group" aria-label={`Quantity of ${c.title}`}>
                  <button type="button" onClick={() => setQty(c.sku, c.qty - 1)} aria-label="One less">
                    −
                  </button>
                  <span>{c.qty}</span>
                  <button type="button" onClick={() => setQty(c.sku, c.qty + 1)} aria-label="One more">
                    +
                  </button>
                </span>
              </span>
              <b className={styles.lineTotal}>{formatPrice((c.price ?? 0) * c.qty, c.currency)}</b>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.checkoutSummary}>
          {count} {count === 1 ? "item" : "items"}
        </p>
      )}

      <div className={styles.cartTotal}>
        <span>Total</span>
        <b>{formatPrice(total, currency)}</b>
      </div>

      {error && (
        <p className={styles.formError} role="alert">
          {error}
        </p>
      )}

      {step === "cart" && !ordersEnabled && !preview && (
        <>
          <p className={styles.muted}>To order, open each product on the shop&apos;s website.</p>
          {items.some((c) => c.url) && (
            <ul className={styles.shopLinks}>
              {items
                .filter((c) => c.url)
                .map((c) => (
                  <li key={c.sku}>
                    <a href={c.url!} target="_blank" rel="noreferrer">
                      {c.title} ↗
                    </a>
                  </li>
                ))}
            </ul>
          )}
          <button type="button" className={styles.linkBtn} onClick={() => onChange([])}>
            Empty cart
          </button>
        </>
      )}

      {step === "cart" && (ordersEnabled || preview) && (
        <>
          <button
            type="button"
            className={styles.cta}
            onClick={() => {
              setError(null);
              if (preview) {
                onChange([]);
                setStep("done");
                onToast("Order placed (preview)");
              } else setStep("details");
            }}
          >
            {preview ? "Place order (preview)" : "Checkout"}
          </button>
          <button type="button" className={styles.linkBtn} onClick={() => onChange([])}>
            Empty cart
          </button>
        </>
      )}

      {step === "details" && (
        <form className={styles.checkoutForm} onSubmit={submitDetails}>
          <label>
            <span>Email</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={details.email}
              onChange={(e) => set({ email: e.target.value })}
              placeholder="you@example.com"
            />
          </label>
          <label>
            <span>
              Name <small>optional</small>
            </span>
            <input autoComplete="name" value={details.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <label>
            <span>
              Phone <small>optional</small>
            </span>
            <input
              type="tel"
              autoComplete="tel"
              value={details.phone}
              maxLength={40}
              onChange={(e) => set({ phone: e.target.value })}
            />
          </label>
          <label>
            <span>
              Note for the shop <small>optional</small>
            </span>
            <textarea rows={2} value={details.note} maxLength={1000} onChange={(e) => set({ note: e.target.value })} />
          </label>
          <p className={styles.muted}>We email you a code to confirm it&apos;s you. Nothing is charged now: the shop contacts you about payment.</p>
          <button type="submit" className={styles.cta} disabled={busy}>
            {busy ? "Please wait…" : readVerified(publicationId)?.email === details.email.trim().toLowerCase() ? "Place order" : "Email me a code"}
          </button>
          <button type="button" className={styles.linkBtn} onClick={() => (setError(null), setStep("cart"))}>
            Back to cart
          </button>
        </form>
      )}

      {step === "code" && (
        <form className={styles.checkoutForm} onSubmit={submitCode}>
          <p className={styles.muted}>
            We sent a 6-digit code to <b>{details.email}</b>. It works for 10 minutes.
          </p>
          {testCode && (
            <p className={styles.testCode}>
              Test mode: the code is <b>{testCode}</b>{" "}
              <button type="button" className={styles.linkBtn} onClick={() => setCode(testCode)}>
                Fill it in
              </button>
            </p>
          )}
          <label>
            <span>Code</span>
            <input
              className={styles.codeInput}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="••••••"
            />
          </label>
          <button type="submit" className={styles.cta} disabled={busy || code.length !== 6}>
            {busy ? "Placing order…" : "Confirm and place order"}
          </button>
          <button
            type="button"
            className={styles.linkBtn}
            disabled={busy}
            onClick={() => {
              setError(null);
              setBusy(true);
              sendCode()
                .then(() => onToast("New code sent"))
                .catch((err) => setError(message(err)))
                .finally(() => setBusy(false));
            }}
          >
            Send a new code
          </button>
          <button type="button" className={styles.linkBtn} onClick={() => (setError(null), setStep("details"))}>
            Change email
          </button>
        </form>
      )}
    </div>
  );
}
