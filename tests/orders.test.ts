import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type {
  CheckoutCodeResponse,
  CheckoutVerifyResponse,
  FeedPreview,
  FeedSummary,
  OrderDetail,
  OrderListResponse,
  PlacedOrder,
  PresignResponse,
  PublicationDetail,
  WorkspaceResponse,
} from "@/types/api";
import { drain_jobs } from "@/worker/jobs";
import { TestClient } from "./apiClient";
import { make_test_pdf } from "./fixtures/pdf";

/** Codes are off by default (they need an email service). */
const with_email_codes = () => void (process.env.NEXT_PUBLIC_CHECKOUT_EMAIL_CODES = "on");
afterEach(() => void delete process.env.NEXT_PUBLIC_CHECKOUT_EMAIL_CODES);

const TSV = [
  "id\ttitle\tprice\tsale_price\tlink\timage_link\tavailability",
  "KT-2041\tPour-over kettle\t119.00 EUR\t89.95 EUR\thttps://shop.example/kt\thttps://img.example/kt.jpg\tin stock",
  "MG-1100\tStoneware mug set\t24.95 EUR\t\thttps://shop.example/mg\thttps://img.example/mg.jpg\tin stock",
  "LP-0912\tLinen pillow\t39.00 EUR\t\thttps://shop.example/lp\t\tout of stock",
].join("\n");

async function upload(c: TestClient, bytes: Uint8Array, file_name: string, contentType: string) {
  const pre = await c.post<PresignResponse>("/uploads/presign", { fileName: file_name, contentType, size: bytes.byteLength });
  expect((await c.request("PUT", `/uploads/${pre.body.uploadKey}`, bytes, { "content-type": contentType })).status).toBe(200);
  return pre.body.uploadKey;
}

/** A live publication in a workspace with a synced product feed. */
async function shop() {
  const team = new TestClient();
  await team.signup("Owner");
  const ws = (await team.post<WorkspaceResponse>("/workspaces", { name: "Order shop" })).body.workspace.slug;

  const feed_key = await upload(team, new Uint8Array(Buffer.from(TSV)), "feed.tsv", "text/feed");
  const preview = await team.post<FeedPreview>("/feeds/preview", { sourceType: "tsv", uploadKey: feed_key });
  await team.post<FeedSummary>(`/workspaces/${ws}/feeds`, { name: "Main", sourceType: "tsv", uploadKey: feed_key, fieldMapping: preview.body.suggested });

  const pdf_key = await upload(team, make_test_pdf(), "book.pdf", "application/pdf");
  const pub = await team.post<PublicationDetail>(`/workspaces/${ws}/publications`, { name: "Spring book", uploadKey: pdf_key });
  await drain_jobs();
  expect((await team.post(`/publications/${pub.body.id}/status`, { status: "live" })).status).toBe(200);
  return { team, ws, publicationId: pub.body.id, slug: pub.body.slug };
}

/** The code from the newest checkout email to this address (development mail goes to storage/outbox). */
function last_code(email: string) {
  const dir = path.join(process.env.STORAGE_DIR!, "outbox");
  const mails = readdirSync(dir)
    .sort()
    .reverse()
    .map((f) => readFileSync(path.join(dir, f), "utf8"));
  const mail = mails.find((m) => m.startsWith(`To: ${email}\n`) && m.includes("is your code"));
  return mail?.match(/Your code: (\d{6})/)?.[1] ?? null;
}

describe("short links", () => {
  it("sets a unique alias and lets anyone find the catalog by it", async () => {
    const { team, publicationId } = await shop();
    const set = await team.patch<PublicationDetail>(`/publications/${publicationId}`, { alias: "Spring-Sale" });
    expect(set.status).toBe(200);
    expect(set.body.alias).toBe("spring-sale");

    // Another publication cannot take it.
    const other = await shop();
    const taken = await other.team.patch(`/publications/${other.publicationId}`, { alias: "spring-sale" });
    expect(taken.status).toBe(409);
    expect((await other.team.patch(`/publications/${other.publicationId}`, { alias: "x" })).status).toBe(400);

    const { resolve_alias } = await import("@/server/services/seo");
    expect(await resolve_alias("spring-sale")).toMatchObject({ slug: expect.any(String) });

    const removed = await team.patch<PublicationDetail>(`/publications/${publicationId}`, { alias: null });
    expect(removed.body.alias).toBeNull();
    expect(await resolve_alias("spring-sale")).toBeNull();
  });
});

describe("checkout and sales", () => {
  it("confirms the email with a code, prices the order from the feed and lists it in Sales", async () => {
    with_email_codes();
    const { team, ws, publicationId } = await shop();
    const buyer = new TestClient();
    const email = `buyer.${crypto.randomUUID().slice(0, 6)}@example.com`;

    // Without a confirmed email there is no order.
    const no_token = await buyer.post("/v/orders", { publicationId, token: "x".repeat(40), items: [{ sku: "KT-2041", qty: 1 }] });
    expect(no_token.status).toBe(401);

    const sent = await buyer.post<CheckoutCodeResponse>("/v/checkout/code", { publicationId, email: email.toUpperCase() });
    expect(sent.status).toBe(201);
    expect(sent.body.email).toBe(email);
    const code = last_code(email);
    expect(code).toMatch(/^\d{6}$/);

    const wrong = await buyer.post("/v/checkout/verify", { codeId: sent.body.codeId, code: code === "000000" ? "111111" : "000000" });
    expect(wrong.status).toBe(400);
    const ok = await buyer.post<CheckoutVerifyResponse>("/v/checkout/verify", { codeId: sent.body.codeId, code });
    expect(ok.status).toBe(200);
    // A code works once.
    expect((await buyer.post("/v/checkout/verify", { codeId: sent.body.codeId, code })).status).toBe(400);

    // Out-of-stock products are refused.
    const out = await buyer.post<{ error: { code: string; details: { skus: string[] } } }>("/v/orders", {
      publicationId,
      token: ok.body.token,
      items: [{ sku: "LP-0912", qty: 1 }],
    });
    expect(out.status).toBe(409);
    expect(out.body.error.details.skus).toEqual(["LP-0912"]);

    // Prices come from the feed (sale price), repeated SKUs are merged.
    const placed = await buyer.post<PlacedOrder>("/v/orders", {
      publicationId,
      token: ok.body.token,
      items: [
        { sku: "KT-2041", qty: 1 },
        { sku: "MG-1100", qty: 2 },
        { sku: "KT-2041", qty: 1 },
      ],
      name: "Asha",
      phone: "+91 98765 43210",
      note: "Ring the bell",
    });
    expect(placed.status).toBe(201);
    expect(placed.body).toMatchObject({ email, currency: "EUR", itemCount: 4, total: 229.8 });
    expect(placed.body.number).toMatch(/^CT-[2-9A-Z]{6}$/);

    // Sales: the team sees it, opens it and confirms it.
    const list = await team.get<OrderListResponse>(`/workspaces/${ws}/orders`);
    expect(list.body.counts.new).toBe(1);
    expect(list.body.items[0]).toMatchObject({ number: placed.body.number, email, name: "Asha", total: 229.8, status: "new" });
    const id = list.body.items[0].id;
    const detail = await team.get<OrderDetail>(`/orders/${id}`);
    expect(detail.body.items).toEqual([
      expect.objectContaining({ sku: "KT-2041", qty: 2, price: 89.95 }),
      expect.objectContaining({ sku: "MG-1100", qty: 2, price: 24.95 }),
    ]);
    expect(detail.body).toMatchObject({ phone: "+91 98765 43210", note: "Ring the bell", syncedAt: null });

    const confirmed = await team.patch<OrderDetail>(`/orders/${id}`, { status: "confirmed", externalId: "SHOP-1001", synced: true });
    expect(confirmed.body).toMatchObject({ status: "confirmed", externalId: "SHOP-1001" });
    expect(confirmed.body.syncedAt).not.toBeNull();
    expect((await team.get<OrderListResponse>(`/workspaces/${ws}/orders?unsynced=1`)).body.items).toHaveLength(0);

    // Other people cannot see the workspace's orders.
    const stranger = new TestClient();
    await stranger.signup("Stranger");
    expect((await stranger.get(`/orders/${id}`)).status).toBe(404);
    expect((await stranger.get(`/workspaces/${ws}/orders`)).status).toBe(404);
  });

  it("accepts a fixed test code when CHECKOUT_TEST_CODE is set, and shows none otherwise", async () => {
    with_email_codes();
    const { publicationId } = await shop();
    const buyer = new TestClient();
    process.env.CHECKOUT_TEST_CODE = "123456";
    try {
      const sent = await buyer.post<CheckoutCodeResponse>("/v/checkout/code", { publicationId, email: "demo.buyer@example.com" });
      expect(sent.body.testCode).toBe("123456");
      const ok = await buyer.post<CheckoutVerifyResponse>("/v/checkout/verify", { codeId: sent.body.codeId, code: "123456" });
      expect(ok.status).toBe(200);

      delete process.env.CHECKOUT_TEST_CODE;
      const live = await buyer.post<CheckoutCodeResponse>("/v/checkout/code", { publicationId, email: "live.buyer@example.com" });
      expect(live.body.testCode).toBeUndefined();
    } finally {
      delete process.env.CHECKOUT_TEST_CODE;
    }
  });

  it("orders without an email code by default", async () => {
    const { publicationId } = await shop();
    const buyer = new TestClient();
    const sent = await buyer.post<CheckoutCodeResponse>("/v/checkout/code", { publicationId, email: "no.code@example.com" });
    expect(sent.status).toBe(201);
    expect(sent.body.verified?.email).toBe("no.code@example.com");
    const order = await buyer.post("/v/orders", { publicationId, token: sent.body.verified!.token, items: [{ sku: "KT-2041", qty: 1 }] });
    expect(order.status).toBe(201);
    // The token is not a code: the verify step still refuses it.
    expect((await buyer.post("/v/checkout/verify", { codeId: sent.body.codeId, code: "000000" })).status).toBe(400);
  });

  it("takes no orders for unpublished catalogs", async () => {
    const { team, publicationId } = await shop();
    await team.post(`/publications/${publicationId}/status`, { status: "draft" });
    const res = await new TestClient().post("/v/checkout/code", { publicationId, email: "someone@example.com" });
    expect(res.status).toBe(404);
  });
});
