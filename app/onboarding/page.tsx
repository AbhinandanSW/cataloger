"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthCard } from "@/components/AuthCard/AuthCard";
import { Button } from "@/components/Button/Button";
import { FormError, fieldErrors } from "@/components/FormError/FormError";
import { TextField } from "@/components/TextField/TextField";
import { useMe } from "@/hooks/useMe";
import { useCreateWorkspace } from "@/hooks/useWorkspace";
import { slugify } from "@/utils/slug";
import styles from "./page.module.css";

export default function OnboardingPage() {
  const router = useRouter();
  const me = useMe();
  const create = useCreateWorkspace();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const effectiveSlug = slugEdited ? slug : slugify(name, 60);
  const errors = fieldErrors(create.error);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const res = await create.mutateAsync({ name, slug: effectiveSlug || undefined });
    setRedirecting(true);
    router.replace(`/w/${res.workspace.slug}`);
  }

  const existing = me.data?.workspaces ?? [];

  return (
    <>
      <title>Create a workspace · Flipbook Studio</title>
      <AuthCard
        title={me.data ? `Welcome, ${me.data.user.name.split(" ")[0]}` : "Create a workspace"}
        subtitle="A workspace holds the publications, folders and product feeds of one brand or market."
        footer={
          existing.length > 0 ? (
            <span className={styles.existing}>
              Or open{" "}
              {existing.map((w, i) => (
                <span key={w.id}>
                  {i > 0 && ", "}
                  <Link href={`/w/${w.slug}`}>{w.name}</Link>
                </span>
              ))}
            </span>
          ) : undefined
        }
      >
        <form className={styles.form} onSubmit={(e) => onSubmit(e).catch(() => {})} noValidate>
          <FormError error={create.error} />
          <TextField
            label="Workspace name"
            placeholder="Northwind Home"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={errors.name}
          />
          <TextField
            label="Address"
            value={effectiveSlug}
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(e.target.value.toLowerCase());
            }}
            error={errors.slug}
            hint={
              <>
                Readers will see <code>/v/{effectiveSlug || "your-workspace"}/…</code>
              </>
            }
          />
          <Button type="submit" variant="primary" disabled={create.isPending || redirecting || !name.trim()}>
            {create.isPending || redirecting ? "Creating…" : "Create workspace"}
          </Button>
        </form>
      </AuthCard>
    </>
  );
}
