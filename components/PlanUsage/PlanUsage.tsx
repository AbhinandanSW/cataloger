"use client";

import { useState } from "react";
import { Button } from "@/components/Button/Button";
import { FormError } from "@/components/FormError/FormError";
import { Select } from "@/components/Select/Select";
import { usePlan, useUpdatePlan } from "@/hooks/usePlan";
import {
  FEATURE_KEYS,
  FEATURE_LABELS,
  LIMIT_KEYS,
  LIMIT_LABELS,
  PLAN_IDS,
  PLANS,
  type FeatureKey,
  type LimitKey,
  type PlanId,
  type PlanOverrides,
  type PlanResponse,
} from "@/types/plans";
import styles from "./PlanUsage.module.css";

const fmt = (n: number) => n.toLocaleString("en-IN");
const limitText = (key: LimitKey, v: number | null) => (v == null ? "Unlimited" : key === "storageMb" ? sizeText(v) : fmt(v));
const sizeText = (mb: number) => (mb >= 1000 ? `${(mb / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1 })} GB` : `${fmt(mb)} MB`);

/** Settings > Plan & usage: current plan, usage against limits, features, plan comparison. */
export function PlanUsage({ ws }: { ws: string }) {
  const plan = usePlan(ws);
  if (plan.error) return <FormError error={plan.error} />;
  if (!plan.data) return <section className={styles.card} aria-busy="true" />;
  const { plan: p, usage, canChangePlan } = plan.data;
  const def = PLANS[p.id];

  return (
    <>
      <section className={styles.card} aria-labelledby="plan-h">
        <div className={styles.head}>
          <div>
            <p className={styles.kicker}>Current plan</p>
            <h2 id="plan-h">
              {p.name}
              {p.overridden && <span className={styles.custom}>custom limits</span>}
            </h2>
            <p className={styles.muted}>{def.description}</p>
          </div>
          <p className={styles.price}>
            {def.price ? (
              <>
                <b>₹{fmt(def.price.inr)}</b> / month
                <small>€{def.price.eur} · before tax</small>
              </>
            ) : (
              <b>Free</b>
            )}
          </p>
        </div>

        <div className={styles.meters}>
          {(["livePublications", "members", "storageMb", "feeds", "apiKeys"] as const).map((k) => (
            <Meter key={k} label={LIMIT_LABELS[k].label} used={usage[k]} max={p.limits[k]} storage={k === "storageMb"} />
          ))}
          <div className={styles.meter}>
            <div className={styles.meterTop}>
              <span>{LIMIT_LABELS.pagesPerPdf.label}</span>
              <b>up to {limitText("pagesPerPdf", p.limits.pagesPerPdf)}</b>
            </div>
            <p className={styles.muted}>Checked when a PDF is converted.</p>
          </div>
        </div>

        <div>
          <h3 className={styles.sub}>Included</h3>
          <ul className={styles.features}>
            {FEATURE_KEYS.map((f) => (
              <li key={f} className={p.features[f] ? styles.yes : styles.no}>
                <span aria-hidden="true">{p.features[f] ? "✓" : "–"}</span>
                {FEATURE_LABELS[f]}
                <span className="sr-only">{p.features[f] ? " (included)" : " (not included)"}</span>
              </li>
            ))}
          </ul>
        </div>
        {!canChangePlan && <p className={styles.muted}>To change plan or limits, contact us; changes apply at once and nothing is deleted.</p>}
      </section>

      <Compare current={p.id} />
      {canChangePlan && <AdminPlanForm key={JSON.stringify(plan.data.plan)} ws={ws} data={plan.data} />}
    </>
  );
}

function Meter({ label, used, max, storage }: { label: string; used: number; max: number | null; storage?: boolean }) {
  const pct = max == null ? 0 : max === 0 ? 100 : Math.min(100, (used / max) * 100);
  const full = max != null && used >= max;
  const show = (v: number) => (storage ? sizeText(v) : fmt(v));
  return (
    <div className={styles.meter}>
      <div className={styles.meterTop}>
        <span>{label}</span>
        <b className={full ? styles.full : undefined}>
          {show(used)} <small>of {max == null ? "unlimited" : max === 0 ? "none included" : show(max)}</small>
        </b>
      </div>
      <div
        className={styles.bar}
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max ?? used}
        aria-valuenow={used}
      >
        <i className={full ? styles.barFull : undefined} style={{ width: `${max == null ? 4 : pct}%` }} />
      </div>
    </div>
  );
}

/** All plans side by side, current one highlighted. */
function Compare({ current }: { current: PlanId }) {
  return (
    <section className={styles.card} aria-labelledby="compare-h">
      <h2 id="compare-h">Compare plans</h2>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Limit or feature</span>
              </th>
              {PLAN_IDS.map((id) => (
                <th key={id} scope="col" className={id === current ? styles.currentCol : undefined}>
                  {PLANS[id].name}
                  <small>{PLANS[id].price ? `₹${fmt(PLANS[id].price!.inr)}/mo` : "Free"}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {LIMIT_KEYS.map((k) => (
              <tr key={k}>
                <th scope="row">{LIMIT_LABELS[k].label}</th>
                {PLAN_IDS.map((id) => (
                  <td key={id} className={id === current ? styles.currentCol : undefined}>
                    {limitText(k, PLANS[id].limits[k])}
                  </td>
                ))}
              </tr>
            ))}
            {FEATURE_KEYS.map((f) => (
              <tr key={f}>
                <th scope="row">{FEATURE_LABELS[f]}</th>
                {PLAN_IDS.map((id) => (
                  <td key={id} className={id === current ? styles.currentCol : undefined}>
                    {PLANS[id].features[f] ? "✓" : "–"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

type FeatureChoice = "default" | "on" | "off";

/** Platform admins only: choose the plan and override single limits or features. */
function AdminPlanForm({ ws, data }: { ws: string; data: PlanResponse }) {
  const update = useUpdatePlan(ws);
  const [planId, setPlanId] = useState<PlanId>(data.plan.id);
  const [limits, setLimits] = useState<Partial<Record<LimitKey, string>>>(() => {
    // Show the effective values that differ from the plan as overrides.
    const out: Partial<Record<LimitKey, string>> = {};
    for (const k of LIMIT_KEYS) {
      const v = data.plan.limits[k];
      if (v !== PLANS[data.plan.id].limits[k]) out[k] = v == null ? "unlimited" : String(v);
    }
    return out;
  });
  const [features, setFeatures] = useState<Partial<Record<FeatureKey, FeatureChoice>>>(() => {
    const out: Partial<Record<FeatureKey, FeatureChoice>> = {};
    for (const f of FEATURE_KEYS) if (data.plan.features[f] !== PLANS[data.plan.id].features[f]) out[f] = data.plan.features[f] ? "on" : "off";
    return out;
  });
  const [saved, setSaved] = useState(false);

  const badLimit = LIMIT_KEYS.find((k) => {
    const v = limits[k]?.trim();
    return v && v !== "unlimited" && !/^\d+$/.test(v);
  });

  async function save() {
    const overrides: PlanOverrides = { limits: {}, features: {} };
    for (const k of LIMIT_KEYS) {
      const v = limits[k]?.trim();
      if (v) overrides.limits![k] = v === "unlimited" ? null : Number(v);
    }
    for (const f of FEATURE_KEYS) {
      const c = features[f];
      if (c && c !== "default") overrides.features![f] = c === "on";
    }
    setSaved(false);
    await update.mutateAsync({ plan: planId, overrides });
    setSaved(true);
  }

  return (
    <section className={`${styles.card} ${styles.admin}`} aria-labelledby="admin-h">
      <div>
        <p className={styles.kicker}>Platform admin</p>
        <h2 id="admin-h">Change plan and limits</h2>
        <p className={styles.muted}>Only you see this. Leave a limit empty to use the plan&apos;s value; type “unlimited” for no limit.</p>
      </div>
      <div className={styles.adminGrid}>
        <Select
          label="Plan"
          value={planId}
          options={PLAN_IDS.map((id) => ({ value: id, label: PLANS[id].name, description: PLANS[id].description }))}
          onChange={(v) => (setPlanId(v), setSaved(false))}
        />
      </div>
      <div className={styles.adminGrid}>
        {LIMIT_KEYS.map((k) => (
          <label key={k} className={styles.field}>
            <span>{LIMIT_LABELS[k].label}</span>
            <input
              value={limits[k] ?? ""}
              placeholder={`Plan: ${limitText(k, PLANS[planId].limits[k])}`}
              inputMode="numeric"
              onChange={(e) => (setLimits({ ...limits, [k]: e.target.value }), setSaved(false))}
            />
          </label>
        ))}
      </div>
      <div className={styles.adminGrid}>
        {FEATURE_KEYS.map((f) => (
          <Select
            key={f}
            size="sm"
            label={FEATURE_LABELS[f]}
            value={features[f] ?? "default"}
            options={[
              { value: "default", label: `Plan default (${PLANS[planId].features[f] ? "on" : "off"})` },
              { value: "on", label: "On" },
              { value: "off", label: "Off" },
            ]}
            onChange={(v) => (setFeatures({ ...features, [f]: v }), setSaved(false))}
          />
        ))}
      </div>
      {badLimit && <p className={styles.error}>{LIMIT_LABELS[badLimit].label}: use a whole number or “unlimited”.</p>}
      <FormError error={update.error} />
      <div className={styles.row}>
        <Button variant="primary" disabled={update.isPending || !!badLimit} onClick={() => save().catch(() => {})}>
          {update.isPending ? "Saving…" : "Save plan"}
        </Button>
        {saved && <span className={styles.ok}>Saved. Applies at once.</span>}
      </div>
    </section>
  );
}
