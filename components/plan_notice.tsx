"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useHasFeature } from "@/hooks/queries/use_plan";
import { FEATURE_LABELS, type FeatureKey } from "@/types/plans";
import { Alert } from "@/ui";

/**
 * Shown where a feature is not in the workspace's plan; nothing when it is, or while the plan
 * loads. Links to Settings > Plan & usage.
 */
export function PlanNotice({ ws, feature, children }: { ws: string; feature: FeatureKey; children?: ReactNode }) {
  const has_feature = useHasFeature(ws, feature);
  if (has_feature !== false) return null;

  return (
    <Alert tone="warn" title={`${FEATURE_LABELS[feature]} is not included in this workspace's plan.`}>
      {children ?? "You can look around, but saving is turned off."}{" "}
      <Link href={`/w/${ws}/settings?tab=plan`} className="font-semibold text-current">
        See plan and usage
      </Link>
    </Alert>
  );
}
