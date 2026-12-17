"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { IconButton } from "@/ui";

type ModalProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Buttons at the bottom, right-aligned. */
  footer?: ReactNode;
  width?: number;
};

/** Dialog over the page, built on <dialog>: focus stays inside, Esc and a backdrop click close it. */
export function Modal({ open, title, onClose, children, footer, width = 480 }: ModalProps) {
  const dialog_ref = useRef<HTMLDialogElement>(null);
  const title_id = useId();

  useEffect(() => {
    const dialog = dialog_ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialog_ref}
      aria-labelledby={title_id}
      style={{ width }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog_ref.current) onClose();
      }}
      className="m-auto max-w-[calc(100vw-32px)] rounded-[14px] border border-line bg-surface p-0 text-ink shadow-lg backdrop:bg-[rgba(15,36,26,0.4)] backdrop:backdrop-blur-[2px]"
    >
      {open && (
        <div className="flex flex-col">
          <header className="flex items-center justify-between px-[22px] pt-[18px]">
            <h2 id={title_id} className="text-xl">
              {title}
            </h2>
            <IconButton label="Close" onClick={onClose}>
              <X className="size-4" />
            </IconButton>
          </header>

          <div className="flex flex-col gap-4 px-[22px] py-[18px]">{children}</div>

          {footer && (
            <footer className="flex justify-end gap-2 rounded-b-[14px] border-t border-line bg-surface-2 px-[22px] py-3.5">{footer}</footer>
          )}
        </div>
      )}
    </dialog>
  );
}
