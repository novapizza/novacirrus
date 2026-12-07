import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { tipKey } from "@/lib/cirrus/shortcuts";
import { useVirtualizer } from "@tanstack/react-virtual";
import { type FileNode, formatBytes } from "@/lib/cirrus/types";
import { Icon, type IconName } from "@/components/nova/Icon";
import { BUTTON, ICON_BUTTON } from "@/components/nova/button-classes";
import { ContextMenu, type MenuItem } from "./ContextMenu";

/* A file pane (app guide › File panes), built like NovaFinder's List view:
   the pane bar (name, path box, Up, extra buttons, the transfer button),
   the column header, the rows, the status bar. Path box from NovaFinder's
   Toolbar.tsx PathField, header from FileList.tsx, rows from FileRow.tsx,
   status bar from StatusBar.tsx. */

export type SortKey = "name" | "size" | "modified";
export type SortDir = "asc" | "desc";

type Props = {
  side: "local" | "remote";
  /** Pane name before the path box: "Local", or the connection's name. */
  name: string;
  /** Tooltip on the name (the kind and address, "SFTP deploy@example.com"). */
  nameTip?: string;
  /** The folder as segments; a click on one calls `onNavigate`. */
  path: string[];
  /** Shown in the path box instead of the segments: "Buckets", or
   *  "Results for “term”" with "3 matches" as `detail` (Meta rank). */
  pathLabel?: { text: string; detail?: string };
  onNavigate?: (segment: string, index: number) => void;
  /** Up (⌘↑). Without it the button doesn't show. */
  onUp?: () => void;
  /** Up is disabled when false (at the top). Default true. */
  canUp?: boolean;
  /** Extra buttons between Up and the transfer button (Remote's New folder). */
  actions?: ReactNode;
  files: FileNode[];
  loading?: boolean;
  focused?: boolean;
  onFocus?: () => void;
  onOpenFolder?: (folderName: string) => void;
  /** Called when an item is "activated" (double-click or Enter). */
  onActivate?: (file: FileNode) => void;
  /** The transfer action (Upload on Local, Download on Remote): the pane
   *  bar's button, the menu's row. */
  onAction?: (files: FileNode[]) => void;
  /** Disables the transfer button even with a selection (no connection). */
  actionDisabled?: boolean;
  onDelete?: (files: FileNode[]) => void;
  onCopyPath?: (file: FileNode) => void;
  /** Rename a single entry in place. */
  onRename?: (file: FileNode) => void;
  /** Server-side duplicate of a single entry (gated by `canDuplicate`). */
  onDuplicate?: (file: FileNode) => void;
  canDuplicate?: boolean;
  /** Empty state: a 24px icon over a caption. Default: folder, "Empty folder". */
  empty?: { icon: IconName; text: string };
};

/** Name, Size, Modified. Shared by the header and the rows. */
const GRID = "grid grid-cols-[minmax(0,1fr)_72px_112px] items-center gap-3 px-2.5";
const DEFAULT_EMPTY: { icon: IconName; text: string } = { icon: "folder", text: "Empty folder" };
/** Nova's short delay: a load quicker than this shows nothing. */
const WAIT_DELAY = 200;

export function FilePane({
  side,
  name,
  nameTip,
  path,
  pathLabel,
  onNavigate,
  onUp,
  canUp = true,
  actions,
  files,
  loading,
  focused,
  onFocus,
  onOpenFolder,
  onActivate,
  onAction,
  actionDisabled,
  onDelete,
  onCopyPath,
  onRename,
  onDuplicate,
  canDuplicate,
  empty,
}: Props) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; file: FileNode } | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const listRef = useRef<HTMLDivElement | null>(null);
  const waiting = useDelayed(!!loading, WAIT_DELAY);

  // Clear selection and scroll back to the top when navigating elsewhere.
  useEffect(() => {
    setSelected(new Set());
    setAnchor(null);
    listRef.current?.scrollTo({ top: 0 });
  }, [path.join("/"), side]);

  const sorted = useMemo(() => sortFiles(files, sortKey, sortDir), [files, sortKey, sortDir]);
  const indexOf = useCallback(
    (name: string) => sorted.findIndex((f) => f.name === name),
    [sorted],
  );

  const virtualizer = useVirtualizer({
    count: sorted.length,
    getScrollElement: () => listRef.current,
    estimateSize: () => 28,
    overscan: 12,
  });

  const selectedFiles = useMemo(
    () => sorted.filter((f) => selected.has(f.name)),
    [sorted, selected],
  );
  const selectedBytes = useMemo(
    () => selectedFiles.reduce((n, f) => n + (f.kind === "file" ? (f.size ?? 0) : 0), 0),
    [selectedFiles],
  );

  const click = (f: FileNode, e: React.MouseEvent) => {
    onFocus?.();
    if (e.shiftKey && anchor) {
      const a = indexOf(anchor);
      const b = indexOf(f.name);
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        const next = new Set<string>();
        for (let i = lo; i <= hi; i++) next.add(sorted[i].name);
        setSelected(next);
        return;
      }
    }
    if (e.metaKey || e.ctrlKey) {
      const next = new Set(selected);
      if (next.has(f.name)) next.delete(f.name);
      else next.add(f.name);
      setSelected(next);
      setAnchor(f.name);
      return;
    }
    setSelected(new Set([f.name]));
    setAnchor(f.name);
  };

  const moveTo = (idx: number, extend: boolean) => {
    const target = sorted[Math.max(0, Math.min(idx, sorted.length - 1))];
    if (!target) return;
    setAnchor(target.name);
    if (extend) setSelected((s) => new Set([...s, target.name]));
    else setSelected(new Set([target.name]));
    virtualizer.scrollToIndex(indexOf(target.name), { align: "auto" });
  };

  const onRowKeyDown = (e: React.KeyboardEvent) => {
    // Enter and Space on a pane bar button belong to the button.
    if ((e.key === "Enter" || e.key === " ") && (e.target as HTMLElement).closest("button")) return;
    if (sorted.length === 0) return;
    const curName = anchor && selected.has(anchor) ? anchor : sorted[0]?.name;
    const idx = curName ? indexOf(curName) : -1;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      moveTo(idx + 1, e.shiftKey);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      moveTo(idx - 1, e.shiftKey);
    } else if (e.key === "Home") {
      e.preventDefault();
      moveTo(0, e.shiftKey);
    } else if (e.key === "End") {
      e.preventDefault();
      moveTo(sorted.length - 1, e.shiftKey);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const current =
        sorted.find((f) => selected.has(f.name)) ??
        (anchor ? sorted.find((f) => f.name === anchor) : null);
      if (current) {
        if (current.kind === "folder") onOpenFolder?.(current.name);
        else onActivate?.(current);
      }
    } else if (e.key === "a" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      setSelected(new Set(sorted.map((f) => f.name)));
    } else if ((e.key === "Backspace" && (e.metaKey || e.ctrlKey)) || e.key === "Delete") {
      if (onDelete && selectedFiles.length > 0) {
        e.preventDefault();
        onDelete(selectedFiles);
      }
    }
  };

  const transferIcon: IconName = side === "local" ? "upload" : "download";
  const transferLabel = side === "local" ? "Upload" : "Download";

  const buildMenu = (f: FileNode): MenuItem[] => {
    const multiple = selectedFiles.length > 1 && selected.has(f.name);
    const targets = multiple ? selectedFiles : [f];
    const items: MenuItem[] = [];
    if (f.kind === "folder" && !multiple) {
      items.push({
        type: "item",
        label: "Open",
        icon: "folder_open",
        onClick: () => onOpenFolder?.(f.name),
        shortcut: "↵",
      });
      if (side === "local") {
        items.push({ type: "item", label: "Upload", icon: "upload", onClick: () => onAction?.([f]) });
      }
    } else {
      items.push({
        type: "item",
        label: multiple ? `${transferLabel} ${targets.length} items` : transferLabel,
        icon: transferIcon,
        onClick: () => onAction?.(targets),
        shortcut: "↵",
      });
    }
    if (onRename && !multiple) {
      items.push({ type: "item", label: "Rename", icon: "rename", onClick: () => onRename(f) });
    }
    if (onDuplicate && canDuplicate && !multiple) {
      items.push({ type: "item", label: "Duplicate", icon: "duplicate", onClick: () => onDuplicate(f) });
    }
    if (onCopyPath && !multiple) {
      items.push({ type: "item", label: "Copy path", icon: "copy", onClick: () => onCopyPath(f) });
    }
    if (onDelete) {
      items.push({ type: "separator" });
      items.push({
        type: "item",
        label: multiple ? `Delete ${targets.length} items` : "Delete",
        icon: "trash",
        onClick: () => onDelete(targets),
        danger: true,
        shortcut: "⌘⌫",
      });
    }
    return items;
  };

  const onSort = (k: SortKey) => {
    if (k === sortKey) setSortDir(sortDir === "asc" ? "desc" : "asc");
    else {
      setSortKey(k);
      setSortDir("asc");
    }
  };

  const emptyState = empty ?? DEFAULT_EMPTY;
  const count = sorted.length;

  return (
    <div
      tabIndex={0}
      role="group"
      aria-label={`${name} pane`}
      onFocus={() => onFocus?.()}
      onClick={() => onFocus?.()}
      onKeyDown={onRowKeyDown}
      className="flex h-full min-w-0 flex-1 flex-col bg-content outline-none focus-visible:outline-none"
    >
      {/* Pane bar: 52px plus its edge, toolbar fill. */}
      <div className="flex h-[53px] shrink-0 items-center gap-3 bg-toolbar px-2.5 pb-px edge-b">
        <span
          data-tip={nameTip}
          aria-label={nameTip ? `${name}, ${nameTip}` : undefined}
          className={`max-w-40 shrink-0 truncate text-xs font-semibold ${focused ? "text-fg" : "text-fg-tertiary"}`}
        >
          {name}
        </span>
        <PathBox path={path} label={pathLabel} onNavigate={onNavigate} name={name} />
        <div className="flex shrink-0 items-center gap-3">
          {onUp && (
            <button
              onClick={onUp}
              disabled={!canUp}
              data-tip={`Up (${tipKey("parentFolder")})`}
              aria-label="Up"
              className={ICON_BUTTON}
            >
              <Icon name="up" className="text-[16px]" />
            </button>
          )}
          {actions}
          {onAction && (
            <button
              onClick={() => selectedFiles.length > 0 && onAction(selectedFiles)}
              disabled={selectedFiles.length === 0 || actionDisabled}
              className={BUTTON}
            >
              <Icon name={transferIcon} className="text-[16px]" />
              {transferLabel}
            </button>
          )}
        </div>
      </div>

      {/* Column header: toolbar fill, Meta rank, a line edge under it. It
          sits outside the scroller, so it stays put while the rows scroll. */}
      <div className={`${GRID} h-7 shrink-0 border-b border-line bg-toolbar text-[10px] font-medium text-fg-secondary`}>
        <ColHeader k="name" sortKey={sortKey} sortDir={sortDir} onSort={onSort}>
          Name
        </ColHeader>
        <ColHeader k="size" align="right" sortKey={sortKey} sortDir={sortDir} onSort={onSort}>
          Size
        </ColHeader>
        <ColHeader k="modified" sortKey={sortKey} sortDir={sortDir} onSort={onSort}>
          Modified
        </ColHeader>
      </div>

      <div
        ref={listRef}
        role="listbox"
        aria-label={`${name} files`}
        aria-multiselectable="true"
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {count === 0 && loading && waiting && (
          <div className="flex h-full items-center justify-center gap-2 px-6">
            <Icon name="spinner" className="animate-spin text-[16px] text-fg-secondary" />
            <span className="text-xs font-medium text-fg-secondary">Loading…</span>
          </div>
        )}
        {count === 0 && !loading && (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
            <Icon name={emptyState.icon} className="text-[24px] text-fg-tertiary" />
            <span className="text-xs font-medium text-fg-secondary">{emptyState.text}</span>
          </div>
        )}
        {count > 0 && (
          <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((vi) => {
              const f = sorted[vi.index];
              const isSelected = selected.has(f.name);
              // Focused pane: the accent fill (app guide › Differs). The
              // other pane: the inset selection ring.
              const look = isSelected
                ? focused
                  ? "bg-accent text-on-accent"
                  : "hover-overlay hover-overlay-square ring-(length:--selection-ring) ring-inset ring-accent"
                : "hover-overlay hover-overlay-square";
              const detail = isSelected && focused ? "" : "text-fg-secondary";
              return (
                // The positioned wrapper holds the row: .hover-overlay sets
                // position: relative, which would undo `absolute` here.
                <div
                  key={f.name}
                  data-index={vi.index}
                  ref={virtualizer.measureElement}
                  className="absolute left-0 top-0 w-full"
                  style={{ transform: `translateY(${vi.start}px)` }}
                >
                  <div
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => click(f, e)}
                    onDoubleClick={() => {
                      if (f.kind === "folder") onOpenFolder?.(f.name);
                      else onActivate?.(f);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (!selected.has(f.name)) {
                        setSelected(new Set([f.name]));
                        setAnchor(f.name);
                      }
                      onFocus?.();
                      setMenu({ x: e.clientX, y: e.clientY, file: f });
                    }}
                    className={`${GRID} h-7 text-[11px] font-medium ${look}`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Icon name={fileIcon(f)} className={`text-[16px] ${detail}`} />
                      <span className={`truncate ${isSelected && focused ? "" : "text-fg"}`}>{f.name}</span>
                    </span>
                    <span className={`truncate text-right tabular-nums ${detail}`}>
                      {f.kind === "folder" ? "" : formatBytes(f.size ?? 0)}
                    </span>
                    <span className={`truncate tabular-nums ${detail}`}>{formatDate(f.modifiedAt)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Status bar: 23px plus its edge, toolbar fill, Meta rank. */}
      <div
        aria-live="polite"
        className="flex h-6 shrink-0 items-center bg-toolbar px-2.5 pt-px text-[10px] font-medium text-fg-secondary tabular-nums edge-t"
      >
        {count} {count === 1 ? "item" : "items"}
        {selectedFiles.length > 0 &&
          `, ${selectedFiles.length} selected${selectedBytes > 0 ? ` (${formatBytes(selectedBytes)})` : ""}`}
      </div>

      <ContextMenu
        open={!!menu}
        x={menu?.x ?? 0}
        y={menu?.y ?? 0}
        items={menu ? buildMenu(menu.file) : []}
        onClose={() => setMenu(null)}
      />
    </div>
  );
}

/** The path box: NovaFinder's path field at rest (Toolbar.tsx PathField).
 *  Segments at the Control rank, the last in fg, a 14px chevron between.
 *  Earlier folders give up their width first, and past four the first ones
 *  fold into "…", so a long path loses its left end. */
function PathBox({
  path,
  label,
  onNavigate,
  name,
}: {
  path: string[];
  label?: { text: string; detail?: string };
  onNavigate?: (segment: string, index: number) => void;
  name: string;
}) {
  const BOX =
    "flex h-8 min-w-0 flex-1 items-center gap-1 overflow-hidden rounded-lg border border-line bg-elevated px-2.5 text-xs font-medium text-fg-secondary";

  if (label) {
    return (
      <div className={BOX}>
        <span className="truncate text-fg">{label.text}</span>
        {label.detail && (
          <span className="ml-1 shrink-0 text-[10px] font-medium text-fg-secondary tabular-nums">
            {label.detail}
          </span>
        )}
      </div>
    );
  }

  const MAX_SEGMENTS = 4;
  const hidden = Math.max(0, path.length - MAX_SEGMENTS);
  const visible = hidden > 0 ? path.slice(hidden) : path;

  return (
    <nav aria-label={`${name} path`} className={BOX}>
      {hidden > 0 && (
        <>
          <button
            onClick={() => onNavigate?.(path[hidden - 1], hidden - 1)}
            data-tip={path.slice(0, hidden).join(" / ")}
            aria-label={path[hidden - 1]}
            className="shrink-0 hover:text-fg"
          >
            …
          </button>
          <Icon name="chevron_right" className="text-[14px] text-fg-tertiary" />
        </>
      )}
      {visible.map((seg, i) => {
        const abs = hidden + i;
        const last = abs === path.length - 1;
        return (
          <span
            key={abs}
            className={`flex min-w-0 items-center gap-1 ${last ? "" : "shrink-[100] overflow-hidden"}`}
          >
            <button
              onClick={() => onNavigate?.(seg, abs)}
              className={`max-w-[160px] truncate ${last ? "text-fg" : "hover:text-fg"}`}
            >
              {seg}
            </button>
            {!last && <Icon name="chevron_right" className="text-[14px] text-fg-tertiary" />}
          </span>
        );
      })}
    </nav>
  );
}

function ColHeader({
  k,
  sortKey,
  sortDir,
  onSort,
  align,
  children,
}: {
  k: SortKey;
  sortKey: SortKey;
  sortDir: SortDir;
  onSort: (k: SortKey) => void;
  align?: "right";
  children: ReactNode;
}) {
  const active = sortKey === k;
  const chevron = active ? (
    <Icon name={sortDir === "asc" ? "chevron_up" : "chevron_down"} className="text-[14px]" />
  ) : null;
  return (
    <button
      onClick={() => onSort(k)}
      aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : undefined}
      aria-label={`Sort by ${k}`}
      className={`flex min-w-0 items-center gap-0.5 truncate ${
        active ? "text-fg" : "hover:text-fg"
      } ${align === "right" ? "justify-end" : ""}`}
    >
      {align === "right" && chevron}
      {children}
      {align !== "right" && chevron}
    </button>
  );
}

/** True once `on` has held for `ms`; false again as soon as it drops. */
function useDelayed(on: boolean, ms: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) {
      setLate(false);
      return;
    }
    const t = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(t);
  }, [on, ms]);
  return late;
}

/** `YYYY-MM-DD HH:MM`, 24-hour, local time (Nova › Type). Empty when unknown. */
function formatDate(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function sortFiles(files: FileNode[], key: SortKey, dir: SortDir): FileNode[] {
  const mult = dir === "asc" ? 1 : -1;
  const folderFirst = (a: FileNode, b: FileNode) => (a.kind === b.kind ? 0 : a.kind === "folder" ? -1 : 1);
  return [...files].sort((a, b) => {
    const fp = folderFirst(a, b);
    if (fp !== 0) return fp;
    if (key === "size") return ((a.size ?? 0) - (b.size ?? 0)) * mult;
    if (key === "modified") return ((a.modifiedAt ?? 0) - (b.modifiedAt ?? 0)) * mult;
    return a.name.toLowerCase().localeCompare(b.name.toLowerCase()) * mult;
  });
}

const EXT_ICON: Record<string, IconName> = {
  png: "file_image",
  jpg: "file_image",
  jpeg: "file_image",
  ico: "file_image",
  webp: "file_image",
  gif: "file_image",
  svg: "file_image",
  md: "file_text",
  txt: "file_text",
  log: "file_text",
  pdf: "file_type",
  yaml: "file_code",
  yml: "file_code",
  sh: "file_code",
  js: "file_code",
  ts: "file_code",
  tsx: "file_code",
  jsx: "file_code",
  json: "file_code",
  html: "file_code",
  css: "file_code",
  rs: "file_code",
};

function fileIcon(f: FileNode): IconName {
  if (f.kind === "folder") return "folder";
  return EXT_ICON[(f.ext ?? "").toLowerCase()] ?? "file_text";
}
