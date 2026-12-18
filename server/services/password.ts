import { scrypt, randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";

/** Password hashing with Node's built-in scrypt. SERVER ONLY. */

const scrypt_async = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

const PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEYLEN = 64;

/** Returns "scrypt$N$r$p$saltHex$hashHex". */
export async function hash_password(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt_async(password, salt, KEYLEN, PARAMS);
  return ["scrypt", PARAMS.N, PARAMS.r, PARAMS.p, salt.toString("hex"), hash.toString("hex")].join("$");
}

export async function verify_password(password: string, stored: string): Promise<boolean> {
  const [algo, n, r, p, salt_hex, hash_hex] = stored.split("$");
  if (algo !== "scrypt" || !salt_hex || !hash_hex) return false;
  const expected = Buffer.from(hash_hex, "hex");
  const actual = await scrypt_async(password, Buffer.from(salt_hex, "hex"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: PARAMS.maxmem,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Random session token (sent in cookie) and its SHA-256 (stored in DB). */
export function new_session_token(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hash_token(token) };
}

export const hash_token = (token: string) => createHash("sha256").update(token).digest("hex");
