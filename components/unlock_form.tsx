"use client";

import { useMutation } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api_fetch } from "@/common/api_client";
import { Button, Input } from "@/ui";

type UnlockFormProps = {
  ws: string;
  slug: string;
  name?: string;
  workspace?: string;
  /** Called once the server has set the unlock cookie. */
  onUnlocked: () => void;
};

/** Password prompt in front of a protected publication. */
export function UnlockForm({ ws, slug, name, workspace, onUnlocked }: UnlockFormProps) {
  const [password, set_password] = useState("");
  const unlock = useMutation({
    mutationFn: () => api_fetch<void>(`/v/${ws}/${slug}/unlock`, { method: "POST", body: { password } }),
    onSuccess: onUnlocked,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (password) unlock.mutate();
  };

  return (
    <div className="grid min-h-screen place-items-center bg-[linear-gradient(160deg,#f6f6f6,#e9e9e9)] p-6">
      <title>{name ? `${name} · Password required` : "Password required"}</title>

      <form onSubmit={submit} className="flex w-[min(400px,100%)] flex-col gap-2.5 rounded-lg bg-surface px-7 py-8 shadow-lg">
        <span aria-hidden="true" className="grid size-12 place-items-center rounded-[14px] bg-accent-soft text-accent">
          <Lock className="size-6" />
        </span>
        {workspace && <span className="text-xs font-bold uppercase tracking-[0.04em] text-accent">{workspace}</span>}
        <h1 className="text-2xl">{name ?? "Protected publication"}</h1>
        <p className="text-muted">Enter the password you were given to open it.</p>

        <label className="mt-2 flex flex-col gap-1.5 text-sm font-semibold">
          Password
          <Input
            type="password"
            autoFocus
            autoComplete="current-password"
            value={password}
            aria-invalid={unlock.isError}
            onChange={(event) => {
              set_password(event.target.value);
              unlock.reset();
            }}
          />
        </label>
        {unlock.error && <p className="font-semibold text-bad">{unlock.error.message}</p>}

        <Button type="submit" variant="primary" disabled={!password || unlock.isPending} className="mt-1.5 h-11 text-[15px]">
          {unlock.isPending ? "Checking…" : "Open"}
        </Button>
      </form>
    </div>
  );
}
