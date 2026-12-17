"use client";

import { useParams, useRouter } from "next/navigation";
import { UnlockForm } from "@/components/unlock_form";

/** The password prompt at its own address, e.g. for links in emails. */
export function UnlockScreen() {
  const { workspace, slug } = useParams<{ workspace: string; slug: string }>();
  const router = useRouter();
  return <UnlockForm ws={workspace} slug={slug} onUnlocked={() => router.replace(`/v/${workspace}/${slug}`)} />;
}
