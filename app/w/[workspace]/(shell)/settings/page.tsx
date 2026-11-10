"use client";

import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { Button } from "@/components/Button/Button";
import { FormError, fieldErrors } from "@/components/FormError/FormError";
import { TextField } from "@/components/TextField/TextField";
import { Modal } from "@/components/Modal/Modal";
import { CustomCodeEditor } from "@/components/CustomCodeEditor/CustomCodeEditor";
import { ViewerSettingsForm } from "@/components/ViewerSettingsForm/ViewerSettingsForm";
import { Select, type SelectOption } from "@/components/Select/Select";
import type { MemberResponse } from "@/types/api";
import { hasAdminRights, ROLE_LABELS } from "@/utils/roles";
import { useMe } from "@/hooks/useMe";
import {
  useInviteMember,
  useMembers,
  useRemoveMember,
  useUpdateMemberRole,
  useUpdateWorkspace,
  useWorkspace,
} from "@/hooks/useWorkspace";
import type { WorkspaceRole } from "@/types/enums";
import styles from "./page.module.css";

type AssignableRole = Exclude<WorkspaceRole, "owner">;
const ROLES: SelectOption<AssignableRole>[] = [
  { value: "admin", label: "Admin", description: "Everything, including members and settings" },
  { value: "editor", label: "Editor", description: "Upload, edit hotspots and publish" },
  { value: "viewer", label: "Viewer", description: "Read-only access" },
];


export default function SettingsPage() {
  return (
    <Suspense fallback={null}>
      <Settings />
    </Suspense>
  );
}

const TABS = [
  { key: "general", label: "General" },
  { key: "members", label: "Members" },
  { key: "viewer", label: "Viewer" },
  { key: "code", label: "Custom code" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

function Settings() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const tabParam = useSearchParams().get("tab");
  const tab: TabKey = TABS.some((t) => t.key === tabParam) ? (tabParam as TabKey) : "general";
  const workspace = useWorkspace(ws);
  const isAdmin = hasAdminRights(workspace.data?.role);

  if (!workspace.data) return <div className={styles.page} />;
  const { name, settings } = workspace.data.workspace;

  return (
    <div className={styles.page}>
      <title>{`Settings · ${name}`}</title>
      <header>
        <h1>Workspace settings</h1>
      </header>
      <nav className={styles.tabs} role="tablist" aria-label="Settings sections">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={tab === t.key ? styles.tabOn : styles.tab}
            onClick={() => router.replace(`${pathname}?tab=${t.key}`, { scroll: false })}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <div role="tabpanel">
        {tab === "general" && <GeneralCard ws={ws} name={name} canEdit={isAdmin} />}
        {tab === "members" && <MembersCard ws={ws} isAdmin={isAdmin} />}
        {tab === "viewer" && (
          <ViewerSettingsForm key={JSON.stringify(settings)} ws={ws} settings={settings} canEdit={isAdmin} />
        )}
        {tab === "code" && (
          <CustomCodeEditor key={settings.codeInjection ?? ""} ws={ws} code={settings.codeInjection ?? ""} canEdit={isAdmin} />
        )}
      </div>
    </div>
  );
}

function GeneralCard({ ws, name, canEdit }: { ws: string; name: string; canEdit: boolean }) {
  const update = useUpdateWorkspace(ws);
  const [value, setValue] = useState(name);
  const [saved, setSaved] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaved(false);
    await update.mutateAsync({ name: value.trim() });
    setSaved(true);
  }

  return (
    <section className={styles.card} aria-labelledby="general-h">
      <div className={styles.cardHead}>
        <h2 id="general-h">General</h2>
      </div>
      <form className={styles.general} onSubmit={(e) => onSubmit(e).catch(() => {})}>
        <FormError error={update.error} />
        <TextField
          label="Workspace name"
          value={value}
          disabled={!canEdit}
          onChange={(e) => {
            setSaved(false);
            setValue(e.target.value);
          }}
          error={fieldErrors(update.error).name}
        />
        <TextField
          label="Address"
          value={ws}
          readOnly
          disabled
          hint={
            <>
              Public viewer links use <code>/v/{ws}/…</code>. The address cannot be changed yet.
            </>
          }
        />
        {canEdit && (
          <div className={styles.row}>
            <Button type="submit" variant="primary" disabled={update.isPending || !value.trim() || value.trim() === name}>
              {update.isPending ? "Saving…" : "Save"}
            </Button>
            {saved && <span className={styles.ok}>Saved</span>}
          </div>
        )}
      </form>
    </section>
  );
}

function MembersCard({ ws, isAdmin }: { ws: string; isAdmin: boolean }) {
  const router = useRouter();
  const me = useMe();
  const members = useMembers(ws);
  const invite = useInviteMember(ws);
  const updateRole = useUpdateMemberRole(ws);
  const remove = useRemoveMember(ws);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<AssignableRole>("editor");
  const [removing, setRemoving] = useState<MemberResponse | null>(null);
  const isMe = (userId: string) => userId === me.data?.user.id;

  async function onInvite(e: FormEvent) {
    e.preventDefault();
    await invite.mutateAsync({ email: email.trim(), role: inviteRole });
    setEmail("");
  }

  async function onRemove(member: MemberResponse) {
    await remove.mutateAsync(member.userId);
    setRemoving(null);
    if (isMe(member.userId)) router.replace("/onboarding");
  }

  return (
    <section className={styles.card} aria-labelledby="members-h">
      <div className={styles.cardHead}>
        <h2 id="members-h">Members</h2>
        <span className={styles.muted}>{members.data?.length ?? 0} people</span>
      </div>

      {isAdmin && (
        <form className={styles.invite} onSubmit={(e) => onInvite(e).catch(() => {})}>
          <TextField
            label="Add a member by email"
            type="email"
            placeholder="colleague@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors(invite.error).email}
            hint="They need an account first. Invite emails come later."
          />
          <Select label="Role" value={inviteRole} options={ROLES} onChange={setInviteRole} />
          <Button type="submit" variant="primary" disabled={invite.isPending || !email.trim()}>
            {invite.isPending ? "Adding…" : "Add member"}
          </Button>
        </form>
      )}
      <FormError error={invite.error && !fieldErrors(invite.error).email ? invite.error : null} />
      <FormError error={updateRole.error} />

      <ul className={styles.members}>
        {members.data?.map((m) => {
          const isOwner = m.role === "owner";
          return (
            <li key={m.userId} className={styles.member}>
              <span className={styles.avatar} aria-hidden="true">
                {initials(m.name)}
              </span>
              <span className={styles.who}>
                <b>
                  {m.name}
                  {isMe(m.userId) && <span className={styles.you}>you</span>}
                </b>
                <span>{m.email}</span>
              </span>
              {isAdmin && !isOwner ? (
                <Select
                  className={styles.roleSelect}
                  size="sm"
                  ariaLabel={`Role of ${m.name}`}
                  value={m.role as AssignableRole}
                  options={ROLES}
                  disabled={updateRole.isPending}
                  onChange={(role) => updateRole.mutate({ userId: m.userId, role })}
                />
              ) : (
                <span className={`${styles.roleBadge} ${isOwner ? styles.owner : ""}`}>{ROLE_LABELS[m.role]}</span>
              )}
              <span className={styles.memberAction}>
                {!isOwner && (isAdmin || isMe(m.userId)) && (
                  <Button size="sm" variant="ghost" onClick={() => setRemoving(m)}>
                    {isMe(m.userId) ? "Leave" : "Remove"}
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>

      <Modal
        open={!!removing}
        title={removing && isMe(removing.userId) ? "Leave this workspace?" : "Remove member?"}
        onClose={() => setRemoving(null)}
        footer={
          <>
            <Button onClick={() => setRemoving(null)}>Cancel</Button>
            <Button variant="danger" disabled={remove.isPending} onClick={() => removing && onRemove(removing).catch(() => {})}>
              {remove.isPending ? "Removing…" : removing && isMe(removing.userId) ? "Leave workspace" : "Remove"}
            </Button>
          </>
        }
      >
        <FormError error={remove.error} />
        {removing && (
          <p>
            {isMe(removing.userId)
              ? "You will lose access to all publications in this workspace. An admin can add you again later."
              : `${removing.name} (${removing.email}) will lose access to this workspace. Their publications stay.`}
          </p>
        )}
      </Modal>
    </section>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
