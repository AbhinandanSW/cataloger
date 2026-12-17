"use client";

import { useParams } from "next/navigation";
import { DocContents } from "@/components/doc_section";
import { PageHeader } from "@/components/page_header";
import { StudioPage } from "@/components/studio_page";
import { EXTERNAL_API_BASE } from "@/common/api_client";
import { useOrigin } from "@/hooks/use_origin";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import { AnalyticsSection, FeedsSection } from "./data_sections";
import { EndpointsSection } from "./endpoints_section";
import { ComingNextSection, CustomCodeSection, EmbedSection } from "./reader_sections";
import { RestApiSection } from "./rest_api_section";

const SECTIONS = [
  { id: "api", label: "REST API" },
  { id: "endpoints", label: "Endpoints" },
  { id: "embed", label: "Embed the reader" },
  { id: "code", label: "Custom code" },
  { id: "feeds", label: "Product feeds" },
  { id: "ga4", label: "Google Analytics 4" },
  { id: "soon", label: "Coming next" },
];

/** Every way to connect the studio to other systems, with examples filled in for this workspace. */
export function IntegrationsScreen() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const workspace = useWorkspace(ws);
  const origin = useOrigin();
  if (!workspace.data) return null;

  const name = workspace.data.workspace.name;

  return (
    <StudioPage className="max-w-[1000px]">
      <title>{`Integrations · ${name}`}</title>
      <PageHeader crumbs={name} title="Integrations" description="Connect Catorella to your shop, CMS, website and analytics. Examples below use this workspace's address." />
      <DocContents sections={SECTIONS} />

      <RestApiSection ws={ws} base={`${origin}${EXTERNAL_API_BASE}`} />
      <EndpointsSection ws={ws} />
      <EmbedSection ws={ws} origin={origin} name={name} />
      <CustomCodeSection ws={ws} />
      <FeedsSection ws={ws} />
      <AnalyticsSection ws={ws} />
      <ComingNextSection />
    </StudioPage>
  );
}
