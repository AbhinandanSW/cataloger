"use client";

import Link from "next/link";
import { useLogout } from "@/hooks/queries/use_auth";
import { useMe } from "@/hooks/queries/use_me";
import { Button } from "@/ui";
import { PasswordCard } from "./password_card";
import { ProfileCard } from "./profile_card";
import { TwoStepCard } from "./two_step_card";
import { WorkspacesCard } from "./workspaces_card";

/** The signed-in user's own settings, outside any workspace. */
export function AccountScreen() {
  const me = useMe();
  const logout = useLogout();
  const first_workspace = me.data?.workspaces[0];

  return (
    <main className="min-h-screen bg-surface-2 px-6 pb-16 pt-10">
      <div className="mx-auto flex max-w-[640px] flex-col gap-4">
        <header className="flex flex-col gap-2">
          <Link href={first_workspace ? `/w/${first_workspace.slug}` : "/onboarding"} className="text-sm font-semibold no-underline">
            ← Back to studio
          </Link>
          <h1 className="text-2xl">Your account</h1>
        </header>

        {me.data ? (
          <>
            {/* Keyed by name so the form starts fresh after a save. */}
            <ProfileCard key={me.data.user.name} me={me.data} />
            <PasswordCard />
            <TwoStepCard />
            <WorkspacesCard workspaces={me.data.workspaces} />
            <div>
              <Button onClick={() => logout.mutate()} disabled={logout.isPending}>
                Sign out
              </Button>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted">{me.error ? "Could not load your account." : "Loading…"}</p>
        )}
      </div>
    </main>
  );
}
