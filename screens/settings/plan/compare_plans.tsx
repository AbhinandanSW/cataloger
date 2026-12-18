import { cn } from "@/common/cn";
import { SectionCard } from "@/components/section_card";
import { FEATURE_KEYS, FEATURE_LABELS, LIMIT_KEYS, LIMIT_LABELS, PLAN_IDS, PLANS, type PlanId } from "@/types/plans";
import { format_limit } from "./format";

/** All plans side by side, with the current one highlighted. */
export function ComparePlans({ current }: { current: PlanId }) {
  const column = (id: PlanId) => cn(id === current && "bg-accent-soft font-semibold");
  const rows = [
    ...LIMIT_KEYS.map((key) => ({ label: LIMIT_LABELS[key].label, value: (id: PlanId) => format_limit(key, PLANS[id].limits[key]) })),
    ...FEATURE_KEYS.map((feature) => ({ label: FEATURE_LABELS[feature], value: (id: PlanId) => (PLANS[id].features[feature] ? "✓" : "–") })),
  ];

  return (
    <SectionCard title="Compare plans">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm [&_td]:whitespace-nowrap [&_:is(td,th)]:border-b [&_:is(td,th)]:border-line [&_:is(td,th)]:px-2.5 [&_:is(td,th)]:py-2 [&_:is(td,th)]:text-center">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Limit or feature</span>
              </th>
              {PLAN_IDS.map((id) => {
                // const price = PLANS[id].price; // PRICING: commented out
                return (
                  <th key={id} scope="col" className={cn("align-bottom", column(id))}>
                    {PLANS[id].name}
                    {/* PRICING: commented out
                    <small className="block font-medium text-muted">{price ? `₹${formatCount(price.inr)}/mo` : "Free"}</small>
                    */}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="text-left! font-medium text-muted">
                  {row.label}
                </th>
                {PLAN_IDS.map((id) => (
                  <td key={id} className={column(id)}>
                    {row.value(id)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}
