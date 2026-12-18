import { CopyField } from "@/components/copy_field";
import { SectionCard } from "@/components/section_card";
import { is_public_status } from "@/types/enums";
import type { PublicationDetail } from "@/types/api";
import { CopyCode } from "@/ui";
import { ShortLink } from "./short_link";

type ShareCardProps = { ws: string; publication: PublicationDetail; origin: string; canEdit: boolean };

/** The public link, the short link and the embed code. */
export function ShareCard({ ws, publication, origin, canEdit }: ShareCardProps) {
  const viewer_url = `${origin}${publication.viewerUrl}`;
  const embed_code = `<iframe src="${viewer_url}/embed" width="100%" height="640" style="border:0" allowfullscreen title="${publication.name.replace(/"/g, "&quot;")}"></iframe>`;

  return (
    <SectionCard title="Share">
      {!is_public_status(publication.status) && <p className="text-sm text-muted">Set the status to Live or Unlisted before you share. Until then the link only works for your team.</p>}
      <CopyField label="Public link" value={viewer_url} />
      <ShortLink ws={ws} publication={publication} origin={origin} canEdit={canEdit} />
      <CopyCode title="Embed on your website" code={embed_code} />
      <small className="text-xs text-muted">
        Custom-action hotspots send a <code>flipbook:action</code> message to your page.
      </small>
    </SectionCard>
  );
}
