"use client";

import { useRouter } from "next/navigation";
import { FormError } from "@/components/form_error";
import { Modal } from "@/components/modal";
import { useRemoveMember } from "@/hooks/queries/use_workspace";
import type { MemberResponse } from "@/types/api";
import { Button } from "@/ui";

type RemoveMemberDialogProps = { ws: string; member: MemberResponse | null; isMe: boolean; onClose: () => void };

/** Removes a member, or lets you leave the workspace yourself. */
export function RemoveMemberDialog({ ws, member, isMe, onClose }: RemoveMemberDialogProps) {
  const router = useRouter();
  const remove = useRemoveMember(ws);

  async function confirm() {
    if (!member) return;
    await remove.mutateAsync(member.userId);
    onClose();
    if (isMe) router.replace("/onboarding");
  }

  return (
    <Modal
      open={Boolean(member)}
      title={isMe ? "Leave this workspace?" : "Remove member?"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" disabled={remove.isPending} onClick={() => confirm().catch(() => {})}>
            {remove.isPending ? "Removing…" : isMe ? "Leave workspace" : "Remove"}
          </Button>
        </>
      }
    >
      <FormError error={remove.error} />
      {member && (
        <p>
          {isMe
            ? "You will lose access to all publications in this workspace. An admin can add you again later."
            : `${member.name} (${member.email}) will lose access to this workspace. Their publications stay.`}
        </p>
      )}
    </Modal>
  );
}
