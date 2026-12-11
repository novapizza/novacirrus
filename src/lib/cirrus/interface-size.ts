import { useEffect, useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isRecordingShortcut } from "./shortcuts";
import { getPlatform } from "./ipc";

/* Settings › Appearance › Interface size (Nova › Settings › Interface
   size). Rust keeps the factor and zooms the window
   (src-tauri/src/interface_size.rs); this mirrors it for the row and sends
   the keys. Every change, from the row, the keys or the View menu, comes
   back as the "interface-size" event, so all three show the same value. */

export const INTERFACE_SIZES = [1, 1.1, 1.25, 1.5] as const;

const inTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

let current = 1;
const listeners = new Set<() => void>();
const emit = (z: number) => {
  current = z;
  listeners.forEach((l) => l());
};

if (inTauri()) {
  invoke<number>("interface_size_get").then(emit, () => {});
  listen<number>("interface-size", (e) => emit(e.payload)).catch(() => {});
}

export function setInterfaceSize(z: number) {
  if (!inTauri()) return;
  invoke<number>("interface_size_set", { factor: z }).then(emit, () => {});
}

/** 1 larger, -1 smaller, 0 back to 100%. */
function stepInterfaceSize(delta: 1 | -1 | 0) {
  if (!inTauri()) return;
  invoke<number>("interface_size_step", { delta }).then(emit, () => {});
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useInterfaceSize(): number {
  return useSyncExternalStore(subscribe, () => current);
}

/** ⌘+ or ⌘=, ⌘−, ⌘0 (Ctrl on Windows and Linux). On macOS the View menu
 *  has the same keys (Zoom In as ⌘=). WKWebView gives a key to the page
 *  before the menu and a prevented key never reaches it, so one press is
 *  one step. Here because the menu can't take ⌘+ (interface_size.rs). */
export function useInterfaceSizeKeys() {
  useEffect(() => {
    const mac = getPlatform() === "mac";
    const fn = (e: KeyboardEvent) => {
      if ((mac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey) || e.altKey) return;
      if (isRecordingShortcut()) return;
      let delta: 1 | -1 | 0;
      if (e.key === "=" || e.key === "+") delta = 1;
      else if (e.key === "-" && !e.shiftKey) delta = -1;
      else if (!e.shiftKey && (e.key === "0" || e.code === "Digit0" || e.code === "Numpad0")) delta = 0;
      else return;
      e.preventDefault();
      stepInterfaceSize(delta);
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);
}
