import Link from "next/link";
import { DocSection } from "@/components/doc_section";
import { PlanNotice } from "@/components/plan_notice";
import { SCRIPT_EVENTS, SCRIPT_METHODS } from "@/common/viewer_script";
import { CopyCode } from "@/ui";
import { CART_SCRIPT_EXAMPLE, embed_example } from "./examples";

/** Embedding the reader in an iframe, and the direct links. */
export function EmbedSection({ ws, origin, name }: { ws: string; origin: string; name: string }) {
  return (
    <DocSection id="embed" title="Embed the reader on your website">
      <p>
        Paste this where the flipbook should appear. Replace <code>your-publication</code> with the publication&apos;s address (shown on its page). Add <code>?page=4</code> to open on a page.
      </p>
      <CopyCode title="HTML" code={embed_example(origin, ws, name)} />
      <p>
        Direct link: <code>{`${origin}/v/${ws}/your-publication`}</code>. All live catalogs of this workspace: <code>{`${origin}/v/${ws}`}</code>.
      </p>
    </DocSection>
  );
}

const LIST_CLASS = "m-0 mt-2 flex list-none flex-col gap-2.5 p-0 text-sm [&_li]:flex [&_li]:flex-col [&_li]:gap-[3px] [&_span]:leading-snug [&_span]:text-muted";

/** The sandboxed script API that runs inside every flipbook. */
export function CustomCodeSection({ ws }: { ws: string }) {
  return (
    <DocSection id="code" title="Custom code in the reader">
      <PlanNotice ws={ws} feature="customCode" />
      <p>
        Code saved in <Link href={`/w/${ws}/settings?tab=code`}>Settings → Custom code</Link> runs in every flipbook of this workspace, in a sandbox: it can call your own APIs (cart,
        analytics) but cannot read the page or its cookies.
      </p>
      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <h3>Methods</h3>
          <ul className={LIST_CLASS}>
            {SCRIPT_METHODS.map((method) => (
              <li key={method.sig}>
                <code>{method.sig}</code>
                <span>{method.help}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3>Events</h3>
          <ul className={LIST_CLASS}>
            {SCRIPT_EVENTS.map((event) => (
              <li key={event.name}>
                <code>{`api.on("${event.name}", ${event.data} => …)`}</code>
                <span>{event.help}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <CopyCode title="Add to cart from a product hotspot" code={CART_SCRIPT_EXAMPLE} />
    </DocSection>
  );
}

const COMING_NEXT = [
  ["Webhooks", "Notify your systems when a publication is converted, published or a feed sync fails."],
  ["Upload through the API", "Create publications from your CMS without the studio."],
  ["Single sign-on", "Sign in with your company account (Google Workspace, Microsoft)."],
];

export function ComingNextSection() {
  return (
    <DocSection id="soon" title="Coming next">
      <ul className={LIST_CLASS}>
        {COMING_NEXT.map(([title, text]) => (
          <li key={title}>
            <b>{title}</b>
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </DocSection>
  );
}
