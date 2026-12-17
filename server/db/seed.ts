import { eq } from "drizzle-orm";
import { atomic, closeDb, DATABASE_URL, db, DB_LABEL, schema } from "./client";
import { runMigrations } from "./migrate";
import { hashPassword } from "@/server/services/password";
import { defaultPlan } from "@/server/services/plan";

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
  await runMigrations();

  const [existing] = await db.select().from(schema.users).where(eq(schema.users.email, DEMO_USER.email));
  if (existing) {
    console.log(`Demo user already exists (${DEMO_USER.email}).`);
    await closeDb();
    return;
  }

  const userId = crypto.randomUUID();
  const wsId = crypto.randomUUID();
  const catalogs = crypto.randomUUID();

  const passwordHash = await hashPassword(DEMO_USER.password);
  await atomic([
    db.insert(schema.users).values({ id: userId, email: DEMO_USER.email, name: DEMO_USER.name, passwordHash }),
    db.insert(schema.workspaces).values({
      id: wsId,
      name: "Northwind Home",
      slug: "northwind",
      ownerId: userId,
      // The demo shows everything: DEFAULT_PLAN when set (npm run demo uses agency), else Commerce.
      plan: process.env.DEFAULT_PLAN ? defaultPlan() : "commerce",
      settings: { currency: "EUR", language: "en" },
    }),
    db.insert(schema.workspaceMembers).values({ workspaceId: wsId, userId, role: "owner" }),
    db.insert(schema.folders).values([
      { id: catalogs, workspaceId: wsId, name: "Catalogs 2026", position: 0 },
      { workspaceId: wsId, parentId: catalogs, name: "Spring", position: 0 },
      { workspaceId: wsId, parentId: catalogs, name: "Autumn", position: 1 },
      { workspaceId: wsId, name: "Weekly leaflets", position: 1 },
      { workspaceId: wsId, name: "Brand books", position: 2 },
    ]),
  ]);

  console.log(`Seeded ${DB_LABEL}\n  sign in: ${DEMO_USER.email} / ${DEMO_USER.password}\n  workspace: /w/northwind`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
