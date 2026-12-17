import Link from "next/link";
import { ApiReference } from "@/components/api_reference";
import { Logo } from "@/components/logo";
import { Prose } from "@/ui";

/** The public reference of the external API, for developers on clients' platforms. */
export function ApiDocsScreen() {
  return (
    <div className="min-h-full bg-surface-2">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[960px] items-center justify-between gap-4 px-5 py-3.5">
          <Link href="/" className="no-underline">
            <Logo size={26} />
          </Link>
          <a href="/api/v1/openapi.json" className="text-sm font-semibold">
            openapi.json
          </a>
        </div>
      </header>

      <main className="mx-auto flex max-w-[960px] flex-col gap-8 px-5 pb-16 pt-8">
        <Prose>
          <h1 className="text-[28px]">API reference</h1>
          <p>
            Read and manage publications, products, analytics and orders from your own platform. Every request needs an API key, created by a workspace admin under <b>Settings → API</b>, sent
            as <code>Authorization: Bearer fbk_…</code>. A <b>read</b> key calls read endpoints; a <b>write</b> key calls both.
          </p>
          <p>
            Paths below are relative to <code>/api/v1</code>. Requests and responses are JSON, times are ISO 8601 in UTC, and errors always look like{" "}
            <code>{`{"error":{"code":"…","message":"…"}}`}</code>. The same reference is available as an OpenAPI 3.1 file for tools and client generators.
          </p>
        </Prose>
        <ApiReference />
      </main>
    </div>
  );
}
