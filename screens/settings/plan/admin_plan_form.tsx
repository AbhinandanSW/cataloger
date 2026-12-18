"use client";

import { useState } from "react";
import { FormError } from "@/components/form_error";
import { useUpdatePlan } from "@/hooks/queries/use_plan";
import { FEATURE_KEYS, FEATURE_LABELS, LIMIT_KEYS, LIMIT_LABELS, PLAN_IDS, PLANS, type FeatureKey, type LimitKey, type PlanId, type PlanOverrides, type PlanResponse } from "@/types/plans";
import { Box, Button, Eyebrow, Select, TextField } from "@/ui";
import { format_limit } from "./format";

type FeatureChoice = "default" | "on" | "off";

/** Limits that differ from the plan, shown as typed overrides. */
function initial_limits(data: PlanResponse) {
  const limits: Partial<Record<LimitKey, string>> = {};
  for (const key of LIMIT_KEYS) {
    const value = data.plan.limits[key];
    if (value !== PLANS[data.plan.id].limits[key]) limits[key] = value == null ? "unlimited" : String(value);
  }
  return limits;
}

function initial_features(data: PlanResponse) {
  const features: Partial<Record<FeatureKey, FeatureChoice>> = {};
  for (const key of FEATURE_KEYS) {
    if (data.plan.features[key] !== PLANS[data.plan.id].features[key]) features[key] = data.plan.features[key] ? "on" : "off";
  }
  return features;
}

/** Platform admins only: choose the plan and override single limits or features. */
export function AdminPlanForm({ ws, data }: { ws: string; data: PlanResponse }) {
  const update = useUpdatePlan(ws);
  const [plan_id, set_plan_id] = useState<PlanId>(data.plan.id);
  const [limits, set_limits] = useState(() => initial_limits(data));
  const [features, set_features] = useState(() => initial_features(data));
  const [saved, set_saved] = useState(false);

  const bad_limit = LIMIT_KEYS.find((key) => {
    const value = limits[key]?.trim();
    return value && value !== "unlimited" && !/^\d+$/.test(value);
  });

  const change = <T,>(apply: (value: T) => void) => (value: T) => {
    apply(value);
    set_saved(false);
  };

  async function save() {
    const overrides: PlanOverrides = { limits: {}, features: {} };
    for (const key of LIMIT_KEYS) {
      const value = limits[key]?.trim();
      if (value) overrides.limits![key] = value === "unlimited" ? null : Number(value);
    }
    for (const key of FEATURE_KEYS) {
      const choice = features[key];
      if (choice && choice !== "default") overrides.features![key] = choice === "on";
    }
    set_saved(false);
    await update.mutateAsync({ plan: plan_id, overrides });
    set_saved(true);
  }

  const grid = "grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] items-end gap-x-4 gap-y-3";

  return (
    <Box as="section" aria-labelledby="admin-plan-title" className="flex flex-col gap-[18px] border-[#f3d9a4] bg-[#fffcf5] px-6 py-[22px]">
      <div>
        <Eyebrow className="text-accent">Platform admin</Eyebrow>
        <h2 id="admin-plan-title" className="text-base">
          Change plan and limits
        </h2>
        <p className="text-sm text-muted">Only you see this. Leave a limit empty to use the plan&apos;s value; type “unlimited” for no limit.</p>
      </div>

      <div className={grid}>
        <Select label="Plan" value={plan_id} options={PLAN_IDS.map((id) => ({ value: id, label: PLANS[id].name, description: PLANS[id].description }))} onChange={change(set_plan_id)} />
      </div>
      <div className={grid}>
        {LIMIT_KEYS.map((key) => (
          <TextField
            key={key}
            label={LIMIT_LABELS[key].label}
            value={limits[key] ?? ""}
            placeholder={`Plan: ${format_limit(key, PLANS[plan_id].limits[key])}`}
            inputMode="numeric"
            onChange={(event) => change(set_limits)({ ...limits, [key]: event.target.value })}
          />
        ))}
      </div>
      <div className={grid}>
        {FEATURE_KEYS.map((key) => (
          <Select
            key={key}
            size="sm"
            label={FEATURE_LABELS[key]}
            value={features[key] ?? "default"}
            options={[
              { value: "default", label: `Plan default (${PLANS[plan_id].features[key] ? "on" : "off"})` },
              { value: "on", label: "On" },
              { value: "off", label: "Off" },
            ]}
            onChange={(choice) => change(set_features)({ ...features, [key]: choice })}
          />
        ))}
      </div>

      {bad_limit && <p className="text-sm text-bad">{LIMIT_LABELS[bad_limit].label}: use a whole number or “unlimited”.</p>}
      <FormError error={update.error} />
      <div className="flex items-center gap-3">
        <Button variant="primary" disabled={update.isPending || Boolean(bad_limit)} onClick={() => save().catch(() => {})}>
          {update.isPending ? "Saving…" : "Save plan"}
        </Button>
        {saved && <span className="text-sm font-semibold text-ok">Saved. Applies at once.</span>}
      </div>
    </Box>
  );
}
