import { useMemo } from "react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Icon } from "@/components/nova/Icon";
import { ICON_BUTTON } from "@/components/nova/button-classes";
import { Select } from "@/components/nova/SettingsRows";
import { useLogs, clearLogs, LEVEL_RANK } from "@/lib/cirrus/logs";
import { toast } from "@/lib/cirrus/toast";
import type { LogEntry, LogLevel, StatusCode } from "@/lib/cirrus/types";

/* The Log view of the bottom panel (STYLEGUIDE.md › Transfers and Log).
   BottomPanel.tsx lays out the header and keeps the filter; this file fills
   the Log parts of the header and the list. Lines use the system mono (see
   STYLEGUIDE.md › Differs) so times, levels and codes line up. */

export const ALL_PHASES = "all";

export type LogFilter = { minLevel: LogLevel; phase: string };

export const DEFAULT_LOG_FILTER: LogFilter = { minLevel: "info", phase: ALL_PHASES };

const LEVEL_OPTIONS: { value: LogLevel; label: string }[] = [
  { value: "debug", label: "All levels" },
  { value: "info", label: "Info and up" },
  { value: "warn", label: "Warnings and up" },
  { value: "error", label: "Errors only" },
];

const LEVEL_COLOR: Record<LogLevel, string> = {
  error: "text-danger-text",
  warn: "text-warning-text",
  info: "text-fg-secondary",
  debug: "text-fg-tertiary",
};

const LEVEL_TAG: Record<LogLevel, string> = {
  error: "ERR",
  warn: "WRN",
  info: "INF",
  debug: "DBG",
};

function codeLabel(c: StatusCode): string {
  const proto = c.proto === "http" ? "HTTP" : c.proto.toUpperCase();
  return `${proto} ${c.value}`;
}

/** 24-hour HH:MM:SS (Nova › Type). */
function clock(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** "[auth] [HTTP 403] [Production Web]", the parts a line has. */
function tags(l: LogEntry): string {
  return [
    l.phase ? `[${l.phase}]` : null,
    l.code ? `[${codeLabel(l.code)}]` : null,
    l.connection ? `[${l.connection}]` : null,
  ]
    .filter(Boolean)
    .join(" ");
}

/** One plain-text log line for the clipboard, as a row shows it. */
function formatLogLine(l: LogEntry): string {
  return [clock(l.ts), LEVEL_TAG[l.level], tags(l), l.message].filter(Boolean).join(" ");
}

/** The lines the filter lets through, newest first. */
function useFilteredLogs(filter: LogFilter) {
  const logs = useLogs();
  const filtered = useMemo(
    () =>
      logs
        .filter((l) => LEVEL_RANK[l.level] >= LEVEL_RANK[filter.minLevel])
        .filter((l) => filter.phase === ALL_PHASES || l.phase === filter.phase)
        .reverse(),
    [logs, filter.minLevel, filter.phase],
  );
  return { logs, filtered };
}

/** Keeps the log listener running while the Log view is closed, so lines
 *  logged before it opens are there. Renders nothing. */
export function LogListener() {
  useLogs();
  return null;
}

/** The header's left part in the Log view: the phase and level selects. */
export function LogFilters({
  filter,
  onChange,
}: {
  filter: LogFilter;
  onChange: (next: LogFilter) => void;
}) {
  const logs = useLogs();
  // Phases present in the buffer, so a new phase (tls, passive) shows up
  // here with no UI change.
  const phases = useMemo(() => {
    const set = new Set<string>();
    for (const l of logs) if (l.phase) set.add(l.phase);
    if (filter.phase !== ALL_PHASES) set.add(filter.phase);
    return Array.from(set).sort();
  }, [logs, filter.phase]);

  return (
    <div className="flex-1 min-w-0 flex items-center gap-3">
      <Select<string>
        label="Phase"
        value={filter.phase}
        onChange={(phase) => onChange({ ...filter, phase })}
        options={[
          { value: ALL_PHASES, label: "All phases" },
          ...phases.map((p) => ({ value: p, label: p })),
        ]}
      />
      <Select<LogLevel>
        label="Level"
        value={filter.minLevel}
        onChange={(minLevel) => onChange({ ...filter, minLevel })}
        options={LEVEL_OPTIONS}
      />
    </div>
  );
}

/** The header's right part in the Log view: Copy (the lines the filter
 *  shows, oldest first) and Clear. */
export function LogActions({ filter }: { filter: LogFilter }) {
  const { logs, filtered } = useFilteredLogs(filter);

  const copyLogs = async () => {
    if (filtered.length === 0) return;
    const text = filtered.slice().reverse().map(formatLogLine).join("\n");
    try {
      await writeText(text);
      const n = filtered.length;
      toast.success(`Log copied (${n} ${n === 1 ? "line" : "lines"})`);
    } catch (e) {
      toast.error("Couldn't copy log", e);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={copyLogs}
        disabled={filtered.length === 0}
        data-tip="Copy"
        aria-label="Copy the lines shown"
        className={ICON_BUTTON}
      >
        <Icon name="copy" className="text-[16px]" />
      </button>
      <button
        type="button"
        onClick={clearLogs}
        disabled={logs.length === 0}
        data-tip="Clear"
        aria-label="Clear log"
        className={ICON_BUTTON}
      >
        <Icon name="trash" className="text-[16px]" />
      </button>
    </>
  );
}

/** The log lines, newest first, or the empty state. */
export function LogList({ filter }: { filter: LogFilter }) {
  const { filtered } = useFilteredLogs(filter);
  if (filtered.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
        <Icon name="bug" className="text-[24px] text-fg-tertiary" />
        <div className="text-xs font-medium text-fg-secondary">No log entries at this level</div>
      </div>
    );
  }
  return (
    <div className="py-1 font-mono text-[11px] font-medium leading-4">
      {filtered.map((l) => (
        <LogRow key={l.id} l={l} />
      ))}
    </div>
  );
}

function LogRow({ l }: { l: LogEntry }) {
  const t = tags(l);
  // One line is 24px; a long message wraps instead of being cut, since the
  // row has no tooltip to show the rest.
  return (
    <div className="min-h-6 px-2.5 py-1 flex items-start gap-2">
      <span className="shrink-0 tabular-nums text-fg-tertiary">{clock(l.ts)}</span>
      <span className={`shrink-0 ${LEVEL_COLOR[l.level]}`}>{LEVEL_TAG[l.level]}</span>
      <span className="min-w-0 break-words text-fg-secondary">
        {t && <span className="text-fg-tertiary">{t} </span>}
        {l.message}
      </span>
    </div>
  );
}
