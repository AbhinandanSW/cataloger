import { lookup } from "node:dns";
import { request as http_request, type IncomingMessage } from "node:http";
import { request as https_request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import type { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip } from "node:zlib";

/**
 * Server-side fetches of addresses that users choose (feed URLs, feed images). They may only
 * reach the public internet: the address is checked at the moment of connecting, on every
 * redirect hop, and the connection goes to exactly the address that was checked. A user cannot
 * make the server read loopback, private-network or cloud-metadata services, not even with a
 * name that changes its answer between two lookups. SERVER ONLY.
 */

const private_v4 = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, cloud metadata
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3], // multicast, reserved, broadcast
] as const)
  private_v4.addSubnet(net, bits, "ipv4");

const public_v6 = new BlockList();
public_v6.addSubnet("2000::", 3, "ipv6"); // the only range used on the public internet
const wrapped_v4 = new BlockList(); // public-looking ranges that can carry a private IPv4 address, or are not routed
wrapped_v4.addSubnet("2001::", 32, "ipv6"); // Teredo
wrapped_v4.addSubnet("2001:db8::", 32, "ipv6"); // documentation
wrapped_v4.addSubnet("2002::", 16, "ipv6"); // 6to4

/** True for every address that is not plainly on the public internet. */
export function is_private_address(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return private_v4.check(ip, "ipv4");
  if (family === 6) return !public_v6.check(ip, "ipv6") || wrapped_v4.check(ip, "ipv6");
  return true;
}

const NOT_PUBLIC = "That address is not on the public internet";

/** DNS lookup for the connection itself: refuses the name when any of its addresses is private. */
const public_lookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 4);
    if (addresses.length === 0 || addresses.some((a) => is_private_address(a.address))) return callback(new Error(NOT_PUBLIC), "", 4);
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

/** Parses the address and refuses anything that is not plain http(s), or that names a private address outright. */
function parse_address(raw: string, base?: URL): URL {
  const url = new URL(raw, base);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only web addresses can be fetched");
  if (url.username || url.password) throw new Error("Addresses with a login are not fetched");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && is_private_address(host)) throw new Error(NOT_PUBLIC); // no lookup happens for these
  return url;
}

export class FetchLimitError extends Error {}

type Options = { max_bytes: number; timeout_ms: number; accept?: string; max_redirects?: number };

function get(url: URL, accept: string | undefined, signal: AbortSignal): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const send = url.protocol === "https:" ? https_request : http_request;
    const req = send(
      url,
      {
        lookup: public_lookup,
        agent: false,
        signal,
        headers: { accept: accept ?? "*/*", "accept-encoding": "gzip, br", "user-agent": "Mozilla/5.0 (compatible; WizCatalog)" },
      },
      resolve,
    );
    req.on("error", reject);
    req.end();
  });
}

/** The body, unpacked; the size limit counts unpacked bytes, so a small "zip bomb" is stopped too. */
async function read_body(res: IncomingMessage, max_bytes: number): Promise<Buffer> {
  const encoding = res.headers["content-encoding"]?.toLowerCase();
  const unpack = encoding === "gzip" || encoding === "x-gzip" ? createGunzip() : encoding === "br" ? createBrotliDecompress() : null;
  let body: Readable = res;
  if (unpack) {
    res.on("error", (err) => unpack.destroy(err));
    body = res.pipe(unpack);
  }
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of body as AsyncIterable<Buffer>) {
      size += chunk.byteLength;
      if (size > max_bytes) throw new FetchLimitError("The file is too large");
      chunks.push(chunk);
    }
  } finally {
    res.destroy();
  }
  return Buffer.concat(chunks);
}

/**
 * GET of a public address: at most `max_redirects` redirects, a timeout for the whole exchange
 * and a byte cap that applies while the body streams in. Throws on any refusal or HTTP error.
 */
export async function fetch_public(raw: string, opts: Options): Promise<{ body: Buffer; content_type: string }> {
  const max_redirects = opts.max_redirects ?? 3;
  const signal = AbortSignal.timeout(opts.timeout_ms);
  let url = parse_address(raw);
  try {
    for (let hop = 0; hop <= max_redirects; hop++) {
      const res = await get(url, opts.accept, signal);
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.destroy();
        url = parse_address(res.headers.location, url);
        continue;
      }
      if (status < 200 || status >= 300) {
        res.destroy();
        throw new Error(`The address returned ${status}`);
      }
      if (Number(res.headers["content-length"] ?? 0) > opts.max_bytes) {
        res.destroy();
        throw new FetchLimitError("The file is too large");
      }
      return { body: await read_body(res, opts.max_bytes), content_type: res.headers["content-type"] ?? "" };
    }
  } catch (err) {
    if (signal.aborted) throw new Error("The address took too long to answer");
    throw err;
  }
  throw new Error("Too many redirects");
}
