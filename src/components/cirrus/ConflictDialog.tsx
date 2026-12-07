import { useEffect, useState } from "react";
import { Dialog, Name } from "@/components/nova/Dialog";
import { Toggle } from "@/components/nova/SettingsRows";
import { ACCENT_BUTTON, BUTTON } from "@/components/nova/button-classes";
import { useDialogFocus } from "./ConfirmDialog";

/** What to do with a transfer whose target already exists. */
export type ConflictChoice = "replace" | "keep-both" | "skip";

export type ConflictResolution = { choice: ConflictChoice; applyToAll: boolean };

type Props = {
  open: boolean;
  /** Name of the conflicting item. */
  name: string;
  /** Where it would land ("the remote folder" / "this folder"). */
  where: string;
  /** How many more conflicts remain after this one (enables "apply to all"). */
  remaining: number;
  onResolve: (r: ConflictResolution) => void;
};

/** "notes.txt already exists": Skip, Replace or Keep both, and while more
 *  conflicts wait, a toggle that applies the choice to them too. Built like
 *  NovaFinder's ConflictModal. Enter keeps both (the main action), Esc
 *  skips this one only, a click on the scrim does nothing. */
export function ConflictDialog({ open, name, where, remaining, onResolve }: Props) {
  const [applyToAll, setApplyToAll] = useState(false);
  const anchor = useDialogFocus(open, true);

  // The toggle starts off for each new conflict.
  useEffect(() => {
    setApplyToAll(false);
  }, [open, name, where]);

  const all = remaining > 0 && applyToAll;
  const resolve = (choice: ConflictChoice) => onResolve({ choice, applyToAll: all });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      // A button or the toggle reached with Tab keeps its own Enter.
      if (e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      onResolve({ choice: "keep-both", applyToAll: all });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, all, onResolve]);

  if (!open) return null;
  const toggleLabel = remaining === 1 ? "Do this for the other one" : `Do this for the other ${remaining}`;
  return (
    <Dialog
      scrimCancels={false}
      title={
        <span ref={anchor}>
          <Name>{name}</Name> already exists
        </span>
      }
      body={`An item with this name is already in ${where}.`}
      onCancel={() => onResolve({ choice: "skip", applyToAll: false })}
      buttons={
        <>
          <button type="button" onClick={() => resolve("skip")} className={BUTTON}>
            Skip
          </button>
          <button type="button" onClick={() => resolve("replace")} className={BUTTON}>
            Replace
          </button>
          <button type="button" onClick={() => resolve("keep-both")} className={ACCENT_BUTTON}>
            Keep both
          </button>
        </>
      }
    >
      {remaining > 0 && (
        <label className="flex items-center justify-between gap-6">
          <span className="text-[11px] font-semibold text-fg">{toggleLabel}</span>
          <Toggle checked={applyToAll} onChange={setApplyToAll} label={toggleLabel} />
        </label>
      )}
    </Dialog>
  );
}
