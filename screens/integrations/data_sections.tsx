import Link from "next/link";
import { DocSection } from "@/components/doc_section";
import { PlanNotice } from "@/components/plan_notice";
import { FEED_FIELDS } from "@/types/settings";
import { Chip, CopyCode } from "@/ui";
import { CSV_FEED_EXAMPLE } from "./examples";

const GA4_EVENTS = ["flipbook_open", "flipbook_page_view", "flipbook_hotspot_click", "flipbook_product_view", "flipbook_shop_click"];
const REQUIRED_FIELDS = new Set(["sku", "title"]);

function CodeList({ items, required }: { items: readonly string[]; required?: Set<string> }) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-2.5 gap-y-1.5 p-0">
      {items.map((item) => (
        <li key={item} className="flex items-center gap-[5px]">
          <code>{item}</code>
          {required?.has(item) && <Chip tone="warn">required</Chip>}
        </li>
      ))}
    </ul>
  );
}

/** Feed formats and the product fields a feed can fill. */
export function FeedsSection({ ws }: { ws: string }) {
  return (
    <DocSection id="feeds" title="Product feeds">
      <PlanNotice ws={ws} feature="products" />
      <p>
        Connect a feed in <Link href={`/w/${ws}/products/feeds/new`}>Products → Feeds</Link>: a URL we fetch on a schedule, or an uploaded file. Formats: CSV, TSV and Google Shopping XML (RSS or
        Atom). Column names are matched for you; you can change the mapping. Start a sync from your systems with <code>POST /feeds/{"{id}"}/sync</code>.
      </p>
      <h3>Fields</h3>
      <CodeList items={FEED_FIELDS} required={REQUIRED_FIELDS} />
      <CopyCode title="Smallest CSV feed" code={CSV_FEED_EXAMPLE} />
    </DocSection>
  );
}

/** The events every flipbook sends to the workspace's GA4 property. */
export function AnalyticsSection({ ws }: { ws: string }) {
  return (
    <DocSection id="ga4" title="Google Analytics 4">
      <PlanNotice ws={ws} feature="googleAnalytics" />
      <p>
        Add your measurement ID (G-…) in <Link href={`/w/${ws}/settings?tab=viewer`}>Settings → Viewer</Link>. Every flipbook then also sends these events to your GA4 property, with{" "}
        <code>publication_name</code>, <code>publication_id</code>, <code>page_number</code> and <code>item_id</code> (SKU):
      </p>
      <CodeList items={GA4_EVENTS} />
      <p className="text-muted">Mention GA4 in your site&apos;s cookie notice where the law requires consent.</p>
    </DocSection>
  );
}
