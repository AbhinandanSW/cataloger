import { makeTestPdf } from "../tests/fixtures/pdf";

// Uploads a big generated catalog to the running dev server as the demo user.
const BASE = "http://localhost:3000";
const count = Number(process.argv[2] ?? 300);

async function main() {
  const headers = { "content-type": "application/json", origin: BASE };
  const login = await fetch(`${BASE}/api/v1/auth/login`, { method: "POST", headers, body: JSON.stringify({ email: "demo@flipbook.local", password: process.env.DEMO_PASSWORD || (await import("node:fs")).readFileSync("local/demo-password.txt", "utf8").trim() }) });
  const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
  const h = { ...headers, cookie };
  const colors = ["0.3 0.5 0.6", "0.6 0.4 0.3", "0.4 0.55 0.35"];
  const pages = Array.from({ length: count }, (_, i) => ({
    w: 595,
    h: 842,
    text: `Big catalog page ${i + 1}`,
    lines: [{ x: 60, y: 140, size: 18, text: `Item KT-${1000 + i}   www.northwind.example/p${i + 1}` }],
  }));
  void colors;
  const bytes = makeTestPdf(pages);
  const pre = (await (await fetch(`${BASE}/api/v1/uploads/presign`, { method: "POST", headers: h, body: JSON.stringify({ fileName: "big.pdf", contentType: "application/pdf", size: bytes.byteLength }) })).json()) as { uploadKey: string; uploadUrl: string };
  await fetch(`${BASE}${pre.uploadUrl}`, { method: "PUT", headers: { cookie, origin: BASE, "content-type": "application/pdf" }, body: bytes });
  const pub = await (await fetch(`${BASE}/api/v1/workspaces/northwind/publications`, { method: "POST", headers: h, body: JSON.stringify({ name: `Big catalog ${count}`, uploadKey: pre.uploadKey, autoHotspots: { links: true, urls: true, products: false } }) })).json();
  console.log(JSON.stringify(pub));
}
main();
