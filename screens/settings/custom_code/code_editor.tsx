"use client";

import { useRef, type KeyboardEvent, type Ref } from "react";

type CodeEditorProps = {
  value: string;
  onChange: (value: string) => void;
  /** Ctrl/⌘ + S. */
  onSave: () => void;
  readOnly: boolean;
  maxLength: number;
  ref?: Ref<HTMLTextAreaElement>;
};

/** A dark code area with line numbers. Tab indents by two spaces instead of leaving the field. */
export function CodeEditor({ value, onChange, onSave, readOnly, maxLength, ref }: CodeEditorProps) {
  const gutter = useRef<HTMLDivElement>(null);
  const lines = value.split("\n").length;

  function handle_key_down(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Tab" && !event.shiftKey) {
      event.preventDefault();
      const area = event.currentTarget;
      const { selectionStart: start, selectionEnd: end } = area;
      onChange(value.slice(0, start) + "  " + value.slice(end));
      requestAnimationFrame(() => area.setSelectionRange(start + 2, start + 2));
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      onSave();
    }
  }

  return (
    <div className="flex h-[420px] overflow-hidden rounded-lg border border-[#2a2a2a] bg-[#0f0f0f] focus-within:border-accent focus-within:shadow-focus">
      <div ref={gutter} aria-hidden="true" className="w-11 flex-none select-none overflow-hidden border-r border-[#1e1e1e] bg-[#0b0b0b] py-3.5 pr-2 text-right font-mono text-[13px] leading-[1.65] text-[#6a6a6a]">
        {Array.from({ length: lines }, (_, index) => (
          <span key={index} className="block">
            {index + 1}
          </span>
        ))}
      </div>
      <textarea
        ref={ref}
        value={value}
        readOnly={readOnly}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        aria-label="Custom code"
        placeholder={"window.viewerReady = (api, platform) => {\n  // your code\n};"}
        maxLength={maxLength}
        onKeyDown={handle_key_down}
        onScroll={(event) => {
          if (gutter.current) gutter.current.scrollTop = event.currentTarget.scrollTop;
        }}
        onChange={(event) => onChange(event.target.value)}
        className="flex-1 resize-none overflow-auto whitespace-pre border-0 bg-transparent px-4 py-3.5 font-mono text-[13px] leading-[1.65] text-[#f3f3f3] caret-[#f26b1d] [tab-size:2] placeholder:text-[#6a6a6a] focus:outline-none"
      />
    </div>
  );
}
