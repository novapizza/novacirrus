import { useSyncExternalStore } from "react";

/* NovaCirrus's own settings, saved in localStorage under the key the old
   Settings sheet used, so saved settings carry over. One store for the
   whole window: the browser, the top bar and Settings read the same
   values and re-render together (the sheet's useState per caller let them
   disagree until a reload). */

const KEY = "cirrus.settings";

export type AppSettings = {
  showHidden: boolean;
  /** "" asks for a folder each time. */
  defaultDownloadDir: string;
  /** The top bar's moon / sun (Settings › Appearance › Show theme button). */
  showThemeButton: boolean;
};

export const DEFAULT_SETTINGS: AppSettings = {
  showHidden: false,
  defaultDownloadDir: "",
  showThemeButton: true,
};

export function loadSettings(): AppSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let current: AppSettings = loadSettings();
const listeners = new Set<() => void>();

export function saveSettings(s: AppSettings) {
  current = s;
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* still applies to this window */
  }
  listeners.forEach((l) => l());
}

function update<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
  saveSettings({ ...current, [key]: value });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const read = () => current;

const setters = {
  setShowHidden: (v: boolean) => update("showHidden", v),
  setDefaultDownloadDir: (v: string) => update("defaultDownloadDir", v),
  setShowThemeButton: (v: boolean) => update("showThemeButton", v),
};

/** `[settings, setters]`, the same API the old Settings sheet exported. */
export function useSettings() {
  const s = useSyncExternalStore(subscribe, read);
  return [s, setters] as const;
}

/** Whether the top bar shows its moon / sun. On by default. */
export function useShowThemeButton(): boolean {
  return useSyncExternalStore(subscribe, () => current.showThemeButton);
}
