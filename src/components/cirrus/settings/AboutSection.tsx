import { useEffect, useState, type ReactNode } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Group, Row, Toggle } from "@/components/nova/SettingsRows";
import { ACCENT_BUTTON, ICON_BUTTON } from "@/components/nova/button-classes";
import { Icon } from "@/components/nova/Icon";
import {
  checkNow,
  downloadUpdate,
  restartToUpdate,
  setAutoUpdate,
  useAutoUpdate,
  useUpdater,
  type UpdaterState,
} from "@/lib/cirrus/updater";

/* Settings › About (STYLEGUIDE.md › Settings › About), built like Lumia's
   About (lumia-app/src/windows/settings/Settings.tsx): the version with what
   the updater found under it, Check, then Update or Restart. A check never
   downloads; Update does, Restart installs. The licence texts also ship in
   the app (public/licenses/). */

const LUCIDE_LICENCE = "https://github.com/lucide-icons/lucide/blob/main/LICENSE";
const MANROPE_LICENCE = "https://openfontlicense.org/open-font-license-official-text/";

function status(s: UpdaterState): ReactNode {
  switch (s.kind) {
    case "unconfigured":
      return "Updates come with installed releases";
    case "idle":
      return undefined;
    case "checking":
      return "Checking for updates…";
    case "latest":
      return "Latest version";
    case "available":
      return `Version ${s.version} is available`;
    case "downloading":
      return `Version ${s.version} is downloading${s.percent !== undefined ? ` (${s.percent}%)` : ""}`;
    case "ready":
      return `Version ${s.version} is ready`;
    case "error":
      return (
        <>
          <span className="text-danger-text">Couldn't check for updates</span>
          {s.reason && `. ${s.reason}`}
        </>
      );
  }
}

/** The new-things dot (Nova › Buttons and controls) inside an accent
 *  button's top-right corner: on-accent, since an accent dot would vanish
 *  on the accent fill (Lumia's nav draws the dot the same way on the
 *  current page). */
const Dot = () => <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-on-accent pointer-events-none" />;

/** A link to a web page (Nova › Links): fg, a line-strong underline that
 *  turns fg under the pointer, the pointing hand. Copied from NovaFinder's
 *  ICloudOffModal.tsx. */
function Link({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        void openUrl(href);
      }}
      className="cursor-pointer text-fg underline decoration-line-strong underline-offset-2 hover:decoration-fg"
    >
      {children}
    </a>
  );
}

export function AboutSection() {
  const updater = useUpdater();
  const auto = useAutoUpdate();
  const [version, setVersion] = useState("");

  useEffect(() => {
    getVersion().then(setVersion, () => {});
  }, []);

  const kind = updater.kind;
  const busy = kind === "checking" || kind === "downloading" || kind === "ready";

  return (
    <Group>
      <Row label={version ? `Version ${version}` : "Version"} description={status(updater)}>
        <div className="flex items-center gap-3 flex-shrink-0">
          {kind !== "unconfigured" && (
            <button
              type="button"
              onClick={() => void checkNow()}
              disabled={busy}
              className={ICON_BUTTON}
              data-tip="Check"
              aria-label="Check for updates"
            >
              <Icon name="refresh" className={`text-[16px]${kind === "checking" ? " animate-spin" : ""}`} />
            </button>
          )}
          {(kind === "available" || kind === "downloading") && (
            <button
              type="button"
              onClick={() => void downloadUpdate()}
              disabled={kind === "downloading"}
              className={`${ACCENT_BUTTON} relative`}
            >
              Update
              {kind === "available" && <Dot />}
            </button>
          )}
          {kind === "ready" && (
            <button type="button" onClick={() => void restartToUpdate()} className={`${ACCENT_BUTTON} relative`}>
              Restart
              <Dot />
            </button>
          )}
        </div>
      </Row>
      <Row label="Auto-update NovaCirrus" description="Downloads updates by itself. Restart installs them.">
        <Toggle checked={auto} onChange={setAutoUpdate} label="Auto-update NovaCirrus" />
      </Row>
      <Row
        label="Licences"
        description={
          <>
            <Link href={LUCIDE_LICENCE}>Lucide (ISC)</Link>, <Link href={MANROPE_LICENCE}>Manrope (OFL)</Link>
          </>
        }
      />
    </Group>
  );
}
