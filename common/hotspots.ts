import { hotspot_schema, type Hotspot, type HotspotActionType } from "@/types/overlay";

/** Human labels for each hotspot type (editor tools, chips, properties). */
export const ACTION_LABELS: Record<HotspotActionType, string> = {
  link: "Link",
  page: "Page jump",
  product: "Product",
  image: "Image",
  video: "Video",
  external: "External content",
  slideshow: "Slideshow",
  custom: "Custom action",
};

/**
 * What still needs filling in before a hotspot can be saved, or null if it is complete.
 * The rules live in the schema (types/overlay.ts); this only adds what depends on
 * the publication (page range) and features that are not built yet.
 */
export function hotspot_issue(h: Hotspot, page_count: number): string | null {
  const a = h.action;
  if (a.type === "image" && !a.assetId) return "Choose an image";
  if (a.type === "video" && a.source === "upload" && !a.assetId) return "Choose a video from the media library";
  if (a.type === "page" && a.page > page_count) return `Choose a page between 1 and ${page_count}`;
  if (a.type === "video" && a.source !== "upload" && !a.url) return "Paste a YouTube, Vimeo or .mp4 link";
  const parsed = hotspot_schema.safeParse(h);
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? "Some details are invalid");
}

/** YouTube / Vimeo / mp4 link -> embeddable URL (or null). */
export function video_embed_url(url: string, autoplay = false): { kind: "iframe" | "video"; src: string } | null {
  const ap = autoplay ? "1" : "0";
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{6,})/i);
  if (yt) return { kind: "iframe", src: `https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=${ap}&rel=0` };
  const vm = url.match(/vimeo\.com\/(\d+)/i);
  if (vm) return { kind: "iframe", src: `https://player.vimeo.com/video/${vm[1]}?autoplay=${ap}` };
  if (/\.mp4($|\?)/i.test(url)) return { kind: "video", src: url };
  return null;
}
