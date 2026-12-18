import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * A tiny in-memory Supabase Storage API (the endpoints the app uses), for testing
 * server/services/supabaseStorage.ts. Requires the secret key except on signed links.
 */
export async function start_fake_supabase(secret_key: string) {
  const buckets = new Map<string, { public: boolean }>();
  const objects = new Map<string, { body: Buffer; type: string }>(); // "<bucket>/<key>"
  const requests: string[] = [];

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const path = decodeURIComponent(url.pathname.replace(/^\/storage\/v1/, ""));
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    const json = () => JSON.parse(body.toString() || "{}");
    const send = (status: number, data?: unknown, headers: Record<string, string | number> = {}) =>
      void res.writeHead(status, { "content-type": "application/json", ...headers }).end(data === undefined ? undefined : JSON.stringify(data));
    requests.push(`${req.method} ${path}`);

    // Signed links work without the key.
    if (req.method === "PUT" && path.startsWith("/object/upload/sign/")) {
      if (url.searchParams.get("token") !== "t") return send(400, { error: "invalid token" });
      objects.set(path.slice("/object/upload/sign/".length), { body, type: String(req.headers["content-type"] ?? "") });
      return send(200, { Key: path });
    }
    if (req.method === "GET" && path.startsWith("/object/public/")) {
      const obj = objects.get(path.slice("/object/public/".length));
      return obj ? void res.writeHead(200, { "content-type": obj.type }).end(obj.body) : send(400, { error: "not_found" });
    }
    // Signed download link (any file, no secret key).
    if (req.method === "GET" && path.startsWith("/object/sign/")) {
      if (url.searchParams.get("token") !== "t") return send(400, { error: "invalid token" });
      const obj = objects.get(path.slice("/object/sign/".length));
      return obj ? void res.writeHead(200, { "content-type": obj.type }).end(obj.body) : send(400, { error: "not_found" });
    }
    if (req.headers.authorization !== `Bearer ${secret_key}`) return send(403, { error: "unauthorized" });

    if (req.method === "GET" && path.startsWith("/bucket/")) {
      return buckets.has(path.slice(8)) ? send(200, { id: path.slice(8) }) : send(400, { statusCode: "404", error: "Bucket not found" });
    }
    if (req.method === "POST" && path === "/bucket") {
      const b = json();
      if (buckets.has(b.id)) return send(400, { error: "The resource already exists" });
      buckets.set(b.id, { public: !!b.public });
      return send(200, { name: b.id });
    }
    if (req.method === "POST" && path.startsWith("/object/upload/sign/")) {
      return send(200, { url: `${path}?token=t`, token: "t" });
    }
    if (req.method === "POST" && path.startsWith("/object/sign/")) {
      return send(200, { signedURL: `${path}?token=t` });
    }
    if (req.method === "POST" && (path === "/object/copy" || path === "/object/move")) {
      const b = json();
      const from = objects.get(`${b.bucketId}/${b.sourceKey}`);
      if (!from) return send(400, { error: "not_found" });
      objects.set(`${b.bucketId}/${b.destinationKey}`, { ...from });
      if (path === "/object/move") objects.delete(`${b.bucketId}/${b.sourceKey}`);
      return send(200, { message: "Successfully moved" });
    }
    if (req.method === "POST" && path.startsWith("/object/list/")) {
      const bucket = path.slice("/object/list/".length);
      const { prefix = "", limit = 100, offset = 0 } = json();
      const base = `${bucket}/${prefix ? `${prefix}/` : ""}`;
      const names = new Map<string, boolean>(); // name -> is file
      for (const k of objects.keys()) {
        if (!k.startsWith(base)) continue;
        const rest = k.slice(base.length);
        const [first, ...more] = rest.split("/");
        names.set(first, more.length === 0);
      }
      const items = [...names].sort().map(([name, is_file]) => ({ name, id: is_file ? `id-${name}` : null }));
      return send(200, items.slice(offset, offset + limit));
    }
    if (req.method === "DELETE" && path.startsWith("/object/")) {
      const bucket = path.slice(8);
      for (const p of json().prefixes as string[]) objects.delete(`${bucket}/${p}`);
      return send(200, []);
    }
    if (path.startsWith("/object/")) {
      const full = path.slice(8);
      if (req.method === "POST") {
        if (!buckets.has(full.split("/")[0])) return send(400, { error: "Bucket not found" });
        objects.set(full, { body, type: String(req.headers["content-type"] ?? "") });
        return send(200, { Key: full });
      }
      const obj = objects.get(full);
      if (!obj) return send(400, { statusCode: "404", error: "not_found" });
      const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? "");
      if (range) {
        const start = Number(range[1]);
        const end = Math.min(Number(range[2]), obj.body.length - 1);
        return void res
          .writeHead(206, { "content-type": obj.type, "content-range": `bytes ${start}-${end}/${obj.body.length}` })
          .end(obj.body.subarray(start, end + 1));
      }
      return void res.writeHead(200, { "content-type": obj.type }).end(obj.body);
    }
    send(404, { error: "no route" });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    buckets,
    objects,
    requests,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}
