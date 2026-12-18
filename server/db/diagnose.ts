/**
 * Plain-language reason for a database failure, for health checks and logs. Never includes
 * the connection string or password.
 */
export function describe_db_error(err: unknown): string {
  const e = err as { message?: string; code?: string; cause?: { message?: string; code?: string } };
  const code = e.cause?.code ?? e.code;
  const msg = e.cause?.message ?? e.message ?? String(err);
  if (/DATABASE_URL is not set/i.test(msg)) return msg;
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "Database host not found: check DATABASE_URL (copy it again from Supabase > Connect).";
  if (code === "ECONNREFUSED" || code === "ETIMEDOUT" || code === "CONNECT_TIMEOUT") {
    return "Cannot reach the database: check DATABASE_URL, or press Restore in Supabase if the project is paused.";
  }
  if (/password authentication failed/i.test(msg)) return "Wrong database password in DATABASE_URL (Supabase > Project Settings > Database to reset it).";
  if (/Tenant or user not found/i.test(msg)) return "DATABASE_URL user is wrong: copy the pooler connection string from Supabase > Connect.";
  if (/relation "[^"]+" does not exist/i.test(msg) || code === "42P01") {
    return "The database tables do not exist yet: start the worker on Render (it creates them), or run `npm run db:migrate` with DATABASE_URL set.";
  }
  if (/column "[^"]+" does not exist/i.test(msg) || code === "42703") {
    return "The database tables are out of date: restart the worker on Render (it updates them), or run `npm run db:migrate`.";
  }
  return msg.split("\n")[0].replace(/postgres(ql)?:\/\/[^\s]+/g, "postgresql://***").slice(0, 300);
}
