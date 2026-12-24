import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { atomic, close_db, DATABASE_URL, db, DB_LABEL, PGLITE_DIR, schema } from "./client";
import { run_migrations } from "./migrate";
import { hash_password, verify_password } from "@/server/services/password";
import { default_plan } from "@/server/services/plan";

/**
 * Local demo data: `npm run db:seed`. Safe to re-run (skips if the demo user exists).
 * The demo password is random per install: the first seed writes it to demo-password.txt next to
 * the database directory (local/demo-password.txt), and the start banner prints it.
 */
export const DEMO_USER = { email: "demo@flipbook.local", name: "Demo User" };

/** The password that older versions of this file published. A demo account that still has it gets a new one. */
const OLD_PUBLIC_PASSWORD = "demo-password-123";

const PASSWORD_FILE = path.join(
  PGLITE_DIR.startsWith("memory://") ? path.join(process.cwd(), "local") : path.dirname(PGLITE_DIR),
  "demo-password.txt",
);

/** The demo password of this install: read from PASSWORD_FILE, or made and saved there on the first run. */
function demo_password(): string {
  try {
    const saved = readFileSync(PASSWORD_FILE, "utf8").trim();
    if (saved) return saved;
  } catch {
    // first run
  }
  const password = randomBytes(12).toString("base64url");
  mkdirSync(path.dirname(PASSWORD_FILE), { recursive: true });
  writeFileSync(PASSWORD_FILE, `${password}\n`, { mode: 0o600 });
  return password;
}

async function main() {
  // The demo account is platform admin in the local product; never create it on a hosted database.
  if (DATABASE_URL && !/@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(DATABASE_URL)) {
    console.error("Refusing to seed a hosted database: the demo account is for this computer only. Sign up on the site instead.");
    process.exit(1);
  }
  await run_migrations();

  const password = demo_password();
  const [existing] = await db.select().from(schema.users).where(eq(schema.users.email, DEMO_USER.email));
  if (existing) {
    // Databases seeded before the password became random still have the published one: replace it.
    if (existing.passwordHash && (await verify_password(OLD_PUBLIC_PASSWORD, existing.passwordHash))) {
      await db.update(schema.users).set({ passwordHash: await hash_password(password) }).where(eq(schema.users.id, existing.id));
      await db.delete(schema.sessions).where(eq(schema.sessions.userId, existing.id));
      console.log(`Demo user ${DEMO_USER.email} had the old public password; its new password is in ${PASSWORD_FILE}.`);
    } else {
      console.log(`Demo user already exists (${DEMO_USER.email}).`);
    }
    await close_db();
    return;
  }

  const user_id = crypto.randomUUID();
  const ws_id = crypto.randomUUID();
  const catalogs = crypto.randomUUID();

  const password_hash = await hash_password(password);
  await atomic([
    db.insert(schema.users).values({ id: user_id, email: DEMO_USER.email, name: DEMO_USER.name, passwordHash: password_hash }),
    db.insert(schema.workspaces).values({
      id: ws_id,
      name: "Northwind Home",
      slug: "northwind",
      ownerId: user_id,
      // The demo shows everything: DEFAULT_PLAN when set (npm run demo uses agency), else Commerce.
      plan: process.env.DEFAULT_PLAN ? default_plan() : "commerce",
      settings: { currency: "EUR", language: "en" },
    }),
    db.insert(schema.workspace_members).values({ workspaceId: ws_id, userId: user_id, role: "owner" }),
    db.insert(schema.folders).values([
      { id: catalogs, workspaceId: ws_id, name: "Catalogs 2026", position: 0 },
      { workspaceId: ws_id, parentId: catalogs, name: "Spring", position: 0 },
      { workspaceId: ws_id, parentId: catalogs, name: "Autumn", position: 1 },
      { workspaceId: ws_id, name: "Weekly leaflets", position: 1 },
      { workspaceId: ws_id, name: "Brand books", position: 2 },
    ]),
  ]);

  console.log(`Seeded ${DB_LABEL}\n  sign in: ${DEMO_USER.email} / ${password} (saved in ${PASSWORD_FILE})\n  workspace: /w/northwind`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
