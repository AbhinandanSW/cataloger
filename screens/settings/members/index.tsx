"use client";

import { useState } from "react";
import { FormError } from "@/components/form_error";
import { SectionCard } from "@/components/section_card";
import { useMe } from "@/hooks/queries/use_me";
import { useMembers, useUpdateMemberRole } from "@/hooks/queries/use_workspace";
import type { MemberResponse } from "@/types/api";
import { InviteForm } from "./invite_form";
import { MemberRow } from "./member_row";
import { RemoveMemberDialog } from "./remove_member_dialog";
import { RolesCard } from "./roles_card";

/** Who is in the workspace and what they may do. Admins add, re-role and remove people. */
export function MembersTab({ ws, isAdmin }: { ws: string; isAdmin: boolean }) {
  const me = useMe();
  const members = useMembers(ws);
  const update_role = useUpdateMemberRole(ws);
  const [removing, set_removing] = useState<MemberResponse | null>(null);
  const is_me = (user_id: string) => user_id === me.data?.user.id;
  const count = members.data?.length ?? 0;

  return (
    <>
      <SectionCard title="Members" actions={<span className="text-muted">{count === 1 ? "1 person" : `${count} people`}</span>}>
        {isAdmin && <InviteForm ws={ws} />}
        <FormError error={update_role.error} />

        <ul className="m-0 flex list-none flex-col p-0">
          {members.data?.map((member) => (
            <MemberRow
              key={member.userId}
              member={member}
              isMe={is_me(member.userId)}
              isAdmin={isAdmin}
              busy={update_role.isPending}
              onRoleChange={(role) => update_role.mutate({ userId: member.userId, role })}
              onRemove={() => set_removing(member)}
            />
          ))}
        </ul>

        <RemoveMemberDialog ws={ws} member={removing} isMe={Boolean(removing && is_me(removing.userId))} onClose={() => set_removing(null)} />
      </SectionCard>
      <RolesCard />
    </>
  );
}
