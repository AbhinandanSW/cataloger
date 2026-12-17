"use client";

import { useRef, useState } from "react";
import { FormError } from "@/components/form_error";
import { PlanNotice } from "@/components/plan_notice";
import { SectionCard } from "@/components/section_card";
import { SCRIPT_EXAMPLES } from "@/common/viewer_script";
import { useUpdateWorkspace } from "@/hooks/queries/use_workspace";
import { Button, Select } from "@/ui";
import { CodeEditor } from "./code_editor";
import { ScriptReference } from "./script_reference";

const MAX_LENGTH = 50_000;

const EXAMPLE_OPTIONS = [{ value: "", label: "Insert example…" }, ...SCRIPT_EXAMPLES.map((example) => ({ value: example.key, label: example.label }))];

type CustomCodeTabProps = { ws: string; savedCode: string; canEdit: boolean };

/** The workspace script that the public reader runs, with its API reference beside it. */
export function CustomCodeTab({ ws, savedCode, canEdit }: CustomCodeTabProps) {
  const update = useUpdateWorkspace(ws);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [code, set_code] = useState(savedCode);
  const [saved, set_saved] = useState(false);
  const dirty = code !== savedCode;

  const edit = (next: string) => {
    set_code(next);
    set_saved(false);
  };

  async function save(next = code) {
    await update.mutateAsync({ settings: { codeInjection: next } });
    set_saved(true);
  }

  function insert_example(key: string) {
    const example = SCRIPT_EXAMPLES.find((item) => item.key === key);
    if (!example) return;
    edit(code.trim() ? `${code.trimEnd()}\n\n${example.code}` : example.code);
    editor.current?.focus();
  }

  return (
    <>
      <PlanNotice ws={ws} feature="customCode">
        Saved code is kept but does not run in the reader until the feature is included again.
      </PlanNotice>

      <div className="grid items-start gap-[18px] min-[1101px]:grid-cols-[minmax(0,1fr)_300px]">
        <SectionCard
          title="Custom code"
          description="JavaScript that runs in the public viewer of every publication in this workspace. Use it for analytics, add-to-cart or your own product pages."
          actions={canEdit && <Select className="w-[230px] flex-none" size="sm" ariaLabel="Insert an example" value="" options={EXAMPLE_OPTIONS} onChange={insert_example} />}
          className="min-w-0"
        >
          <div className="rounded-md bg-accent-soft px-3 py-2.5 text-sm">
            <b className="text-accent">Runs in a sandbox.</b> The script can call outside services but cannot read the page, cookies or Studio data. It talks to the flipbook through{" "}
            <code>api</code>. It does not run in draft previews.
          </div>

          <FormError error={update.error} />
          <CodeEditor ref={editor} value={code} onChange={edit} onSave={() => canEdit && dirty && save().catch(() => {})} readOnly={!canEdit} maxLength={MAX_LENGTH} />

          <div className="flex flex-wrap items-center gap-2">
            {canEdit ? (
              <>
                <Button variant="primary" disabled={update.isPending || !dirty} onClick={() => save().catch(() => {})}>
                  {update.isPending ? "Saving…" : "Save code"}
                </Button>
                <Button disabled={!dirty || update.isPending} onClick={() => edit(savedCode)}>
                  Discard changes
                </Button>
                {savedCode && (
                  <Button
                    variant="danger"
                    disabled={update.isPending}
                    onClick={() => {
                      edit("");
                      save("").catch(() => {});
                    }}
                  >
                    Remove code
                  </Button>
                )}
              </>
            ) : (
              <span className="text-sm text-muted">Only admins can change custom code.</span>
            )}
            <span className="ml-auto flex items-center gap-3 text-xs text-muted">
              {saved ? <span className="font-semibold text-ok">Saved · live on the next page load</span> : dirty && "Unsaved changes"}
              <span>
                {code.length.toLocaleString()} / {MAX_LENGTH.toLocaleString()} · Ctrl+S to save
              </span>
            </span>
          </div>
        </SectionCard>

        <ScriptReference />
      </div>
    </>
  );
}
