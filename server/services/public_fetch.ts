import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Server-side fetches of addresses that users choose (feed URLs, feed images). They may only
 * reach the public internet: every address and every redirect hop is checked, so a user cannot
 * make the server read loopback, private-network or cloud-metadata services. SERVER ONLY.
 */

/** "::ffff:7f00:1" / "::ffff:127.0.0.1" -> "127.0.0.1"; anything else unchanged. */
function unmap_v4(ip: string): string {
  const x = ip.toLowerCase();
  if (!x.startsWith("::ffff:")) return ip;
  const rest = x.slice(7);
  if (isIP(rest) === 4) return rest;
  const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(rest);
  if (!hex) return ip;
  const hi = parseInt(hex[1], 16);
  const lo = parseInt(hex[2], 16);
  return [hi >> 8, hi & 255, lo >> 8, lo & 255].join(".");
}

/** True for loopback, private, link-local, carrier-grade NAT, multicast and other non-public addresses. */
export function is_private_address(ip: string): boolean {
  const v4 = unmap_v4(ip);
  if (isIP(v4) === 4) {
    const [a, b] = v4.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const x = ip.toLowerCase();
  return (
    x === "::" ||
    x === "::1" ||
    x.startsWith("::ffff:") || // a mapped form that unmap_v4 could not read
    x.startsWith("fc") ||
    x.startsWith("fd") ||
    /^fe[89ab]/.test(x) ||
    x.startsWith("ff")
  );
}

/** Parses the address and refuses anything that is not http(s) on a public host. */
export async function assert_public_url(raw: string): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only web addresses can be fetched");
  if (url.username || url.password) throw new Error("Addresses with a login are not fetched");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addresses.length === 0 || addresses.some((a) => is_private_address(a.address))) {
    throw new Error("That address is not on the public internet");
  }
  return url;
}

export class FetchLimitError extends Error {}

/**
 * GET of a public address: at most `max_redirects` redirects, each hop checked, a timeout, and a
 * byte cap that applies while the body streams in. Throws on any refusal or HTTP error.
 */
export async function fetch_public(
  raw: string,
  opts: { max_bytes: number; timeout_ms: number; accept?: string; max_redirects?: number },
): Promise<{ body: Buffer; content_type: string }> {
  const max_redirects = opts.max_redirects ?? 3;
  const signal = AbortSignal.timeout(opts.timeout_ms);
  let url = await assert_public_url(raw);
  for (let hop = 0; hop <= max_redirects; hop++) {
    const res = await fetch(url, { redirect: "manual", signal, headers: opts.accept ? { accept: opts.accept } : undefined });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel();
      url = await assert_public_url(new URL(location, url).toString());
      continue;
    }
    if (!res.ok || !res.body) throw new Error(`The address returned ${res.status}`);
    if (Number(res.headers.get("content-length") ?? 0) > opts.max_bytes) throw new FetchLimitError("The file is too large");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength;
      if (size > opts.max_bytes) throw new FetchLimitError("The file is too large");
      chunks.push(chunk);
    }
    return { body: Buffer.concat(chunks), content_type: res.headers.get("content-type") ?? "" };
  }
  throw new Error("Too many redirects");
}
