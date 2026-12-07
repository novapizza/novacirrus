import { useEffect, useRef, useState, type RefObject } from "react";
import { Icon } from "@/components/nova/Icon";
import { Callout } from "@/components/nova/Callout";
import { OnStrip } from "@/components/nova/OnStrip";
import { BUTTON, ICON_BUTTON, ICON_BUTTON_FRAME } from "@/components/nova/button-classes";
import { MENU_ROW } from "@/components/nova/menu-classes";
import { useTheme } from "@/hooks/use-theme";
import { win, getPlatform } from "@/lib/cirrus/ipc";

/* The top bar (Nova › Window chrome; STYLEGUIDE.md › Top bar): 53px with its
   edge line, bg-toolbar, the window's drag region. macOS: the name from
   x 96 (no logo for now), after the native traffic lights. Right: the page's slot (Refresh
   and Upload, the search field, Disconnect; gap-10 between groups), then the
   app's own buttons (theme, Settings). Windows and Linux: mirrored, with
   NovaCirrus's own window controls at the right. Copied from Lumia's
   AppBar.tsx (lumia-app/src/components/AppBar.tsx). */

type Props = {
  /** Settings is open: the page's slot goes, the gear shows the on state. */
  settingsOpen: boolean;
  onToggleSettings: () => void;
  /** Something new in Settings (an update): the new-things dot on the gear. */
  settingsNews?: boolean;
  /** Settings › Appearance › Show theme button. */
  showThemeButton?: boolean;
  onRefresh: () => void;
  /** Upload needs a connection; without one the button is disabled. */
  canUpload: boolean;
  onUploadFiles: () => void;
  onUploadFolder: () => void;
  search: string;
  onSearchChange: (v: string) => void;
  onSearchSubmit: () => void;
  searchRef: RefObject<HTMLInputElement | null>;
  searchPlaceholder: string;
  searching?: boolean;
  /** Shown while connected. */
  onDisconnect?: () => void;
  tips: { refresh: string; search: string; settings: string };
};

export function TopBar(p: Props) {
  const { theme, toggle } = useTheme();
  const [platform] = useState(getPlatform);
  const isMac = platform === "mac";

  return (
    <header
      data-tauri-drag-region
      className={`relative z-10 edge-b flex h-[53px] flex-shrink-0 items-center justify-between bg-toolbar pb-px ${
        isMac ? "pl-24 pr-5" : "flex-row-reverse pl-5 pr-[158px]"
      }`}
    >
      {/* The app's name: part of the drag region, not a link. No logo for
          now (Jasper, 2026-12-07). */}
      <div data-tauri-drag-region className={`flex h-10 items-center ${isMac ? "pr-2.5" : "pl-2.5"}`}>
        <span className="pointer-events-none text-[21px] font-extrabold leading-none text-fg">NovaCirrus</span>
      </div>

      <div data-tauri-drag-region className={`flex items-center gap-10 ${isMac ? "" : "flex-row-reverse"}`}>
        {!p.settingsOpen && (
          <>
            <div className={`flex items-center gap-3 ${isMac ? "" : "flex-row-reverse"}`}>
              <button type="button" onClick={p.onRefresh} className={ICON_BUTTON} data-tip={p.tips.refresh} aria-label="Refresh both panes">
                <Icon name="refresh" className="text-[16px]" />
              </button>
              <UploadButton disabled={!p.canUpload} onFiles={p.onUploadFiles} onFolder={p.onUploadFolder} />
            </div>
            <SearchField {...p} />
            {p.onDisconnect && (
              <button type="button" onClick={p.onDisconnect} className={BUTTON}>
                <Icon name="disconnect" className="text-[16px]" />
                Disconnect
              </button>
            )}
          </>
        )}
        <div className={`flex items-center gap-3 ${isMac ? "" : "flex-row-reverse"}`}>
          {p.showThemeButton !== false && (
            <button type="button" onClick={toggle} className={ICON_BUTTON} data-tip="Theme" aria-label={`Theme: ${theme === "dark" ? "Dark" : "Light"}`}>
              <Icon name={theme === "dark" ? "dark_mode" : "light_mode"} className="text-[16px]" />
            </button>
          )}
          {p.settingsOpen ? (
            <button
              type="button"
              onClick={p.onToggleSettings}
              className={`${ICON_BUTTON_FRAME} group/on group/set relative text-fg hover:bg-elevated-hover`}
              data-tip="Close"
              aria-label="Close Settings"
              aria-pressed
            >
              <Icon name="settings" className="text-[16px]" />
              {p.settingsNews && <span className="pointer-events-none absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent group-hover/set:bg-accent-text-hover" />}
              <OnStrip />
            </button>
          ) : (
            <button
              type="button"
              onClick={p.onToggleSettings}
              className={`${ICON_BUTTON} relative`}
              data-tip={p.tips.settings}
              aria-label={p.settingsNews ? "Settings, something new" : "Settings"}
            >
              <Icon name="settings" className="text-[16px]" />
              {p.settingsNews && <span className="pointer-events-none absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent" />}
            </button>
          )}
        </div>
      </div>

      {!isMac && <WinControls />}
    </header>
  );
}

/** Upload: opens a menu callout under the button (Nova › Callouts and
 *  menus), the on strip while it's open. */
function UploadButton({ disabled, onFiles, onFolder }: { disabled: boolean; onFiles: () => void; onFolder: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);
  const pick = (fn: () => void) => {
    setOpen(false);
    fn();
  };
  return (
    <>
      <button
        ref={ref}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={`${ICON_BUTTON} group/on relative`}
        data-tip={open ? undefined : "Upload"}
        aria-label="Upload to the remote folder"
        aria-expanded={open}
      >
        <Icon name="upload" className="text-[16px]" />
        {open && <OnStrip />}
      </button>
      {open && (
        <Callout anchor={ref.current} onClose={() => setOpen(false)}>
          <button type="button" className={MENU_ROW} onClick={() => pick(onFiles)}>
            <Icon name="upload_files" className="text-[16px]" />
            Upload files…
          </button>
          <button type="button" className={MENU_ROW} onClick={() => pick(onFolder)}>
            <Icon name="upload_folder" className="text-[16px]" />
            Upload folder…
          </button>
        </Callout>
      )}
    </>
  );
}

/** Nova's text field with a search icon 7px in and a bare 20px × once
 *  something's typed. While a remote search runs, the grey spinner takes the
 *  icon's place. Enter searches subfolders (remote), Esc clears. */
function SearchField(p: Props) {
  return (
    <div className="relative w-64 flex-shrink">
      <span className="pointer-events-none absolute left-[7px] top-1/2 flex -translate-y-1/2 text-fg-secondary">
        <Icon name={p.searching ? "spinner" : "search"} className={`text-[16px] ${p.searching ? "animate-spin" : ""}`} />
      </span>
      <input
        ref={p.searchRef}
        aria-label="Search files"
        data-tip={p.tips.search}
        value={p.search}
        onChange={(e) => p.onSearchChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            p.onSearchSubmit();
          } else if (e.key === "Escape" && p.search) {
            e.preventDefault();
            e.stopPropagation();
            p.onSearchChange("");
          }
        }}
        placeholder={p.searchPlaceholder}
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        className="h-8 w-full rounded-lg border border-line bg-elevated pl-[30px] pr-7 text-xs font-medium text-fg outline-none placeholder:text-fg-tertiary focus:border-accent focus-visible:outline-none"
      />
      {p.search && (
        <button
          type="button"
          onClick={() => p.onSearchChange("")}
          className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-md text-fg-secondary hover:text-fg"
          data-tip="Clear"
          aria-label="Clear search"
        >
          <Icon name="close" className="text-[14px]" />
        </button>
      )}
    </div>
  );
}

/** Windows and Linux: the frame is off (Tauri has no overlay for the native
 *  controls), so NovaCirrus draws them, the bar's full height
 *  (STYLEGUIDE.md › Window, Differs from Nova). */
function WinControls() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    win.isMaximized().then(setMaximized);
  }, []);
  const base = "flex h-[52px] w-[46px] items-center justify-center text-fg-secondary";
  return (
    <div className="absolute right-0 top-0 flex">
      <button type="button" onClick={() => win.minimize()} aria-label="Minimise" className={`${base} hover:bg-toolbar-hover hover:text-fg`}>
        <Icon name="minus" className="text-[16px]" />
      </button>
      <button
        type="button"
        onClick={async () => {
          await win.toggleMaximize();
          setMaximized(await win.isMaximized());
        }}
        aria-label={maximized ? "Restore" : "Maximise"}
        className={`${base} hover:bg-toolbar-hover hover:text-fg`}
      >
        <Icon name="square" className="text-[14px]" />
      </button>
      <button type="button" onClick={() => win.close()} aria-label="Close" className={`${base} hover:bg-danger hover:text-on-danger`}>
        <Icon name="close" className="text-[16px]" />
      </button>
    </div>
  );
}
