import { useCallback, useEffect } from "react";
import { Dialog } from "@/components/nova/Dialog";
import { ACCENT_BUTTON, BUTTON, DANGER_ARMED_BUTTON } from "@/components/nova/button-classes";
import { useFocusTrap } from "@/hooks/use-focus-trap";

type Props = {
  open: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/** A callback ref for any element inside a nova Dialog. It hands the
 *  dialog's box to the focus trap (Tab stays inside, focus goes back where
 *  it was on close) and, with `focusBox`, focuses the box itself (Nova ›
 *  Dialogs › Focus on open: a dialog without a text field focuses its box,
 *  so a dialog opened with the mouse shows no ring on its first button). */
export function useDialogFocus(open: boolean, focusBox: boolean) {
  const trapRef = useFocusTrap<HTMLElement>(open);
  return useCallback(
    (el: HTMLElement | null) => {
      const box = el?.closest<HTMLElement>('[role="dialog"]');
      if (!box) return;
      trapRef.current = box;
      if (!focusBox) return;
      box.tabIndex = -1;
      // The box takes focus but never shows the ring.
      box.style.outline = "none";
      box.focus();
    },
    [trapRef, focusBox],
  );
}

/** Asks before something happens (the Delete dialog). Enter confirms, Esc
 *  and a click on the scrim cancel. `danger`: the confirm button's label
 *  rests in danger-text, since the user already picked what goes (Nova ›
 *  Delete buttons). */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger,
  onConfirm,
  onCancel,
}: Props) {
  const anchor = useDialogFocus(open, true);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      // A button reached with Tab keeps its own Enter.
      if (e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      onConfirm();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onConfirm]);

  if (!open) return null;
  return (
    <Dialog
      title={<span ref={anchor}>{title}</span>}
      body={message}
      onCancel={onCancel}
      buttons={
        <>
          <button type="button" onClick={onCancel} className={BUTTON}>
            {cancelLabel}
          </button>
          <button type="button" onClick={onConfirm} className={danger ? DANGER_ARMED_BUTTON : ACCENT_BUTTON}>
            {confirmLabel}
          </button>
        </>
      }
    />
  );
}
