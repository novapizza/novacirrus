import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/nova/Icon";
import { useUpdater } from "@/lib/cirrus/updater";
import { FilesSection } from "./FilesSection";
import { TransfersSection } from "./TransfersSection";
import { AppearanceSection } from "./AppearanceSection";
import { KeyboardSection } from "./KeyboardSection";
import { AboutSection } from "./AboutSection";

export { useShowThemeButton } from "@/lib/cirrus/settings";

/* Settings (Nova › Settings; STYLEGUIDE.md › Settings): a page in place of
   everything under the top bar. Copied from NovaFinder's SettingsPage
   (NovaFinder/src/renderer/components/SettingsPage.tsx), itself Lumia's: a
   nav column at the left (the list of pages), every section on one
   scrolling column centred beside it, each under a heading at the Section
   rank. The nav jumps to a section and marks the one in view. */

type Page = "files" | "transfers" | "appearance" | "keyboard" | "about";

const PAGES: { key: Page; label: string; icon: IconName }[] = [
  { key: "files", label: "Files", icon: "folder" },
  { key: "transfers", label: "Transfers", icon: "transfers" },
  { key: "appearance", label: "Appearance", icon: "appearance" },
  { key: "keyboard", label: "Keyboard", icon: "keyboard" },
  { key: "about", label: "About", icon: "info" },
];

export function SettingsPage({ onClose }: {
  /** Esc closes Settings when given (not while a dialog is open, a field
   *  has focus or a shortcut records: those take the press first). */
  onClose?: () => void;
} = {}) {
  const [active, setActive] = useState<Page>("files");
  const scrollRef = useRef<HTMLElement>(null);
  // Set by a jump so the scroll it causes doesn't move the mark; any wheel,
  // key or press in the page lets the spy take over again.
  const jumpLockRef = useRef(false);
  const { hasNews } = useUpdater();

  // Bubble phase on window: dialogs (use-modal-esc) and the shortcut
  // recorder catch Esc in the capture phase and stop it first.
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const el = document.activeElement;
      if (el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Jump to a section. Instant, no smooth scroll (no motion in the UI).
  const jumpTo = (key: Page) => {
    setActive(key);
    jumpLockRef.current = true;
    document.getElementById(`settings-${key}`)?.scrollIntoView({ block: "start" });
  };

  // The last section whose heading has reached the top of the area, or the
  // last one once the area is scrolled to the bottom.
  const onScroll = () => {
    if (jumpLockRef.current) return;
    const area = scrollRef.current;
    if (!area) return;
    const top = area.getBoundingClientRect().top;
    let current: Page = PAGES[0].key;
    if (area.scrollTop + area.clientHeight >= area.scrollHeight - 2) {
      current = PAGES[PAGES.length - 1].key;
    } else {
      for (const { key } of PAGES) {
        const el = document.getElementById(`settings-${key}`);
        if (el && el.getBoundingClientRect().top - top <= 48) current = key;
      }
    }
    setActive(current);
  };
  const releaseJumpLock = () => {
    jumpLockRef.current = false;
  };

  return (
    <div className="flex h-full min-h-0 flex-1">
      <nav className="w-48 flex-shrink-0 bg-toolbar border-r border-line px-3 pt-3 flex flex-col gap-1" aria-label="Settings sections">
        {PAGES.map((p) => {
          const on = p.key === active;
          const dot = p.key === "about" && hasNews;
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => jumpTo(p.key)}
              aria-current={on ? "true" : undefined}
              // Lumia's nav: no hover fill, the label turns fg under the pointer.
              className={`h-8 px-2.5 flex items-center gap-2 rounded-lg text-xs font-medium text-left ${
                on ? "bg-accent text-on-accent" : "text-fg-secondary hover:text-fg"
              }`}
            >
              <Icon name={p.icon} className="text-[16px]" />
              {p.label}
              {dot && <span className={`ml-auto w-1.5 h-1.5 rounded-full ${on ? "bg-on-accent" : "bg-accent"}`} aria-label="New" />}
            </button>
          );
        })}
      </nav>
      <main
        ref={scrollRef}
        className="flex-1 min-w-0 overflow-y-auto bg-content"
        onScroll={onScroll}
        onWheel={releaseJumpLock}
        onKeyDown={releaseJumpLock}
        onPointerDown={releaseJumpLock}
      >
        <div className="max-w-xl mx-auto px-5 pt-5 pb-8 space-y-6">
          <Section page="files"><FilesSection /></Section>
          <Section page="transfers"><TransfersSection /></Section>
          <Section page="appearance"><AppearanceSection /></Section>
          <Section page="keyboard"><KeyboardSection /></Section>
          <Section page="about"><AboutSection /></Section>
        </div>
      </main>
    </div>
  );
}

/** A section of the page: its heading at the Section rank, then its groups. */
function Section({ page, children }: { page: Page; children: ReactNode }) {
  const label = PAGES.find((p) => p.key === page)!.label;
  return (
    <section id={`settings-${page}`} className="scroll-mt-5">
      <h2 className="mb-2 px-1 text-sm font-semibold text-fg">{label}</h2>
      {children}
    </section>
  );
}
