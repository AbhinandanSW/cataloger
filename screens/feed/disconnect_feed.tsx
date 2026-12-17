"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormError } from "@/components/form_error";
import { Modal } from "@/components/modal";
import { SectionCard } from "@/components/section_card";
import { useDeleteFeed } from "@/hooks/queries/use_feeds";
import type { FeedSummary } from "@/types/api";
import { Button } from "@/ui";

/** Removes the feed and its products, after a confirmation. */
export function DisconnectFeed({ ws, feed }: { ws: string; feed: FeedSummary }) {
  const router = useRouter();
  const remove = useDeleteFeed(ws);
  const [confirming, set_confirming] = useState(false);

  const disconnect = () =>
    remove
      .mutateAsync(feed.id)
      .then(() => router.replace(`/w/${ws}/products/feeds`))
      .catch(() => {});

  return (
    <>
      <SectionCard
        title="Disconnect feed"
        description="Its products are removed. Product hotspots keep their SKU and show a placeholder."
        actions={
          <Button variant="danger" onClick={() => set_confirming(true)}>
            Disconnect…
          </Button>
        }
        className="border-[color-mix(in_srgb,var(--color-bad)_25%,var(--color-line))]"
      />

      <Modal
        open={confirming}
        title="Disconnect this feed?"
        onClose={() => set_confirming(false)}
        footer={
          <>
            <Button onClick={() => set_confirming(false)}>Cancel</Button>
            <Button variant="danger" disabled={remove.isPending} onClick={disconnect}>
              {remove.isPending ? "Disconnecting…" : "Disconnect feed"}
            </Button>
          </>
        }
      >
        <FormError error={remove.error} />
        <p>
          “{feed.name}” and its {feed.productCount.toLocaleString()} products will be removed. Flipbooks keep working; product panels show a placeholder until another feed provides the same SKUs.
        </p>
      </Modal>
    </>
  );
}
