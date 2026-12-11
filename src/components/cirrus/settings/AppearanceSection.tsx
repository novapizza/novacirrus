import { useEffect, useRef } from "react";
import { Group, Row, Toggle } from "@/components/nova/SettingsRows";
import { Segmented } from "@/components/nova/Segmented";
import { ColorSwatches } from "@/components/nova/ColorSwatches";
import { useTheme } from "@/hooks/use-theme";
import { previewPicks, savePicks, useThemePicks } from "@/hooks/use-theme-picks";
import {
  ACCENT_PRESETS, DARK_BASE_PRESETS, DEFAULTS, LIGHT_BASE_PRESETS, PRESET_NAMES, clampAccent, clampBase,
  type Theme, type ThemePicks,
} from "@/shared/theme-colors";
import { useSettings } from "@/lib/cirrus/settings";
import { INTERFACE_SIZES, setInterfaceSize, useInterfaceSize } from "@/lib/cirrus/interface-size";
import { ResetButton } from "./ResetButton";

/* Settings › Appearance: Nova's Custom themes, copied from NovaFinder's
   AppearancePage (NovaFinder/src/renderer/components/SettingsPage.tsx). An
   accent for both modes, then the base of the mode on screen. Light or dark
   stays on the top bar's moon / sun unless that button is hidden. Last,
   the interface size (lib/cirrus/interface-size.ts). */

const named = (values: string[]) => values.map((value, i) => ({ value, name: PRESET_NAMES[i] }));
const ACCENT_SWATCHES = named(ACCENT_PRESETS);
const LIGHT_BASE_SWATCHES = named(LIGHT_BASE_PRESETS);
const DARK_BASE_SWATCHES = named(DARK_BASE_PRESETS);
const clampLight = (hex: string) => clampBase(hex, "light");
const clampDark = (hex: string) => clampBase(hex, "dark");
const SIZE_OPTIONS = INTERFACE_SIZES.map((z) => ({ key: String(z), label: `${Math.round(z * 100)}%` }));

export function AppearanceSection() {
  const { theme, setTheme } = useTheme();
  const [settings, set] = useSettings();
  const picks = useThemePicks();
  const size = useInterfaceSize();

  // Saved raw; the window restyles. A base for the mode that isn't showing
  // never switches the mode.
  const pick = (key: keyof ThemePicks, value: string | null) => savePicks({ ...picks, [key]: value });
  // The Custom picker's drag: restyle live, at most once a frame, nothing
  // saved; the release saves.
  const frame = useRef<number | null>(null);
  useEffect(() => () => { if (frame.current !== null) cancelAnimationFrame(frame.current); }, []);
  const preview = (key: keyof ThemePicks, hex: string) => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      previewPicks({ ...picks, [key]: hex });
    });
  };
  const save = (key: keyof ThemePicks) => (value: string | null) => {
    if (frame.current !== null) { cancelAnimationFrame(frame.current); frame.current = null; }
    pick(key, value);
  };

  return (
    <Group>
      <Row label="Show theme button" description="Switches light and dark in the top bar.">
        <div className="flex items-center gap-3 flex-shrink-0">
          {!settings.showThemeButton && <ResetButton what="Show theme button" onClick={() => set.setShowThemeButton(true)} />}
          <Toggle label="Show theme button" checked={settings.showThemeButton} onChange={set.setShowThemeButton} />
        </div>
      </Row>
      {!settings.showThemeButton && (
        <Row label="Choose theme">
          <Segmented<Theme>
            value={theme}
            onChange={setTheme}
            options={[{ key: "light", label: "Light" }, { key: "dark", label: "Dark" }]}
          />
        </Row>
      )}
      <Row label="Choose accent" description="Selected items, on states and main buttons.">
        <div className="flex items-center gap-3 flex-shrink-0">
          {picks.accent !== null && <ResetButton what="accent" onClick={() => pick("accent", null)} />}
          <ColorSwatches
            kind="accent"
            label="accent"
            value={picks.accent}
            defaultColor={DEFAULTS.dark.accent}
            presets={ACCENT_SWATCHES}
            clamp={clampAccent}
            onChange={save("accent")}
            onPreview={(hex) => preview("accent", hex)}
          />
        </div>
      </Row>
      {theme === "light" ? (
        <Row label="Choose light base" description="Tints the window in light mode.">
          <div className="flex items-center gap-3 flex-shrink-0">
            {picks.lightBase !== null && <ResetButton what="light base" onClick={() => pick("lightBase", null)} />}
            <ColorSwatches
              kind="light"
              label="light base"
              value={picks.lightBase}
              defaultColor={DEFAULTS.light.background}
              presets={LIGHT_BASE_SWATCHES}
              clamp={clampLight}
              onChange={save("lightBase")}
              onPreview={(hex) => preview("lightBase", hex)}
            />
          </div>
        </Row>
      ) : (
        <Row label="Choose dark base" description="Tints the window in dark mode.">
          <div className="flex items-center gap-3 flex-shrink-0">
            {picks.darkBase !== null && <ResetButton what="dark base" onClick={() => pick("darkBase", null)} />}
            <ColorSwatches
              kind="dark"
              label="dark base"
              value={picks.darkBase}
              defaultColor={DEFAULTS.dark.background}
              presets={DARK_BASE_SWATCHES}
              clamp={clampDark}
              onChange={save("darkBase")}
              onPreview={(hex) => preview("darkBase", hex)}
            />
          </div>
        </Row>
      )}
      <Row label="Choose interface size" description="Makes text, icons and controls larger.">
        <div className="flex items-center gap-3 flex-shrink-0">
          {size !== 1 && <ResetButton what="interface size" onClick={() => setInterfaceSize(1)} />}
          <Segmented value={String(size)} onChange={(k) => setInterfaceSize(Number(k))} options={SIZE_OPTIONS} />
        </div>
      </Row>
    </Group>
  );
}
