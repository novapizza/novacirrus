/* The app's keyboard shortcuts: one list every shortcut reads from, the
   user's changes (Settings › Keyboard) saved in localStorage, conflict
   checks, and how a combo prints (STYLEGUIDE › Settings › Keyboard; Nova ›
   Keyboard and focus).

   Patterns copied from NovaFinder (src/renderer/lib/accelerator.ts: a combo
   as an accelerator-style string, the key token from e.code where Option
   composes a character) and Lumia (lumia-app/src/lib/editor-keys.ts:
   keycapsOf, bindingText, conflictOf). */

import { useSyncExternalStore } from "react";
import { getPlatform } from "./ipc";

/* ── Actions ── */

export type ShortcutId =
  | "newConnection"
  | "refresh"
  | "openSettings"
  | "focusSearch"
  | "focusLocal"
  | "focusRemote"
  | "parentFolder";

/** A key combo as a canonical string: modifiers in the order
 *  Ctrl, Shift, Alt, Meta, Mod, then the key ("Mod+R", "Shift+Mod+K",
 *  "F5"). Mod is ⌘ on macOS and Ctrl on Windows and Linux; Ctrl is the
 *  macOS Control key; Meta is the Windows key. */
export type Combo = string;

export type ShortcutAction = {
  id: ShortcutId;
  /** Sentence case, verb first (Settings › Keyboard's row label). */
  label: string;
  /** The default, changeable combo. */
  combo: Combo;
  /** Fixed extra keys that run the action whatever the user picks
   *  (Refresh's F5, Open settings' ⌘ /). */
  extra?: Combo[];
  /** Runs while a text field has focus. */
  allowInInput: boolean;
};

export const SHORTCUTS: readonly ShortcutAction[] = [
  { id: "newConnection", label: "New connection", combo: "Mod+N", allowInInput: true },
  { id: "refresh", label: "Refresh", combo: "Mod+R", extra: ["F5"], allowInInput: true },
  { id: "openSettings", label: "Open settings", combo: "Mod+,", extra: ["Mod+/"], allowInInput: true },
  { id: "focusSearch", label: "Focus search", combo: "Mod+K", allowInInput: true },
  { id: "focusLocal", label: "Focus Local pane", combo: "Mod+1", allowInInput: false },
  { id: "focusRemote", label: "Focus Remote pane", combo: "Mod+2", allowInInput: false },
  { id: "parentFolder", label: "Go to parent folder", combo: "Mod+Up", allowInInput: false },
];

const ACTION = Object.fromEntries(SHORTCUTS.map((a) => [a.id, a])) as Record<ShortcutId, ShortcutAction>;

export function actionLabel(id: ShortcutId): string {
  return ACTION[id].label;
}

/** Keys handled elsewhere (FilePane, dialogs) that can't be changed, as
 *  Settings › Keyboard › Fixed keys lists them. Then each action's fixed
 *  extra keys, so a refusal ("F5 is taken by Refresh") has a row to point
 *  at. */
export const FIXED_KEYS: readonly { label: string; combo: Combo }[] = [
  { label: "Open", combo: "Enter" },
  { label: "Select all", combo: "Mod+A" },
  { label: "Delete", combo: "Mod+Backspace" },
  { label: "Close", combo: "Escape" },
  // Interface size (lib/cirrus/interface-size.ts), also in the View menu.
  { label: "Zoom in", combo: "Mod+=" },
  { label: "Zoom out", combo: "Mod+-" },
  { label: "Reset zoom", combo: "Mod+0" },
  ...SHORTCUTS.flatMap((a) => (a.extra ?? []).map((combo) => ({ label: a.label, combo }))),
];

/* ── Combos ── */

type Parts = { ctrl: boolean; shift: boolean; alt: boolean; meta: boolean; mod: boolean; key: string };

function parse(combo: Combo): Parts | null {
  const p: Parts = { ctrl: false, shift: false, alt: false, meta: false, mod: false, key: "" };
  // No key token contains "+" (the plus key records as "="), so a split is safe.
  for (const t of combo.split("+")) {
    if (t === "Ctrl") p.ctrl = true;
    else if (t === "Shift") p.shift = true;
    else if (t === "Alt") p.alt = true;
    else if (t === "Meta") p.meta = true;
    else if (t === "Mod") p.mod = true;
    else if (t && !p.key) p.key = t;
    else return null;
  }
  return p.key ? p : null;
}

function serialize(p: Parts): Combo {
  const out: string[] = [];
  if (p.ctrl) out.push("Ctrl");
  if (p.shift) out.push("Shift");
  if (p.alt) out.push("Alt");
  if (p.meta) out.push("Meta");
  if (p.mod) out.push("Mod");
  out.push(p.key);
  return out.join("+");
}

/** The combo in canonical form, or null when it doesn't parse. */
export function normalizeCombo(combo: string): Combo | null {
  const p = parse(combo);
  return p ? serialize(p) : null;
}

const isMac = () => getPlatform() === "mac";

const NAMED_KEYS: Record<string, string> = {
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  Enter: "Enter",
  Escape: "Escape",
  Backspace: "Backspace",
  Delete: "Delete",
  Tab: "Tab",
  " ": "Space",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
};

// The US key at a physical position, for punctuation typed with Shift or
// Option (which change e.key).
const CODE_PUNCT: Record<string, string> = {
  Comma: ",",
  Period: ".",
  Slash: "/",
  Semicolon: ";",
  Quote: "'",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Minus: "-",
  Equal: "=",
  Backquote: "`",
};

/** The event's main key as a token ("R", "1", ",", "Up", "F5"), or null for
 *  a modifier on its own or a dead key. Letters follow the layout (QWERTZ's
 *  Z is Z) unless Option composed a character (⌥T gives "†"), when the
 *  physical key decides, as in NovaFinder. */
function keyToken(e: KeyboardEvent): string | null {
  if (e.key in NAMED_KEYS) return NAMED_KEYS[e.key];
  if (/^F([1-9]|1\d|2[0-4])$/.test(e.key)) return e.key;
  // Digits by position, so Shift+1 stays "1" and not "!".
  if (e.code.startsWith("Digit")) return e.code.slice(5);
  const k = e.key;
  if (k.length === 1 && !e.altKey && /[a-z]/i.test(k)) return k.toUpperCase();
  if (e.code.startsWith("Key")) return e.code.slice(3);
  if (k.length === 1 && !e.altKey && !e.shiftKey) return k.toUpperCase();
  if (e.code in CODE_PUNCT) return CODE_PUNCT[e.code];
  if (k.length === 1 && k !== "+") return k.toUpperCase();
  return null;
}

/** The combo an event types, or null while only modifiers are held. */
export function comboFromEvent(e: KeyboardEvent): Combo | null {
  const key = keyToken(e);
  if (!key) return null;
  const mac = isMac();
  return serialize({
    ctrl: mac && e.ctrlKey,
    shift: e.shiftKey,
    alt: e.altKey,
    meta: !mac && e.metaKey,
    mod: mac ? e.metaKey : e.ctrlKey,
    key,
  });
}

/** A combo the recorder takes: one with ⌘, ⌃ or ⌥ (Ctrl or Alt on
 *  Windows), or an F-key. A bare letter would fire while typing. */
export function isUsableCombo(combo: Combo): boolean {
  const p = parse(combo);
  if (!p) return false;
  return p.mod || p.ctrl || p.alt || p.meta || /^F\d+$/.test(p.key);
}

/** What the recorder says when isUsableCombo refuses a combo. */
export function unusableComboText(): string {
  return isMac() ? "Add ⌘, ⌃ or ⌥, or use an F-key" : "Add Ctrl or Alt, or use an F-key";
}

/* ── Printing ── */

function keyLabel(key: string, mac: boolean): string {
  switch (key) {
    case "Up": return "↑";
    case "Down": return "↓";
    case "Left": return "←";
    case "Right": return "→";
    case "Enter": return mac ? "↵" : "Enter";
    case "Backspace": return mac ? "⌫" : "Backspace";
    case "Delete": return mac ? "⌦" : "Delete";
    case "Tab": return mac ? "⇥" : "Tab";
    case "Escape": return "Esc";
    case "PageUp": return "Page Up";
    case "PageDown": return "Page Down";
    default: return key;
  }
}

/** One key cap per part. macOS: symbols in Nova's order, ⌃ ⇧ ⌥ ⌘, then the
 *  key (["⌘", ","]). Windows and Linux: Win, Ctrl, Alt, Shift, then the key
 *  (["Ctrl", "R"]). */
export function capsOf(combo: Combo): string[] {
  const p = parse(combo);
  if (!p) return [];
  const mac = isMac();
  const caps: string[] = [];
  if (mac) {
    if (p.ctrl) caps.push("⌃");
    if (p.shift) caps.push("⇧");
    if (p.alt) caps.push("⌥");
    if (p.mod) caps.push("⌘");
  } else {
    if (p.meta) caps.push("Win");
    if (p.mod || p.ctrl) caps.push("Ctrl");
    if (p.alt) caps.push("Alt");
    if (p.shift) caps.push("Shift");
  }
  caps.push(keyLabel(p.key, mac));
  return caps;
}

/** The combo as caps read aloud: "⌘ ," and "⌘ ↑" on macOS, "Ctrl+R" on
 *  Windows (for aria-labels and lists). */
export function formatCombo(combo: Combo): string {
  return capsOf(combo).join(isMac() ? " " : "+");
}

/** The combo written tight, for tooltips and messages: "⌘R", "⇧⌘K",
 *  "⌘F5", "F5"; "Ctrl+R" on Windows. A word cap ("Esc", "Page Up") keeps a
 *  space before the next one. */
export function comboText(combo: Combo): string {
  const caps = capsOf(combo);
  if (!isMac()) return caps.join("+");
  return caps.reduce((s, c, i) => (i > 0 && caps[i - 1].length > 1 ? `${s} ${c}` : s + c), "");
}

/* ── The user's bindings ── */

const STORAGE_KEY = "cirrus.shortcuts";

type Overrides = Partial<Record<ShortcutId, Combo>>;

function loadOverrides(): Overrides {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as unknown;
    if (!raw || typeof raw !== "object") return {};
    const out: Overrides = {};
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
      if (!(id in ACTION) || typeof value !== "string") continue;
      const combo = normalizeCombo(value);
      if (combo && combo !== ACTION[id as ShortcutId].combo) out[id as ShortcutId] = combo;
    }
    return out;
  } catch {
    return {};
  }
}

function resolve(o: Overrides): Readonly<Record<ShortcutId, Combo>> {
  return Object.fromEntries(SHORTCUTS.map((a) => [a.id, o[a.id] ?? a.combo])) as Record<ShortcutId, Combo>;
}

let overrides: Overrides = typeof localStorage === "undefined" ? {} : loadOverrides();
let bindings = resolve(overrides);
const listeners = new Set<() => void>();

function emit() {
  for (const fn of listeners) fn();
}

function save(next: Overrides) {
  overrides = next;
  bindings = resolve(next);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* still applies to this window */
  }
  emit();
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY) return;
    overrides = loadOverrides();
    bindings = resolve(overrides);
    emit();
  });
}

/** Every action's current combo (the same object until something changes). */
export function getBindings(): Readonly<Record<ShortcutId, Combo>> {
  return bindings;
}

export function subscribeShortcuts(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Every action's current combo; re-renders when one changes. */
export function useShortcutBindings(): Readonly<Record<ShortcutId, Combo>> {
  return useSyncExternalStore(subscribeShortcuts, getBindings, getBindings);
}

/** True when the action's combo differs from its default. */
export function isChanged(id: ShortcutId): boolean {
  return overrides[id] !== undefined;
}

export function defaultCombo(id: ShortcutId): Combo {
  return ACTION[id].combo;
}

/** Who else uses the combo: another action's label, a fixed key's name, or
 *  null when it's free. `self` is the action being changed; its own keys
 *  don't count. */
export function findConflict(combo: Combo, self?: ShortcutId): string | null {
  const c = normalizeCombo(combo);
  if (!c) return null;
  for (const a of SHORTCUTS) {
    if (a.id === self) continue;
    if (bindings[a.id] === c || a.extra?.includes(c)) return a.label;
  }
  return fixedOwner(c);
}

/** The fixed keys FilePane and the text fields handle (Enter, Esc, ⌘A,
 *  ⌘⌫, Delete, arrows, Home / End, the edit keys). FilePane reads ⌘ or
 *  Ctrl for its keys on every platform. */
function fixedOwner(combo: Combo): string | null {
  const p = parse(combo);
  if (!p) return null;
  const { key } = p;
  const cmd = p.mod || p.ctrl;
  const onlyCmd = cmd && !p.shift && !p.alt && !p.meta;
  if (key === "Enter") return "Open";
  if (key === "Escape") return "Close";
  if (key === "Delete") return "Delete";
  if (key === "Backspace" && onlyCmd) return "Delete";
  if (key === "A" && onlyCmd) return "Select all";
  if (["Up", "Down", "Left", "Right", "Home", "End"].includes(key) && !cmd && !p.alt && !p.meta) {
    return "Move selection";
  }
  if (cmd && !p.alt && !p.meta && key === "=") return "Zoom in";
  if (onlyCmd && key === "-") return "Zoom out";
  if (onlyCmd && key === "0") return "Reset zoom";
  if (onlyCmd && key === "C") return "Copy";
  if (onlyCmd && key === "X") return "Cut";
  if (onlyCmd && key === "V") return "Paste";
  if (onlyCmd && key === "Z") return "Undo";
  if (cmd && p.shift && !p.alt && !p.meta && key === "Z") return "Redo";
  return null;
}

/** Save a new combo for the action. Check findConflict and isUsableCombo
 *  first; this saves whatever it gets. Its own default clears the change. */
export function setBinding(id: ShortcutId, combo: Combo) {
  const c = normalizeCombo(combo);
  if (!c) return;
  const next = { ...overrides };
  if (c === ACTION[id].combo) delete next[id];
  else next[id] = c;
  save(next);
}

/** Back to the default. Returns the label of whatever holds the default
 *  now, and changes nothing, when it's taken. */
export function resetBinding(id: ShortcutId): string | null {
  const taken = findConflict(ACTION[id].combo, id);
  if (taken) return taken;
  const next = { ...overrides };
  delete next[id];
  save(next);
  return null;
}

/** The action an event runs (its current combo or a fixed extra key). */
export function actionForEvent(e: KeyboardEvent): ShortcutId | null {
  const c = comboFromEvent(e);
  if (!c) return null;
  for (const a of SHORTCUTS) {
    if (bindings[a.id] === c || a.extra?.includes(c)) return a.id;
  }
  return null;
}

/** The action's current combo for its tooltip: `Refresh (${tipKey("refresh")})`
 *  reads "Refresh (⌘R)". Call it in render under a component that reads
 *  useShortcutBindings (useAppShortcuts does), so a change shows at once. */
export function tipKey(id: ShortcutId): string {
  return comboText(bindings[id]);
}

/* ── Recording (one row at a time) ── */

let recording: ShortcutId | null = null;
const recordingListeners = new Set<() => void>();

function setRecording(next: ShortcutId | null) {
  if (recording === next) return;
  recording = next;
  for (const fn of recordingListeners) fn();
}

/** Start recording a new combo for the action; stops any other row. */
export function startRecording(id: ShortcutId) {
  setRecording(id);
}

export function stopRecording() {
  setRecording(null);
}

/** True while a Settings › Keyboard row listens for keys. App shortcuts and
 *  Esc-to-close handlers stand aside meanwhile. */
export function isRecordingShortcut(): boolean {
  return recording !== null;
}

function subscribeRecording(fn: () => void) {
  recordingListeners.add(fn);
  return () => {
    recordingListeners.delete(fn);
  };
}

const getRecording = () => recording;

/** The action whose row records now, or null. */
export function useRecordingShortcut(): ShortcutId | null {
  return useSyncExternalStore(subscribeRecording, getRecording, getRecording);
}
