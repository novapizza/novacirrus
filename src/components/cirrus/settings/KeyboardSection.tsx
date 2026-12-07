/* Settings › Keyboard (STYLEGUIDE › Settings › Keyboard; Nova › Settings ›
   Recording a shortcut, Status inside a row; Nova › Keyboard and focus ›
   Key caps).

   Copied from Lumia (lumia-app/src/windows/settings/Settings.tsx:
   HotkeyEditor, ShortcutButton, FIXED_CAP, ResetButton): window-level
   capture of the next combo, a press anywhere else cancels, the refusal line
   under the group, a framed Reset left of the caps of a changed row. The
   caps' look and the "Press keys" on-state button follow NovaFinder
   (src/renderer/components/SettingsPage.tsx: KEY_CAP, ShortcutsPage). */

import { useEffect, useRef, useState } from "react";
import { Group, Row } from "@/components/nova/SettingsRows";
import { Icon } from "@/components/nova/Icon";
import { OnStrip } from "@/components/nova/OnStrip";
import { BUTTON, ICON_BUTTON } from "@/components/nova/button-classes";
import { cn } from "@/lib/utils";
import {
  capsOf,
  comboFromEvent,
  comboText,
  defaultCombo,
  findConflict,
  FIXED_KEYS,
  formatCombo,
  isChanged,
  isUsableCombo,
  resetBinding,
  setBinding,
  SHORTCUTS,
  startRecording,
  stopRecording,
  unusableComboText,
  useRecordingShortcut,
  useShortcutBindings,
  type Combo,
  type ShortcutAction,
} from "@/lib/cirrus/shortcuts";

/** Nova's key cap: min-w-8 h-8 px-2 rounded-lg, elevated with a line edge,
 *  12px medium fg-secondary, tabular-nums. */
const KEY_CAP =
  "min-w-8 h-8 px-2 inline-flex items-center justify-center rounded-lg bg-elevated border border-line text-xs font-medium text-fg-secondary tabular-nums";

export function KeyboardSection() {
  const bindings = useShortcutBindings();
  const recording = useRecordingShortcut();
  const [error, setError] = useState("");

  // Leaving Settings mid-recording stops it, so the app's keys work again.
  useEffect(() => () => stopRecording(), []);

  // While a row records, the next combo with a non-modifier key is its new
  // shortcut. Captured first and stopped there, so it doesn't also run the
  // app's own shortcut or close Settings. Esc cancels.
  useEffect(() => {
    if (!recording) return;
    const id = recording;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        stopRecording();
        setError("");
        return;
      }
      const combo = comboFromEvent(e);
      if (!combo) return; // a modifier alone: keep listening
      if (combo === bindings[id]) {
        stopRecording();
        setError("");
        return;
      }
      // Refused combos keep the row listening, so the next try needs no click.
      if (!isUsableCombo(combo)) {
        setError(unusableComboText());
        return;
      }
      const taken = findConflict(combo, id);
      if (taken) {
        setError(`${comboText(combo)} is taken by ${taken}`);
        return;
      }
      setBinding(id, combo);
      stopRecording();
      setError("");
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording, bindings]);

  const reset = (a: ShortcutAction) => {
    const taken = resetBinding(a.id);
    setError(taken ? `${comboText(defaultCombo(a.id))} is taken by ${taken}` : "");
  };

  return (
    <div className="space-y-4">
      <Group>
        {SHORTCUTS.map((a) => (
          <Row key={a.id} label={a.label}>
            <div className="flex items-center gap-3 flex-shrink-0">
              {isChanged(a.id) && recording !== a.id && (
                <button
                  type="button"
                  onClick={() => reset(a)}
                  data-tip="Reset"
                  aria-label={`Reset ${a.label} to ${formatCombo(defaultCombo(a.id))}`}
                  className={ICON_BUTTON}
                >
                  <Icon name="reset" className="text-[16px]" />
                </button>
              )}
              <ShortcutButton
                action={a}
                combo={bindings[a.id]}
                recording={recording === a.id}
                onClick={() => {
                  setError("");
                  if (recording === a.id) stopRecording();
                  else startRecording(a.id);
                }}
                onCancel={() => {
                  stopRecording();
                  setError("");
                }}
              />
            </div>
          </Row>
        ))}
      </Group>
      {/* Body rank's size in danger-text, under the group (Nova › Status
          inside a row; Lumia's Hotkeys). */}
      {error && <p className="px-1 text-xs text-danger-text">{error}</p>}
      <Group title="Fixed keys">
        {FIXED_KEYS.map((k) => (
          <Row key={`${k.label}-${k.combo}`} label={k.label}>
            <Caps combo={k.combo} />
          </Row>
        ))}
      </Group>
    </div>
  );
}

/** The action's caps in one button; a click starts recording. While it
 *  listens it's a framed button in the on state reading "Press keys". A
 *  press anywhere else cancels, captured so a press on another row's caps
 *  cancels this one before that row starts (Lumia's ShortcutButton). */
function ShortcutButton({ action, combo, recording, onClick, onCancel }: {
  action: ShortcutAction;
  combo: Combo;
  recording: boolean;
  onClick: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  useEffect(() => {
    if (!recording) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) cancelRef.current();
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, [recording]);

  if (recording) {
    return (
      <button
        ref={ref}
        type="button"
        onClick={onClick}
        aria-pressed
        aria-label={`Recording a shortcut for ${action.label}`}
        data-tip="Esc cancels"
        className={cn(BUTTON, "relative group/on text-fg")}
      >
        Press keys
        <OnStrip />
      </button>
    );
  }

  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-pressed={false}
      aria-label={`Change ${action.label}, now ${formatCombo(combo)}`}
      // The caps step up together under the pointer, as a framed button does.
      className="group/keys flex items-center gap-1 rounded-lg flex-shrink-0"
    >
      {capsOf(combo).map((cap, i) => (
        <span key={i} className={`${KEY_CAP} group-hover/keys:bg-elevated-hover group-hover/keys:text-fg`}>
          {cap}
        </span>
      ))}
    </button>
  );
}

/** Caps that can't be changed: the same look without a hover. */
function Caps({ combo }: { combo: Combo }) {
  return (
    <div className="flex items-center gap-1 flex-shrink-0">
      {capsOf(combo).map((cap, i) => (
        <span key={i} className={KEY_CAP}>
          {cap}
        </span>
      ))}
    </div>
  );
}
