import type { ReactNode } from "react";
import { BRAND } from "@/common/brand";
import { Logo } from "@/components/logo";
import { IsoCatalog } from "./iso_catalog";

type AuthCardProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** Under the form, e.g. "No account? Sign up". */
  footer?: ReactNode;
};

/**
 * Layout of sign-in, sign-up, password reset and onboarding: logo and an isometric drawing on
 * the left, the form in a large white panel on the right. On phones only the panel shows.
 * Submit buttons inside stretch to full width.
 */
export function AuthCard({ title, subtitle, children, footer }: AuthCardProps) {
  return (
    <div className="grid min-h-full grid-cols-1 bg-paper min-[901px]:grid-cols-[minmax(360px,1fr)_minmax(440px,1fr)] min-[901px]:gap-3 min-[901px]:p-3">
      <aside className="hidden min-w-0 flex-col gap-6 px-9 pb-10 pt-7 min-[901px]:flex">
        <Logo size={34} className="self-start" />
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-7 pb-10">
          <IsoCatalog className="h-auto w-[min(460px,92%)]" />
          <div className="flex max-w-[440px] flex-col gap-2 text-center">
            <p className="text-[30px] font-semibold leading-[1.15] tracking-[-0.02em] text-accent">{BRAND.tagline}</p>
            <p className="text-[15px] text-muted">Turn PDF catalogs into shoppable flipbooks your customers love to browse.</p>
          </div>
        </div>
      </aside>

      <main className="flex min-h-full bg-surface shadow-sm min-[901px]:min-h-0 min-[901px]:rounded-[24px]">
        <div className="mx-auto flex w-full max-w-[420px] flex-col gap-[22px] px-5 pb-10 pt-7 min-[901px]:my-auto min-[901px]:px-7 min-[901px]:py-12">
          <Logo size={30} className="mb-3 min-[901px]:hidden" />
          <section className="flex flex-col gap-[22px] [&_button[type=submit]]:h-[46px] [&_button[type=submit]]:w-full [&_button[type=submit]]:text-base">
            <header className="flex flex-col gap-2">
              <h1 className="text-[28px] font-medium tracking-[-0.02em] text-accent min-[901px]:text-[34px]">{title}</h1>
              {subtitle && <p className="text-[14.5px] text-muted">{subtitle}</p>}
            </header>
            {children}
          </section>
          {footer && (
            <div className="border-t border-line pt-[18px] text-center text-muted [&_a]:font-semibold [&_a]:no-underline [&_a:hover]:underline">
              {footer}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
