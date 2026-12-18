import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import { FEATURE_LABELS, PLAN_IDS, effective_plan, unlimited_plan, type EffectivePlan, type FeatureKey, type LimitKey, type PlanId, type PlanUsage } from "@/types/plans";
import { HttpError } from "@/server/http/responses";

/**
 * Plan enforcement. Handlers call requireFeature / requireRoom before the action a plan
 * limits; both throw 403 `plan_limit` with a message people can act on.
 */

type PlanCarrier = { id: string; plan: string; planOverrides: unknown };

/**
 * Plan limits apply unless PLAN_LIMITS=off. The local product (npm run dev:local / start:local)
 * turns them off: every workspace gets every feature with no limits, and the Plan tab is hidden.
 */
export const plan_limits_on = () => process.env.PLAN_LIMITS !== "off";

export const plan_of = (ws: PlanCarrier): EffectivePlan =>
  plan_limits_on() ? effective_plan(ws.plan, ws.planOverrides as never) : unlimited_plan(ws.plan);

/** Whether the workspace's plan includes a feature (no error). */
export const has_feature = (ws: PlanCarrier, feature: FeatureKey) => plan_of(ws).features[feature];

export function plan_limit_error(message: string, details: Record<string, unknown>) {
  return new HttpError(403, "plan_limit", message, details);
}

export function require_feature(ws: PlanCarrier, feature: FeatureKey) {
  const plan = plan_of(ws);
  if (!plan.features[feature]) {
    throw plan_limit_error(`${FEATURE_LABELS[feature]} is not included in the ${plan.name} plan.`, { feature, plan: plan.id });
  }
}

const MB = 1024 * 1024;

/** Current usage of one limited resource. Live counts unlisted too: both are public. */
export async function usage_of(workspace_id: string, key: Exclude<LimitKey, "pagesPerPdf">): Promise<number> {
  switch (key) {
    case "livePublications": {
      const [r] = await db
        .select({ n: count() })
        .from(schema.publications)
        .where(and(eq(schema.publications.workspaceId, workspace_id), inArray(schema.publications.status, ["live", "unlisted"])));
      return r.n;
    }
    case "members": {
      const [r] = await db.select({ n: count() }).from(schema.workspace_members).where(eq(schema.workspace_members.workspaceId, workspace_id));
      return r.n;
    }
    case "feeds": {
      const [r] = await db.select({ n: count() }).from(schema.product_feeds).where(eq(schema.product_feeds.workspaceId, workspace_id));
      return r.n;
    }
    case "apiKeys": {
      const [r] = await db
        .select({ n: count() })
        .from(schema.api_keys)
        .where(and(eq(schema.api_keys.workspaceId, workspace_id), isNull(schema.api_keys.revokedAt)));
      return r.n;
    }
    case "storageMb": {
      // Uploaded PDFs and media originals; page images are derived and not counted.
      const [pdfs] = await db
        .select({ bytes: sql<number>`coalesce(sum(${schema.publication_sources.fileSize}), 0)::bigint` })
        .from(schema.publication_sources)
        .innerJoin(schema.publications, eq(schema.publications.id, schema.publication_sources.publicationId))
        .where(eq(schema.publications.workspaceId, workspace_id));
      const [media] = await db
        .select({ bytes: sql<number>`coalesce(sum(${schema.assets.size}), 0)::bigint` })
        .from(schema.assets)
        .where(eq(schema.assets.workspaceId, workspace_id));
      return Math.ceil((Number(pdfs.bytes) + Number(media.bytes)) / MB);
    }
    case "aiCreditsPerMonth":
      return 0; // the AI assistant is not built yet
  }
}

export async function usage_all(workspace_id: string): Promise<PlanUsage> {
  const keys = ["livePublications", "members", "storageMb", "feeds", "apiKeys", "aiCreditsPerMonth"] as const;
  const values = await Promise.all(keys.map((k) => usage_of(workspace_id, k)));
  return Object.fromEntries(keys.map((k, i) => [k, values[i]])) as PlanUsage;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Throws when adding `adding` more of `key` would pass the plan's limit.
 * For storage, `adding` is in bytes.
 */
export async function require_room(ws: PlanCarrier, key: Exclude<LimitKey, "pagesPerPdf" | "aiCreditsPerMonth">, adding = 1) {
  const plan = plan_of(ws);
  const limit = plan.limits[key];
  if (limit == null) return;
  const used = await usage_of(ws.id, key);
  const add = key === "storageMb" ? adding / MB : adding;
  if (used + add <= limit) return;
  const details = { limit: key, max: limit, used, plan: plan.id };
  const messages: Record<typeof key, string> = {
    livePublications: `The ${plan.name} plan allows ${plural(limit, "live publication")} (live and unlisted count). Unpublish one or upgrade the plan.`,
    members: `The ${plan.name} plan allows ${plural(limit, "member")}. Remove someone or upgrade the plan.`,
    feeds: limit === 0 ? `Product feeds are not included in the ${plan.name} plan.` : `The ${plan.name} plan allows ${plural(limit, "product feed")}.`,
    apiKeys: limit === 0 ? `API keys are not included in the ${plan.name} plan.` : `The ${plan.name} plan allows ${plural(limit, "active API key")}. Revoke one first.`,
    storageMb: `This file needs ${Math.ceil(add)} MB, but only ${Math.max(0, limit - used)} MB of the ${plan.name} plan's ${limit.toLocaleString("en")} MB is left. Delete old files or upgrade the plan.`,
  };
  throw plan_limit_error(messages[key], details);
}

/** Live-publication check for one publication going public (no-op if it already is). */
export async function require_room_to_go_live(ws: PlanCarrier, publication: { id: string; status: string }) {
  if (publication.status === "live" || publication.status === "unlisted") return;
  await require_room(ws, "livePublications");
}

/** Loads a workspace's plan fields by id (for code that only has the id). */
export async function workspace_plan_by_id(workspace_id: string) {
  const [row] = await db
    .select({ id: schema.workspaces.id, plan: schema.workspaces.plan, planOverrides: schema.workspaces.planOverrides })
    .from(schema.workspaces)
    .where(eq(schema.workspaces.id, workspace_id));
  return row;
}

/** Platform admins (PLATFORM_ADMIN_EMAILS, comma-separated) may change any workspace's plan. */
export function is_platform_admin(email: string | undefined | null) {
  if (!email) return false;
  const list = (process.env.PLATFORM_ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.includes(email.toLowerCase());
}

/**
 * Auto-hotspot options a plan allows: none without the feature, and no product matching
 * without products (there is no feed to match against anyway).
 */
export function allowed_detect_options<T extends { products: boolean }>(ws: PlanCarrier, options: T | undefined): T | undefined {
  if (!options) return undefined;
  const plan = plan_of(ws);
  if (!plan.features.autoHotspots) return undefined;
  return plan.features.products ? options : { ...options, products: false };
}

/** Plan for new workspaces: DEFAULT_PLAN, else Free. */
export function default_plan(): PlanId {
  const env = process.env.DEFAULT_PLAN as PlanId | undefined;
  return env && (PLAN_IDS as readonly string[]).includes(env) ? env : "free";
}
