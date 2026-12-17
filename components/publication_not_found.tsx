import Link from "next/link";
import { EmptyState } from "@/components/empty_state";
import { StudioPage } from "@/components/studio_page";

/** Shown on a publication page whose publication no longer exists. */
export function PublicationNotFound({ ws }: { ws: string }) {
  return (
    <StudioPage>
      <EmptyState title="Publication not found" action={<Link href={`/w/${ws}`}>Back to publications</Link>}>
        It may have been deleted.
      </EmptyState>
    </StudioPage>
  );
}
