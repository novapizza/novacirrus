import { useEffect, useRef, useState } from "react";
import { Dialog } from "@/components/nova/Dialog";
import { ACCENT_BUTTON, BUTTON, TEXT_FIELD } from "@/components/nova/button-classes";
import { useDialogFocus } from "./ConfirmDialog";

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

/** A one-line text dialog, for New folder and Rename. An empty value can't
 *  be submitted. Built like NovaFinder's PromptModal: Nova's text field,
 *  Cancel and the accent confirm. */
export function PromptDialog({
  open,
  title,
  label,
  initialValue = "",
  placeholder,
  confirmLabel = "Save",
  selectTo,
  onConfirm,
  onCancel,
}: Props) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  const anchor = useDialogFocus(open, false);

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

  if (!open) return null;
  return (
    <Dialog
      title={title}
      body={label}
      onCancel={onCancel}
      buttons={
        <>
          <button type="button" onClick={onCancel} className={BUTTON}>
            Cancel
          </button>
          <button type="button" onClick={submit} disabled={!value.trim()} className={ACCENT_BUTTON}>
            {confirmLabel}
          </button>
        </>
      }
    >
      <input
        ref={(el) => {
          inputRef.current = el;
          anchor(el);
        }}
        value={value}
        placeholder={placeholder}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
          }
        }}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        className={`${TEXT_FIELD} w-full`}
      />
    </Dialog>
  );
}
