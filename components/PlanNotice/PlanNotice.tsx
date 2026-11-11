"use client";

import Link from "next/link";
import { useHasFeature } from "@/hooks/usePlan";
import { FEATURE_LABELS, type FeatureKey } from "@/types/plans";
import styles from "./PlanNotice.module.css";

/**
 * Shown where a feature is not in the workspace's plan (renders nothing when it is, or while
 * the plan loads). Points to Settings > Plan & usage, where limits and options are listed.
 */
export function PlanNotice({ ws, feature, children }: { ws: string; feature: FeatureKey; children?: React.ReactNode }) {
  const has = useHasFeature(ws, feature);
  if (has !== false) return null;
  return (
    <div className={styles.notice} role="note">
      <b>{FEATURE_LABELS[feature]} is not included in this workspace&apos;s plan.</b>
      <span>
        {children ?? "You can look around, but saving is turned off."}{" "}
        <Link href={`/w/${ws}/settings?tab=plan`}>See plan and usage</Link>
      </span>
    </div>
  );
}
