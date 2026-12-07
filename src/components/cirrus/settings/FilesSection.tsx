import { useEffect, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { BUTTON } from "@/components/nova/button-classes";
import { Group, Row, Toggle } from "@/components/nova/SettingsRows";
import { api } from "@/lib/cirrus/ipc";
import { useSettings } from "@/lib/cirrus/settings";
import { ResetButton } from "./ResetButton";

/* Settings › Files: the old sheet's Local files group. */

/** "/Users/jasper/Downloads" as "~/Downloads" once the home folder is known. */
function tilde(path: string, home: string | null): string {
  if (!home) return path;
  const h = home.replace(/[\\/]+$/, "");
  if (path === h) return "~";
  if (path.startsWith(h) && /^[\\/]/.test(path.slice(h.length))) return `~${path.slice(h.length)}`;
  return path;
}

export function FilesSection() {
  const [settings, set] = useSettings();
  const [home, setHome] = useState<string | null>(null);
  const dir = settings.defaultDownloadDir;

  useEffect(() => {
    let live = true;
    api.fsHome().then((h) => { if (live) setHome(h); }, () => {});
    return () => { live = false; };
  }, []);

  const change = async () => {
    const picked = await openDialog({ directory: true, multiple: false, defaultPath: dir || undefined });
    if (typeof picked === "string") set.setDefaultDownloadDir(picked);
  };

  return (
    <Group>
      <Row label="Show hidden files" description="Shows dotfiles in the Local pane.">
        <div className="flex items-center gap-3 flex-shrink-0">
          {settings.showHidden && <ResetButton what="Show hidden files" onClick={() => set.setShowHidden(false)} />}
          <Toggle label="Show hidden files" checked={settings.showHidden} onChange={set.setShowHidden} />
        </div>
      </Row>
      <Row
        label="Save downloads to"
        description={
          dir ? (
            <span data-tip={dir} aria-label={dir} className="block truncate">{tilde(dir, home)}</span>
          ) : (
            "Asks for a folder each time"
          )
        }
      >
        <div className="flex items-center gap-3 flex-shrink-0">
          {dir && <ResetButton what="Save downloads to" onClick={() => set.setDefaultDownloadDir("")} />}
          <button type="button" onClick={() => void change()} className={BUTTON}>
            Change
          </button>
        </div>
      </Row>
    </Group>
  );
}
