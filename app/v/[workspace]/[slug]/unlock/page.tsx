"use client";

import { useParams, useRouter } from "next/navigation";
import { Suspense } from "react";
import { UnlockForm } from "@/components/UnlockForm/UnlockForm";

/** /v/[workspace]/[slug]/unlock — password prompt as its own address (e.g. for links in emails). */
export default function UnlockPage() {
  return (
    <Suspense fallback={null}>
      <Unlock />
    </Suspense>
  );
}

function Unlock() {
  const { workspace, slug } = useParams<{ workspace: string; slug: string }>();
  const router = useRouter();
  return <UnlockForm ws={workspace} slug={slug} onUnlocked={() => router.replace(`/v/${workspace}/${slug}`)} />;
}
