import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * A tiny in-memory S3 (path-style, no signature checks) for testing the remote storage driver:
 * PUT (and copy), GET with ranges, HEAD, DELETE, and ListObjectsV2.
 */
export async function start_fake_s3(bucket: string) {
  const objects = new Map<string, { body: Buffer; type: string }>();
  const requests: string[] = [];

  const server: Server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const [, b, ...rest] = url.pathname.split("/");
    const key = decodeURIComponent(rest.join("/"));
    requests.push(`${req.method} ${key}${url.searchParams.has("X-Amz-Signature") ? " (signed url)" : ""}`);
    if (b !== bucket) return void res.writeHead(404).end("NoSuchBucket");
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);

    if (!key && req.method === "GET" && url.searchParams.get("list-type") === "2") {
      const prefix = url.searchParams.get("prefix") ?? "";
      const keys = [...objects.keys()].filter((k) => k.startsWith(prefix)).sort();
      const body = `<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated>${keys
        .map((k) => `<Contents><Key>${k}</Key></Contents>`)
        .join("")}</ListBucketResult>`;
      return void res.writeHead(200, { "content-type": "application/xml" }).end(body);
    }
    if (req.method === "PUT") {
      const source = req.headers["x-amz-copy-source"];
      if (typeof source === "string") {
        const from = objects.get(source.replace(`/${bucket}/`, ""));
        if (!from) return void res.writeHead(404).end("NoSuchKey");
        objects.set(key, { ...from });
      } else {
        objects.set(key, { body: Buffer.concat(chunks), type: String(req.headers["content-type"] ?? "") });
      }
      return void res.writeHead(200).end();
    }
    const obj = objects.get(key);
    if (req.method === "DELETE") {
      objects.delete(key);
      return void res.writeHead(204).end();
    }
    if (!obj) return void res.writeHead(404).end("NoSuchKey");
    if (req.method === "HEAD") return void res.writeHead(200, { "content-length": obj.body.length, "content-type": obj.type }).end();
    const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? "");
    if (range) {
      const start = Number(range[1]);
      const end = Math.min(Number(range[2]), obj.body.length - 1);
      return void res.writeHead(206, { "content-type": obj.type }).end(obj.body.subarray(start, end + 1));
    }
    res.writeHead(200, { "content-type": obj.type }).end(obj.body);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const { port } = server.address() as AddressInfo;
  return {
    endpoint: `http://127.0.0.1:${port}`,
    objects,
    requests,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}
