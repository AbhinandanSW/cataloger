import { eq } from "drizzle-orm";
import { atomic, close_db, DATABASE_URL, db, DB_LABEL, schema } from "./client";
import { run_migrations } from "./migrate";
import { hash_password } from "@/server/services/password";
import { default_plan } from "@/server/services/plan";

/**
 * Local demo data: `npm run db:seed`. Safe to re-run (skips if the demo user exists).
 * DEVELOPMENT ONLY — these credentials are public in the repo.
 */
export const DEMO_USER = { email: "demo@flipbook.local", name: "Demo User", password: "demo-password-123" };

async function main() {
  // The demo password is public; never create this account on a hosted database.
  if (DATABASE_URL && !/@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(DATABASE_URL)) {
    console.error("Refusing to seed a hosted database: the demo account's password is public. Sign up on the site instead.");
    process.exit(1);
  }
  await run_migrations();

  const [existing] = await db.select().from(schema.users).where(eq(schema.users.email, DEMO_USER.email));
  if (existing) {
    console.log(`Demo user already exists (${DEMO_USER.email}).`);
    await close_db();
    return;
  }

  const user_id = crypto.randomUUID();
  const ws_id = crypto.randomUUID();
  const catalogs = crypto.randomUUID();

  const password_hash = await hash_password(DEMO_USER.password);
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

  console.log(`Seeded ${DB_LABEL}\n  sign in: ${DEMO_USER.email} / ${DEMO_USER.password}\n  workspace: /w/northwind`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
