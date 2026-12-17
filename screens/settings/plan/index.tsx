"use client";

import { FormError } from "@/components/form_error";
import { usePlan } from "@/hooks/queries/use_plan";
import { Skeleton } from "@/ui";
import { AdminPlanForm } from "./admin_plan_form";
import { ComparePlans } from "./compare_plans";
import { CurrentPlan } from "./current_plan";

/** Plan and usage: the current plan, all plans compared, and the admin-only plan form. */
export function PlanTab({ ws }: { ws: string }) {
  const plan = usePlan(ws);

  if (plan.error) return <FormError error={plan.error} />;
  if (!plan.data) return <Skeleton className="h-[120px]" />;

  return (
    <>
      <CurrentPlan data={plan.data} />
      <ComparePlans current={plan.data.plan.id} />
      {plan.data.canChangePlan && <AdminPlanForm key={JSON.stringify(plan.data.plan)} ws={ws} data={plan.data} />}
    </>
  );
}
