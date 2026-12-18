import { Box, Chip, Eyebrow } from "@/ui";
import { FEATURE_KEYS, FEATURE_LABELS, LIMIT_LABELS, PLANS, type PlanResponse } from "@/types/plans";
import { format_limit } from "./format";
import { UsageMeter } from "./usage_meter";

const METERED = ["livePublications", "members", "storageMb", "feeds", "apiKeys"] as const;

/** The workspace's plan: price, usage against each limit, and the features it includes. */
export function CurrentPlan({ data }: { data: PlanResponse }) {
  const { plan, usage, canChangePlan } = data;
  const definition = PLANS[plan.id];

  return (
    <Box as="section" aria-labelledby="plan-title" className="flex flex-col gap-[18px] px-6 py-[22px]">
      <div className="flex flex-col items-start justify-between gap-6 sm:flex-row">
        <div>
          <Eyebrow className="text-accent">Current plan</Eyebrow>
          <h2 id="plan-title" className="mb-1 mt-0.5 flex items-center gap-2.5 text-[22px]">
            {plan.name}
            {plan.overridden && <Chip tone="warn">custom limits</Chip>}
          </h2>
          <p className="text-sm text-muted">{definition.description}</p>
        </div>
        {/* PRICING: commented out
        <p className="flex flex-col whitespace-nowrap text-sm text-muted sm:text-right">
          {definition.price ? (
            <>
              <span>
                <b className="text-[22px] text-ink">₹{formatCount(definition.price.inr)}</b> / month
              </span>
              <small>€{definition.price.eur} · before tax</small>
            </>
          ) : (
            <b className="text-[22px] text-ink">Free</b>
          )}
        </p>
        */}
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-x-6 gap-y-3.5">
        {METERED.map((key) => (
          <UsageMeter key={key} label={LIMIT_LABELS[key].label} used={usage[key]} max={plan.limits[key]} storage={key === "storageMb"} />
        ))}
        <div className="flex flex-col gap-[7px] rounded-md border border-line px-3.5 py-3">
          <div className="flex items-baseline justify-between gap-2.5 text-sm">
            <span>{LIMIT_LABELS.pagesPerPdf.label}</span>
            <b>up to {format_limit("pagesPerPdf", plan.limits.pagesPerPdf)}</b>
          </div>
          <p className="text-sm text-muted">Checked when a PDF is converted.</p>
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm">Included</h3>
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-x-6 gap-y-1.5 p-0 text-sm">
          {FEATURE_KEYS.map((feature) => {
            const included = plan.features[feature];
            return (
              <li key={feature} className={included ? "flex items-baseline gap-2" : "flex items-baseline gap-2 text-faint"}>
                <span aria-hidden="true" className={included ? "w-3.5 font-bold text-accent" : "w-3.5 font-bold"}>
                  {included ? "✓" : "–"}
                </span>
                {FEATURE_LABELS[feature]}
                <span className="sr-only">{included ? " (included)" : " (not included)"}</span>
              </li>
            );
          })}
        </ul>
      </div>

      {!canChangePlan && <p className="text-sm text-muted">To change plan or limits, contact us; changes apply at once and nothing is deleted.</p>}
    </Box>
  );
}
