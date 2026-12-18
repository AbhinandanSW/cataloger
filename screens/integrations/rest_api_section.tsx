"use client";

import Link from "next/link";
import { useState } from "react";
import { DocSection } from "@/components/doc_section";
import { PlanNotice } from "@/components/plan_notice";
import { CopyCode, Segmented } from "@/ui";
import { list_example, publish_example, type ExampleLanguage } from "./examples";

const ERRORS = [
  ["401", "invalid_api_key", "The key is wrong or was revoked."],
  ["403", "api_key_not_allowed", "That endpoint is not open to API keys (e.g. members, settings)."],
  ["403", "forbidden", "A read key tried to change something."],
  ["403", "plan_limit", "The plan does not include this, or a limit is reached (details say which)."],
  ["404", "not_found", "It does not exist in this workspace."],
  ["409", "not_ready / conflict", "Wait until the PDF has converted, or reload and retry."],
  ["400", "bad_request", "The body is invalid; details list the fields."],
];

/** How to call the API: keys, base URL, examples and the error format. */
export function RestApiSection({ ws, base }: { ws: string; base: string }) {
  const [language, set_language] = useState<ExampleLanguage>("curl");

  const facts = [
    ["Base URL", <code key="base">{base}</code>],
    [
      "Workspace",
      <span key="ws">
        <code>{ws}</code> (use it as <code>{"{ws}"}</code>)
      </span>,
    ],
    ["Authentication", <code key="auth">Authorization: Bearer fbk_…</code>],
    ["Format", "JSON in, JSON out. Times are ISO 8601 in UTC."],
  ];

  return (
    <DocSection id="api" title="REST API">
      <PlanNotice ws={ws} feature="apiAccess">
        The API answers 403 for this workspace until API access is included.
      </PlanNotice>
      <p>
        Call the API from your servers with an API key. Create keys in <Link href={`/w/${ws}/settings?tab=api`}>Settings → API</Link> (admins). A <b>read</b> key lists and reads; a{" "}
        <b>write</b> key can also publish and start feed syncs. Keys only see this workspace. Keep keys on your server: never put them in a web page or an app.
      </p>

      <dl className="m-0 grid gap-x-4 gap-y-2 sm:grid-cols-[140px_1fr]">
        {facts.map(([label, value]) => (
          <div key={label as string} className="contents">
            <dt className="font-semibold text-muted">{label}</dt>
            <dd className="m-0 min-w-0">{value}</dd>
          </div>
        ))}
      </dl>

      <div>
        <Segmented
          label="Example language"
          value={language}
          onChange={set_language}
          options={[
            { value: "curl", label: "curl" },
            { value: "js", label: "JavaScript" },
          ]}
        />
      </div>
      <CopyCode title="List live publications" code={list_example(language, base, ws)} />
      <CopyCode title="Put a publication live (write key)" code={publish_example(language, base)} />

      <h3>Errors</h3>
      <p>
        Errors always look like <code>{`{"error":{"code":"…","message":"…"}}`}</code>. Show <code>message</code> to people; branch on <code>code</code>.
      </p>
      <table className="w-full border-collapse text-sm [&_td]:border-b [&_td]:border-line [&_td]:px-2.5 [&_td]:py-2 [&_td]:align-top">
        <tbody>
          {ERRORS.map(([status, code, meaning]) => (
            <tr key={code}>
              <td>
                <code>{status}</code>
              </td>
              <td>
                <code>{code}</code>
              </td>
              <td>{meaning}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </DocSection>
  );
}
