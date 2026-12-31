"use client";

import { useParams, usePathname, useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/page_header";
import { StudioPage } from "@/components/studio_page";
import { ViewerSettingsForm } from "@/components/viewer_settings_form";
import { has_admin_rights } from "@/common/roles";
import { useUpdateWorkspace, useWorkspace } from "@/hooks/queries/use_workspace";
import { TabLinks } from "@/ui";
import { CustomCodeTab } from "./custom_code";
import { GeneralTab } from "./general_tab";
import { MembersTab } from "./members";

const TABS = [
  { key: "general", label: "General" },
  { key: "members", label: "Members" },
  { key: "viewer", label: "Viewer" },
  { key: "code", label: "Custom code" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

const is_tab = (value: string | null): value is TabKey => TABS.some((tab) => tab.key === value);

/** Workspace settings, one tab per area; the open tab lives in the address (?tab=). */
export function SettingsScreen() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const pathname = usePathname();
  const requested = useSearchParams().get("tab");
  const workspace = useWorkspace(ws);
  const tab: TabKey = is_tab(requested) ? requested : "general";
  const update = useUpdateWorkspace(ws);

  if (!workspace.data) return null;

  const { id, name, settings } = workspace.data.workspace;
  const is_admin = has_admin_rights(workspace.data.role);

  return (
    <StudioPage className="max-w-[1000px]">
      <title>{`Settings · ${name}`}</title>
      <PageHeader crumbs={name} title="Settings" description="Workspace details, members and how your catalogs look to readers." />
      <TabLinks label="Settings sections" tabs={TABS.map((item) => ({ href: `${pathname}?tab=${item.key}`, label: item.label, active: item.key === tab }))} />

      <div className="-mt-1 flex flex-col gap-4">
        {tab === "general" && <GeneralTab ws={ws} id={id} name={name} canEdit={is_admin} />}
        {tab === "members" && <MembersTab ws={ws} isAdmin={is_admin} />}
        {tab === "viewer" && (
          <ViewerSettingsForm
            key={JSON.stringify(settings)}
            settings={settings}
            canEdit={is_admin}
            pending={update.isPending}
            error={update.error}
            onSave={(next, mode) => update.mutateAsync({ settings: next, settingsMode: mode })}
          />
        )}
        {tab === "code" && <CustomCodeTab key={settings.codeInjection ?? ""} ws={ws} savedCode={settings.codeInjection ?? ""} canEdit={is_admin} />}
      </div>
    </StudioPage>
  );
}
