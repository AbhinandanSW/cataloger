"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthCard } from "@/components/auth_card";
import { FormError, field_errors } from "@/components/form_error";
import { slugify } from "@/common/slug";
import { useMe } from "@/hooks/queries/use_me";
import { useCreateWorkspace } from "@/hooks/queries/use_workspace";
import { Button, TextField } from "@/ui";
import { AuthForm } from "../auth/auth_form";

/** Create a first (or another) workspace. */
export function OnboardingScreen() {
  const router = useRouter();
  const me = useMe();
  const create = useCreateWorkspace();
  const [name, set_name] = useState("");
  const [slug, set_slug] = useState("");
  const [slug_edited, set_slug_edited] = useState(false);
  const [redirecting, set_redirecting] = useState(false);
  // The address follows the name until it is edited by hand.
  const address = slug_edited ? slug : slugify(name, 60);
  const errors = field_errors(create.error);
  const existing = me.data?.workspaces ?? [];
  const busy = create.isPending || redirecting;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await create.mutateAsync({ name, slug: address || undefined });
    set_redirecting(true);
    router.replace(`/w/${result.workspace.slug}`);
  };

  return (
    <AuthCard
      title={me.data ? `Welcome, ${me.data.user.name.split(" ")[0]}` : "Create a workspace"}
      subtitle="A workspace holds the publications, folders and product feeds of one brand or market."
      footer={
        existing.length > 0 && (
          <span className="text-center">
            Or open{" "}
            {existing.map((workspace, index) => (
              <span key={workspace.id}>
                {index > 0 && ", "}
                <Link href={`/w/${workspace.slug}`}>{workspace.name}</Link>
              </span>
            ))}
          </span>
        )
      }
    >
      <AuthForm onSubmit={(event) => submit(event).catch(() => {})}>
        <FormError error={create.error} />
        <TextField label="Workspace name" placeholder="Northwind Home" required value={name} onChange={(event) => set_name(event.target.value)} error={errors.name} />
        <TextField
          label="Address"
          value={address}
          onChange={(event) => {
            set_slug_edited(true);
            set_slug(event.target.value.toLowerCase());
          }}
          error={errors.slug}
          hint={
            <>
              Readers will see <code>/v/{address || "your-workspace"}/…</code>
            </>
          }
        />
        <Button type="submit" size="lg" variant="primary" disabled={busy || !name.trim()} className="mt-1.5">
          {busy ? "Creating…" : "Create workspace"}
        </Button>
      </AuthForm>
    </AuthCard>
  );
}
