"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/Button/Button";
import { FormError } from "@/components/FormError/FormError";
import { Select } from "@/components/Select/Select";
import { useUpdateWorkspace } from "@/hooks/useWorkspace";
import { SCRIPT_EVENTS, SCRIPT_EXAMPLES, SCRIPT_METHODS } from "@/utils/viewerScript";
import styles from "./CustomCodeEditor.module.css";

const MAX = 50_000;

/** Settings > Custom code: the workspace script run by the public viewer, with its API reference. */
export function CustomCodeEditor({ ws, code: savedCode, canEdit }: { ws: string; code: string; canEdit: boolean }) {
  const update = useUpdateWorkspace(ws);
  const [code, setCode] = useState(savedCode);
  const [example, setExample] = useState("");
  const [saved, setSaved] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const lines = code.split("\n").length;
  const dirty = code !== savedCode;

  async function save(next = code) {
    await update.mutateAsync({ settings: { codeInjection: next } });
    setSaved(true);
  }

  // Tab inserts two spaces instead of leaving the editor.
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Tab" && !e.shiftKey) {
      e.preventDefault();
      const el = e.currentTarget;
      const { selectionStart: a, selectionEnd: b } = el;
      const next = code.slice(0, a) + "  " + code.slice(b);
      setCode(next);
      setSaved(false);
      requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (canEdit && dirty) save().catch(() => {});
    }
  }

  return (
    <div className={styles.wrap}>
      <section className={styles.card} aria-labelledby="code-h">
        <div className={styles.head}>
          <div>
            <h2 id="code-h">Custom code</h2>
            <p className={styles.muted}>
              JavaScript that runs in the public viewer of every publication in this workspace. Use it for analytics,
              add-to-cart or your own product pages.
            </p>
          </div>
          {canEdit && (
            <Select
              className={styles.exampleSelect}
              size="sm"
              ariaLabel="Insert an example"
              value={example}
              options={[{ value: "", label: "Insert example…" }, ...SCRIPT_EXAMPLES.map((x) => ({ value: x.key, label: x.label }))]}
              onChange={(key) => {
                const ex = SCRIPT_EXAMPLES.find((x) => x.key === key);
                if (!ex) return;
                setExample("");
                setCode((c) => (c.trim() ? `${c.trimEnd()}\n\n${ex.code}` : ex.code));
                setSaved(false);
                areaRef.current?.focus();
              }}
            />
          )}
        </div>

        <div className={styles.sandboxNote}>
          <b>Runs in a sandbox.</b> The script can call outside services but cannot read the page, cookies or
          Studio data. It talks to the flipbook through <code>api</code>. It does not run in draft previews.
        </div>

        <FormError error={update.error} />

        <div className={styles.editor}>
          <div className={styles.gutter} ref={gutterRef} aria-hidden="true">
            {Array.from({ length: lines }, (_, i) => (
              <span key={i}>{i + 1}</span>
            ))}
          </div>
          <textarea
            ref={areaRef}
            className={styles.code}
            value={code}
            readOnly={!canEdit}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            aria-label="Custom code"
            placeholder={"window.viewerReady = (api, platform) => {\n  // your code\n};"}
            maxLength={MAX}
            onKeyDown={onKeyDown}
            onScroll={(e) => {
              if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
            }}
            onChange={(e) => {
              setCode(e.target.value);
              setSaved(false);
            }}
          />
        </div>

        <div className={styles.actions}>
          {canEdit ? (
            <>
              <Button variant="primary" disabled={update.isPending || !dirty} onClick={() => save().catch(() => {})}>
                {update.isPending ? "Saving…" : "Save code"}
              </Button>
              <Button disabled={!dirty || update.isPending} onClick={() => (setCode(savedCode), setSaved(false))}>
                Discard changes
              </Button>
              {savedCode && (
                <Button variant="danger" disabled={update.isPending} onClick={() => (setCode(""), save("")).catch(() => {})}>
                  Remove code
                </Button>
              )}
            </>
          ) : (
            <span className={styles.muted}>Only admins can change custom code.</span>
          )}
          <span className={styles.meta}>
            {saved ? <span className={styles.ok}>Saved · live on the next page load</span> : dirty ? "Unsaved changes" : null}
            <span>
              {code.length.toLocaleString()} / {MAX.toLocaleString()} · Ctrl+S to save
            </span>
          </span>
        </div>
      </section>

      <aside className={styles.ref} aria-label="Script API reference">
        <h3>Script API</h3>
        <p className={styles.muted}>
          Define <code>window.viewerReady = (api, platform) =&gt; {"{ … }"}</code>. It runs once when a flipbook opens.
        </p>
        <h4>Methods</h4>
        <dl>
          {SCRIPT_METHODS.map((m) => (
            <div key={m.sig}>
              <dt>
                <code>{m.sig}</code>
              </dt>
              <dd>{m.help}</dd>
            </div>
          ))}
        </dl>
        <h4>Events</h4>
        <dl>
          {SCRIPT_EVENTS.map((ev) => (
            <div key={ev.name}>
              <dt>
                <code>{ev.name}</code> <small>{ev.data}</small>
              </dt>
              <dd>{ev.help}</dd>
            </div>
          ))}
        </dl>
      </aside>
    </div>
  );
}
