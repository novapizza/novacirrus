import { motion, AnimatePresence } from "framer-motion";
import { FileWarning } from "lucide-react";
import { useModalEsc } from "@/hooks/use-modal-esc";
import { useFocusTrap } from "@/hooks/use-focus-trap";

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

const OPTIONS: { choice: ConflictChoice; label: string; hint: string }[] = [
  { choice: "replace", label: "Replace", hint: "Overwrite the existing item" },
  { choice: "keep-both", label: "Keep both", hint: "Add a number to the new item's name" },
  { choice: "skip", label: "Skip", hint: "Leave the existing item, don't transfer" },
];

export function ConflictDialog({ open, name, where, remaining, onResolve }: Props) {
  useModalEsc(open, () => onResolve({ choice: "skip", applyToAll: false }));
  const trapRef = useFocusTrap<HTMLDivElement>(open);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[95] flex items-center justify-center"
        >
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" />

          <motion.div
            ref={trapRef}
            role="alertdialog"
            aria-modal="true"
            aria-label="Item already exists"
            tabIndex={-1}
            initial={{ y: -8, scale: 0.97, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: -8, scale: 0.97, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            className="popover-shadow vibrancy relative w-[440px] overflow-hidden rounded-xl border border-border/60 bg-popover/95 outline-none"
          >
            <div className="flex items-start gap-3 p-5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[oklch(0.7_0.15_85)]/15 text-[oklch(0.78_0.15_85)]">
                <FileWarning className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-[14px] font-semibold tracking-tight">
                  “{name}” already exists
                </h3>
                <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                  An item named “{name}” is already in {where}.
                  {remaining > 0 && ` ${remaining} more conflict${remaining > 1 ? "s" : ""} to resolve.`}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 px-5 pb-2">
              {OPTIONS.map((o, i) => (
                <div key={o.choice} className="grid grid-cols-[1fr_auto] items-center gap-2">
                  <button
                    autoFocus={i === 0}
                    onClick={() => onResolve({ choice: o.choice, applyToAll: false })}
                    className="flex items-center justify-between rounded-md border border-border/60 bg-card/60 px-3 py-2 text-left hover:bg-foreground/5"
                  >
                    <span className="text-[12.5px] font-medium text-foreground">{o.label}</span>
                    <span className="text-[11px] text-muted-foreground">{o.hint}</span>
                  </button>
                  {remaining > 0 && (
                    <button
                      onClick={() => onResolve({ choice: o.choice, applyToAll: true })}
                      title={`${o.label} for all remaining conflicts`}
                      className="h-full whitespace-nowrap rounded-md border border-border/60 bg-card/40 px-2 text-[10.5px] text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
                    >
                      All
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="px-5 pb-4 pt-1 text-[10.5px] text-muted-foreground">
              The “All” buttons apply your choice to every remaining conflict.
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
