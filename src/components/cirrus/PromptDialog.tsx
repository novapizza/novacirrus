import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useModalEsc } from "@/hooks/use-modal-esc";
import { useFocusTrap } from "@/hooks/use-focus-trap";

type Props = {
  open: boolean;
  title: string;
  label?: string;
  /** Initial text; for rename, the file's current name. */
  initialValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  /** When set, the substring of `initialValue` to pre-select (e.g. the base
   *  name before a file extension so typing replaces just the stem). */
  selectTo?: number;
  onConfirm: (value: string) => void;
  onCancel: () => void;
};

/** A single-line text-input dialog. Used for New Folder and Rename. Submitting
 *  an empty (or unchanged-after-trim) value is blocked. Shares the ConfirmDialog
 *  chrome so the two read as one family. */
export function PromptDialog({
  open,
  title,
  label,
  initialValue = "",
  placeholder,
  confirmLabel = "OK",
  selectTo,
  onConfirm,
  onCancel,
}: Props) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  useModalEsc(open, onCancel);
  const trapRef = useFocusTrap<HTMLDivElement>(open);

  // Reset to the supplied initial value each time the dialog opens, then focus
  // and select (the stem, if `selectTo` is given, else all).
  useEffect(() => {
    if (!open) return;
    setValue(initialValue);
    const id = requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      if (typeof selectTo === "number" && selectTo > 0) el.setSelectionRange(0, selectTo);
      else el.select();
    });
    return () => cancelAnimationFrame(id);
  }, [open, initialValue, selectTo]);

  const submit = () => {
    const v = value.trim();
    if (!v) return;
    onConfirm(v);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[90] flex items-center justify-center"
          onClick={onCancel}
        >
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" />

          <motion.div
            ref={trapRef}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            initial={{ y: -8, scale: 0.97, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: -8, scale: 0.97, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            className="popover-shadow vibrancy relative w-[400px] overflow-hidden rounded-xl border border-border/60 bg-popover/95 outline-none"
          >
            <div className="p-5">
              <h3 className="font-display text-[14px] font-semibold tracking-tight">{title}</h3>
              {label && <p className="mt-1 text-[12px] text-muted-foreground">{label}</p>}
              <input
                ref={inputRef}
                value={value}
                placeholder={placeholder}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    submit();
                  }
                }}
                className="mt-3 h-9 w-full rounded-md border border-border/60 bg-background/50 px-3 text-[13px] text-foreground outline-none focus:border-primary/60 focus:ring-1 focus:ring-primary/30"
              />
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border/60 bg-background/30 px-5 py-3">
              <button
                onClick={onCancel}
                className="h-8 rounded-md border border-border/60 bg-card/60 px-3 text-[12px] font-medium text-foreground/80 hover:bg-foreground/5"
              >
                Cancel
              </button>
              <button
                onClick={submit}
                disabled={!value.trim()}
                className="h-8 rounded-md bg-primary px-3 text-[12px] font-semibold text-primary-foreground shadow-sm transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
              >
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
