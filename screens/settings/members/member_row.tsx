"use client";

import { ROLE_LABELS } from "@/common/roles";
import type { MemberResponse } from "@/types/api";
import { Button, Chip, Select } from "@/ui";
import { ROLE_OPTIONS, type AssignableRole } from "./roles";

type MemberRowProps = {
  member: MemberResponse;
  isMe: boolean;
  isAdmin: boolean;
  busy: boolean;
  onRoleChange: (role: AssignableRole) => void;
  onRemove: () => void;
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
}

/** One member: who they are, their role (admins can change it) and remove or leave. */
export function MemberRow({ member, isMe, isAdmin, busy, onRoleChange, onRemove }: MemberRowProps) {
  const is_owner = member.role === "owner";

  return (
    <li className="grid grid-cols-[36px_1fr] items-center gap-3 border-b border-line px-1 py-3 last:border-b-0 sm:grid-cols-[40px_1fr_150px_90px] [&>:nth-child(n+3)]:col-start-2 sm:[&>:nth-child(n+3)]:col-start-auto">
      <span aria-hidden="true" className="grid size-[38px] place-items-center rounded-full bg-accent-soft text-sm font-bold text-accent">
        {initials(member.name)}
      </span>
      <span className="flex min-w-0 flex-col">
        <b className="font-semibold">
          {member.name}
          {isMe && (
            <Chip tone="accent" className="ml-2">
              you
            </Chip>
          )}
        </b>
        <span className="truncate text-sm text-muted">{member.email}</span>
      </span>

      {isAdmin && !is_owner ? (
        <Select className="w-[150px]" size="sm" ariaLabel={`Role of ${member.name}`} value={member.role as AssignableRole} options={ROLE_OPTIONS} disabled={busy} onChange={onRoleChange} />
      ) : (
        <Chip tone={is_owner ? "accent" : "neutral"} className="justify-self-start">
          {ROLE_LABELS[member.role]}
        </Chip>
      )}

      <span className="sm:text-right">
        {!is_owner && (isAdmin || isMe) && (
          <Button size="sm" variant="ghost" onClick={onRemove}>
            {isMe ? "Leave" : "Remove"}
          </Button>
        )}
      </span>
    </li>
  );
}
