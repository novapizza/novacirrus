import { useEffect, useRef } from "react";
import {
  actionForEvent,
  isRecordingShortcut,
  SHORTCUTS,
  useShortcutBindings,
  type ShortcutId,
} from "@/lib/cirrus/shortcuts";

function isEditable(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable;
}

const ALLOW_IN_INPUT = Object.fromEntries(SHORTCUTS.map((a) => [a.id, a.allowInInput])) as Record<
  ShortcutId,
  boolean
>;

/**
 * The app's shortcuts (src/lib/cirrus/shortcuts.ts), one handler per action:
 *
 *   useAppShortcuts({ refresh: () => { refreshLocal(); refreshRemote(); } })
 *
 * Reads the bindings at each key press, so a change in Settings › Keyboard
 * applies at once, and re-renders its component when they change, so
 * tooltips built with tipKey() under it update too. An action without a
 * handler is off. Keys are ignored while a Settings row records.
 */
export function useAppShortcuts(handlers: Partial<Record<ShortcutId, () => void>>) {
  useShortcutBindings();
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (isRecordingShortcut()) return;
      const id = actionForEvent(e);
      if (!id) return;
      const handler = ref.current[id];
      if (!handler) return;
      if (!ALLOW_IN_INPUT[id] && isEditable(e.target)) return;
      e.preventDefault();
      handler();
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);
}
