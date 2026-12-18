import { z } from "zod";

/**
 * Plans: what a workspace may use. The ONE place to change prices, limits and features.
 * Shared by the API (enforcement) and the studio (Settings > Plan & usage, disabled controls).
 *
 * A workspace has a plan plus optional overrides (set by a platform admin), e.g. a custom
 * number of live publications for one client. `null` in a limit means unlimited.
 */

export const PLAN_IDS = ["free", "standard", "commerce", "agency"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const LIMIT_KEYS = ["livePublications", "members", "storageMb", "feeds", "pagesPerPdf", "apiKeys", "aiCreditsPerMonth"] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];
export type PlanLimits = Record<LimitKey, number | null>;

export const FEATURE_KEYS = [
  "products",
  "autoHotspots",
  "scheduling",
  "passwordProtection",
  "customCode",
  "googleAnalytics",
  "apiAccess",
  "aiAssistant",
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type PlanFeatures = Record<FeatureKey, boolean>;

export type Plan = {
  id: PlanId;
  name: string;
  // PRICING (commented out for now). Restore together with the price display in
  // screens/settings/plan/current_plan.tsx and compare_plans.tsx.
  // /** Monthly list price per workspace (client brand), before tax. */
  // price: { inr: number; eur: number } | null;
  description: string;
  limits: PlanLimits;
  features: PlanFeatures;
};

const none: PlanFeatures = {
  products: false,
  autoHotspots: false,
  scheduling: false,
  passwordProtection: false,
  customCode: false,
  googleAnalytics: false,
  apiAccess: false,
  aiAssistant: false,
};
const all: PlanFeatures = Object.fromEntries(FEATURE_KEYS.map((k) => [k, true])) as PlanFeatures;

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    name: "Free",
    // price: null,
    description: "Try it out: one live catalog with links and video.",
    limits: { livePublications: 1, members: 2, storageMb: 500, feeds: 0, pagesPerPdf: 50, apiKeys: 0, aiCreditsPerMonth: 0 },
    features: { ...none, autoHotspots: true },
  },
  standard: {
    id: "standard",
    name: "Standard",
    // price: { inr: 3999, eur: 39 },
    description: "Catalogs with links, media, contents, analytics and passwords.",
    limits: { livePublications: 10, members: 5, storageMb: 5_000, feeds: 0, pagesPerPdf: 300, apiKeys: 2, aiCreditsPerMonth: 0 },
    features: { ...none, autoHotspots: true, scheduling: true, passwordProtection: true, googleAnalytics: true, apiAccess: true },
  },
  commerce: {
    id: "commerce",
    name: "Commerce",
    // price: { inr: 12999, eur: 129 },
    description: "Shoppable catalogs: product feeds, live prices, custom cart code.",
    limits: { livePublications: 50, members: 15, storageMb: 25_000, feeds: 5, pagesPerPdf: 1_000, apiKeys: 10, aiCreditsPerMonth: 500 },
    features: { ...all },
  },
  agency: {
    id: "agency",
    name: "Agency",
    // price: { inr: 14999, eur: 149 },
    description: "For agencies running many brands: highest limits, everything included.",
    limits: { livePublications: null, members: 50, storageMb: 100_000, feeds: 20, pagesPerPdf: 2_000, apiKeys: 25, aiCreditsPerMonth: 2_000 },
    features: { ...all },
  },
};

export const LIMIT_LABELS: Record<LimitKey, { label: string; unit?: string }> = {
  livePublications: { label: "Live publications" },
  members: { label: "Members" },
  storageMb: { label: "File storage", unit: "MB" },
  feeds: { label: "Product feeds" },
  pagesPerPdf: { label: "Pages per PDF" },
  apiKeys: { label: "API keys" },
  aiCreditsPerMonth: { label: "AI credits per month" },
};

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  products: "Products, feeds and product hotspots",
  autoHotspots: "Automatic hotspots",
  scheduling: "Scheduled publishing",
  passwordProtection: "Password-protected publications",
  customCode: "Custom code in the reader",
  googleAnalytics: "Google Analytics 4",
  apiAccess: "API access",
  aiAssistant: "AI assistant (coming soon)",
};

/** Overrides stored on a workspace; anything left out comes from the plan. */
export const plan_overrides_schema = z
  .object({
    limits: z.object(Object.fromEntries(LIMIT_KEYS.map((k) => [k, z.number().int().min(0).max(1_000_000).nullable()]))).partial(),
    features: z.object(Object.fromEntries(FEATURE_KEYS.map((k) => [k, z.boolean()]))).partial(),
  })
  .partial()
  .strict();
export type PlanOverrides = z.infer<typeof plan_overrides_schema>;

/** `enforced` is false when plan limits are off (PLAN_LIMITS=off, the local product): nothing is limited. */
export type EffectivePlan = { id: PlanId; name: string; limits: PlanLimits; features: PlanFeatures; overridden: boolean; enforced: boolean };

/** Every feature, no limits: what each workspace gets when plan limits are off. */
export function unlimited_plan(plan_id: string | null | undefined): EffectivePlan {
  const id = (PLAN_IDS as readonly string[]).includes(plan_id ?? "") ? (plan_id as PlanId) : "free";
  const limits = Object.fromEntries(LIMIT_KEYS.map((k) => [k, null])) as PlanLimits;
  return { id, name: "Unlimited", limits, features: { ...all }, overridden: false, enforced: false };
}

/** The plan as it applies to one workspace: plan defaults with its overrides on top. */
export function effective_plan(plan_id: string | null | undefined, overrides: PlanOverrides | null | undefined): EffectivePlan {
  const plan = PLANS[(PLAN_IDS as readonly string[]).includes(plan_id ?? "") ? (plan_id as PlanId) : "free"];
  const o = overrides ?? {};
  const limits = { ...plan.limits, ...(o.limits as Partial<PlanLimits> | undefined) };
  const features = { ...plan.features, ...(o.features as Partial<PlanFeatures> | undefined) };
  const overridden = Object.keys(o.limits ?? {}).length + Object.keys(o.features ?? {}).length > 0;
  return { id: plan.id, name: plan.name, limits, features, overridden, enforced: true };
}

export type PlanUsage = Record<Exclude<LimitKey, "pagesPerPdf">, number>;

export type PlanResponse = {
  plan: EffectivePlan;
  usage: PlanUsage;
  /** True for platform admins (PLATFORM_ADMIN_EMAILS): they may change the plan. */
  canChangePlan: boolean;
};

export const update_plan_body = z.object({
  plan: z.enum(PLAN_IDS),
  overrides: plan_overrides_schema.optional(),
});
