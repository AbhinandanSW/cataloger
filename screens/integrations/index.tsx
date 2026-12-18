"use client";

import { useParams, usePathname, useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/page_header";
import { StudioPage } from "@/components/studio_page";
import { EXTERNAL_API_BASE } from "@/common/api_client";
import { useOrigin } from "@/hooks/use_origin";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import { TabLinks } from "@/ui";
import { ApiTab } from "./api_tab";
import { AnalyticsSection, FeedsSection } from "./data_sections";
import { ComingNextSection, CustomCodeSection, EmbedSection } from "./reader_sections";

const TABS = [
  { key: "api", label: "External API" },
  { key: "embed", label: "Embed" },
  { key: "scripts", label: "Custom scripts" },
  { key: "data", label: "Feeds & analytics" },
] as const;

type TabKey = (typeof TABS)[number]["key"];
const is_tab = (value: string | null): value is TabKey => TABS.some((tab) => tab.key === value);

/**
 * Every way to connect the studio to other systems, one tab per kind, with examples filled in
 * for this workspace. The open tab lives in the address (?tab=).
 */
export function IntegrationsScreen() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const pathname = usePathname();
  const params = useSearchParams();
  const workspace = useWorkspace(ws);
  const origin = useOrigin();
  if (!workspace.data) return null;

  const name = workspace.data.workspace.name;
  const requested = params.get("tab");
  const tab: TabKey = is_tab(requested) ? requested : "api";

  return (
    <StudioPage className={tab === "api" ? "max-w-[1200px]" : "max-w-[1000px]"}>
      <title>{`Integrations · ${name}`}</title>
      <PageHeader crumbs={name} title="Integrations" description="Connect WizCatalog to your shop, CMS, website and analytics. Examples use this workspace's address." />
      <TabLinks label="Integration types" tabs={TABS.map((item) => ({ href: `${pathname}?tab=${item.key}`, label: item.label, active: item.key === tab }))} />

      {tab === "api" && <ApiTab ws={ws} base={`${origin}${EXTERNAL_API_BASE}`} group={params.get("group")} />}
      {tab === "embed" && <EmbedSection ws={ws} origin={origin} name={name} />}
      {tab === "scripts" && <CustomCodeSection ws={ws} />}
      {tab === "data" && (
        <>
          <FeedsSection ws={ws} />
          <AnalyticsSection ws={ws} />
          <ComingNextSection />
        </>
      )}
    </StudioPage>
  );
}
