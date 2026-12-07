import { createElement, useSyncExternalStore } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { cleanError, dismissToast, toast as showToast } from "@/lib/nova/toast";
import { TOAST_ACTION } from "@/components/nova/Toast";
import { toast } from "@/lib/cirrus/toast";

/* The updater (STYLEGUIDE.md › Settings › About › The updater; Nova ›
   Updates and release notes). One store for the window, read by Settings ›
   About and the gear's new-things dot.

   A check isn't consent: a check only finds a version. It downloads on
   Update, or by itself with “Settings › About › Auto-update NovaCirrus”
   on. Restart installs it. Nothing installs on quit: Tauri's updater has no
   quit hook, so a downloaded update waits for Restart.

   The feed's URL and public key exist only in release builds (the release
   workflow writes them in). A dev build doesn't register the updater
   plugin, `check()` fails with "plugin updater not found", and the store
   reads `unconfigured`. Outside Tauri (Vite in a browser) too. */

export type UpdaterState =
  | { kind: "unconfigured" }
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "latest" }
  | { kind: "available"; version: string }
  | { kind: "downloading"; version: string; percent?: number }
  | { kind: "ready"; version: string }
  | { kind: "error"; reason?: string };

const FIRST_CHECK_MS = 5_000;
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;
const AUTO_KEY = "cirrus.autoUpdate";

const inTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

let state: UpdaterState = inTauri() ? { kind: "idle" } : { kind: "unconfigured" };
/** What the last check found; downloaded and installed from here. */
let pending: Update | null = null;
let started = false;

const listeners = new Set<() => void>();
const set = (next: UpdaterState) => {
  state = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** The plugin isn't registered (a build without a feed). */
const isUnconfigured = (err: unknown) =>
  /plugin updater not found|updater.*not (configured|found)|endpoints|pubkey/i.test(String(cleanError(err) ?? err));

/* ---- auto-update setting ---- */

let autoUpdate = (() => {
  try {
    return localStorage.getItem(AUTO_KEY) === "true";
  } catch {
    return false;
  }
})();
const autoListeners = new Set<() => void>();

export function setAutoUpdate(v: boolean): void {
  autoUpdate = v;
  try {
    localStorage.setItem(AUTO_KEY, String(v));
  } catch {
    /* private mode: keep it for this session */
  }
  autoListeners.forEach((l) => l());
  // Turning it on with an update waiting is the user's go-ahead for it.
  if (v && state.kind === "available") void downloadUpdate();
}

export function useAutoUpdate(): boolean {
  return useSyncExternalStore(
    (l) => {
      autoListeners.add(l);
      return () => {
        autoListeners.delete(l);
      };
    },
    () => autoUpdate,
  );
}

/* ---- checks ---- */

/** `quiet`: a background check. It shows no "Checking…" and a failure
 *  keeps what an earlier check found, so a lost network on the 4-hourly
 *  check doesn't take away a found update. */
async function runCheck(quiet: boolean): Promise<void> {
  if (state.kind === "unconfigured" || state.kind === "checking") return;
  // Already found and on its way: nothing a new check would change.
  if (state.kind === "downloading" || state.kind === "ready") return;
  const before = state;
  if (!quiet) set({ kind: "checking" });
  try {
    const found = await check();
    if (pending && pending !== found) void pending.close().catch(() => {});
    pending = found;
    if (!found) {
      set({ kind: "latest" });
      return;
    }
    set({ kind: "available", version: found.version });
    if (autoUpdate) void downloadUpdate();
  } catch (err) {
    if (isUnconfigured(err)) {
      set({ kind: "unconfigured" });
      return;
    }
    if (quiet && (before.kind === "latest" || before.kind === "available")) {
      set(before);
      return;
    }
    set({ kind: "error", reason: cleanError(err) });
  }
}

/** Checks at once (About's Check). */
export function checkNow(): Promise<void> {
  return runCheck(false);
}

/** Call once at launch: the first check 5 seconds in, then every 4 hours. */
export function startUpdater(): void {
  if (started || !inTauri()) return;
  started = true;
  setTimeout(() => {
    void runCheck(true);
    setInterval(() => void runCheck(true), CHECK_EVERY_MS);
  }, FIRST_CHECK_MS);
}

/* ---- download and install ---- */

/** Downloads the found update (About's Update, or auto-update). When it's
 *  down: "New update downloaded" with Restart, until closed. */
export async function downloadUpdate(): Promise<void> {
  const update = pending;
  if (!update || state.kind !== "available") return;
  const version = update.version;
  set({ kind: "downloading", version });
  let total = 0;
  let got = 0;
  try {
    await update.download((e) => {
      if (e.event === "Started") {
        total = e.data.contentLength ?? 0;
      } else if (e.event === "Progress") {
        got += e.data.chunkLength;
        if (!total) return;
        const percent = Math.min(100, Math.floor((got / total) * 100));
        // Only when the number changes, not on every chunk.
        if (state.kind === "downloading" && state.percent !== percent) set({ kind: "downloading", version, percent });
      }
    });
  } catch (err) {
    set({ kind: "available", version });
    toast.error("Couldn't download update", err);
    return;
  }
  set({ kind: "ready", version });
  showToast("New update downloaded", {
    kind: "info",
    duration: 0,
    onClose: dismissToast,
    action: createElement(
      "button",
      { type: "button", className: TOAST_ACTION, onClick: () => void restartToUpdate() },
      "Restart",
    ),
  });
}

/** Installs the downloaded update and starts the new version (About's and
 *  the toast's Restart). On Windows the installer quits the app and starts
 *  it again itself. */
export async function restartToUpdate(): Promise<void> {
  const update = pending;
  if (!update || state.kind !== "ready") return;
  try {
    await update.install();
    await relaunch();
  } catch (err) {
    toast.error("Couldn't install update", err);
  }
}

/* ---- React ---- */

export function useUpdater(): UpdaterState & { hasNews: boolean } {
  const s = useSyncExternalStore(subscribe, () => state);
  return { ...s, hasNews: s.kind === "available" || s.kind === "ready" };
}
