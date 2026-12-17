import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import { FEATURE_LABELS, PLAN_IDS, effectivePlan, type EffectivePlan, type FeatureKey, type LimitKey, type PlanId, type PlanUsage } from "@/types/plans";
import { HttpError } from "@/server/http/responses";

/**
 * Plan enforcement. Handlers call requireFeature / requireRoom before the action a plan
 * limits; both throw 403 `plan_limit` with a message people can act on.
 */

type PlanCarrier = { id: string; plan: string; planOverrides: unknown };

export const planOf = (ws: PlanCarrier): EffectivePlan => effectivePlan(ws.plan, ws.planOverrides as never);

/** Whether the workspace's plan includes a feature (no error). */
export const hasFeature = (ws: PlanCarrier, feature: FeatureKey) => planOf(ws).features[feature];

export function planLimitError(message: string, details: Record<string, unknown>) {
  return new HttpError(403, "plan_limit", message, details);
}

export function requireFeature(ws: PlanCarrier, feature: FeatureKey) {
  const plan = planOf(ws);
  if (!plan.features[feature]) {
    throw planLimitError(`${FEATURE_LABELS[feature]} is not included in the ${plan.name} plan.`, { feature, plan: plan.id });
  }
}

const MB = 1024 * 1024;

/** Current usage of one limited resource. Live counts unlisted too: both are public. */
export async function usageOf(workspaceId: string, key: Exclude<LimitKey, "pagesPerPdf">): Promise<number> {
  switch (key) {
    case "livePublications": {
      const [r] = await db
        .select({ n: count() })
        .from(schema.publications)
        .where(and(eq(schema.publications.workspaceId, workspaceId), inArray(schema.publications.status, ["live", "unlisted"])));
      return r.n;
    }
    case "members": {
      const [r] = await db.select({ n: count() }).from(schema.workspaceMembers).where(eq(schema.workspaceMembers.workspaceId, workspaceId));
      return r.n;
    }
    case "feeds": {
      const [r] = await db.select({ n: count() }).from(schema.productFeeds).where(eq(schema.productFeeds.workspaceId, workspaceId));
      return r.n;
    }
    case "apiKeys": {
      const [r] = await db
        .select({ n: count() })
        .from(schema.apiKeys)
        .where(and(eq(schema.apiKeys.workspaceId, workspaceId), isNull(schema.apiKeys.revokedAt)));
      return r.n;
    }
    case "storageMb": {
      // Uploaded PDFs and media originals; page images are derived and not counted.
      const [pdfs] = await db
        .select({ bytes: sql<number>`coalesce(sum(${schema.publicationSources.fileSize}), 0)::bigint` })
        .from(schema.publicationSources)
        .innerJoin(schema.publications, eq(schema.publications.id, schema.publicationSources.publicationId))
        .where(eq(schema.publications.workspaceId, workspaceId));
      const [media] = await db
        .select({ bytes: sql<number>`coalesce(sum(${schema.assets.size}), 0)::bigint` })
        .from(schema.assets)
        .where(eq(schema.assets.workspaceId, workspaceId));
      return Math.ceil((Number(pdfs.bytes) + Number(media.bytes)) / MB);
    }
    case "aiCreditsPerMonth":
      return 0; // the AI assistant is not built yet
  }
}

export async function usageAll(workspaceId: string): Promise<PlanUsage> {
  const keys = ["livePublications", "members", "storageMb", "feeds", "apiKeys", "aiCreditsPerMonth"] as const;
  const values = await Promise.all(keys.map((k) => usageOf(workspaceId, k)));
  return Object.fromEntries(keys.map((k, i) => [k, values[i]])) as PlanUsage;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Throws when adding `adding` more of `key` would pass the plan's limit.
 * For storage, `adding` is in bytes.
 */
export async function requireRoom(ws: PlanCarrier, key: Exclude<LimitKey, "pagesPerPdf" | "aiCreditsPerMonth">, adding = 1) {
  const plan = planOf(ws);
  const limit = plan.limits[key];
  if (limit == null) return;
  const used = await usageOf(ws.id, key);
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
  throw planLimitError(messages[key], details);
}

/** Live-publication check for one publication going public (no-op if it already is). */
export async function requireRoomToGoLive(ws: PlanCarrier, publication: { id: string; status: string }) {
  if (publication.status === "live" || publication.status === "unlisted") return;
  await requireRoom(ws, "livePublications");
}

/** Loads a workspace's plan fields by id (for code that only has the id). */
export async function workspacePlanById(workspaceId: string) {
  const [row] = await db
    .select({ id: schema.workspaces.id, plan: schema.workspaces.plan, planOverrides: schema.workspaces.planOverrides })
    .from(schema.workspaces)
    .where(eq(schema.workspaces.id, workspaceId));
  return row;
}

/** Platform admins (PLATFORM_ADMIN_EMAILS, comma-separated) may change any workspace's plan. */
export function isPlatformAdmin(email: string | undefined | null) {
  if (!email) return false;
  const list = (process.env.PLATFORM_ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.includes(email.toLowerCase());
}

/**
 * Auto-hotspot options a plan allows: none without the feature, and no product matching
 * without products (there is no feed to match against anyway).
 */
export function allowedDetectOptions<T extends { products: boolean }>(ws: PlanCarrier, options: T | undefined): T | undefined {
  if (!options) return undefined;
  const plan = planOf(ws);
  if (!plan.features.autoHotspots) return undefined;
  return plan.features.products ? options : { ...options, products: false };
}

/** Plan for new workspaces: DEFAULT_PLAN, else Free. */
export function defaultPlan(): PlanId {
  const env = process.env.DEFAULT_PLAN as PlanId | undefined;
  return env && (PLAN_IDS as readonly string[]).includes(env) ? env : "free";
}
