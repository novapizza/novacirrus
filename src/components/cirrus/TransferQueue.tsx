import { memo } from "react";
import { Icon, type IconName } from "@/components/nova/Icon";
import {
  BUTTON,
  ICON_BUTTON,
  BARE_ROW_BUTTON,
  BARE_ROW_DANGER_BUTTON,
} from "@/components/nova/button-classes";
import { formatBytes, formatSpeed, formatEta } from "@/lib/cirrus/types";
import {
  useTransfers,
  useQueueControls,
  clearDoneTransfers,
  dismissTransfer,
  cancelTransfer,
  retryTransfer,
  retryAllFailed,
  pauseQueue,
  resumeQueue,
} from "@/lib/cirrus/transfers";
import type { Transfer } from "@/lib/cirrus/types";

/* The Transfers view of the bottom panel (STYLEGUIDE.md › Transfers and
   Log). BottomPanel.tsx lays out the header; this file fills its Transfers
   parts and the list. Rows follow Nova › Dense lists; the empty state is
   NovaFinder's (FileList.tsx › EmptyState). */

function counts(transfers: Transfer[]) {
  const active = transfers.filter((t) => t.status === "active");
  const queued = transfers.filter((t) => t.status === "queued").length;
  const done = transfers.filter((t) => t.status === "done").length;
  const failed = transfers.filter((t) => t.status === "error").length;
  const canceled = transfers.filter((t) => t.status === "canceled").length;
  return { active, queued, done, failed, finished: done + failed + canceled };
}

function aggregate(active: Transfer[]) {
  if (active.length === 0) return 1;
  const totals = active.reduce((s, t) => s + (t.total || 0), 0);
  const transferred = active.reduce((s, t) => s + (t.transferred || 0), 0);
  if (totals === 0) return 0;
  return Math.min(1, transferred / totals);
}

/** The header's left part: the counts, the overall meter, then the speed and
 *  the percentage, all at the Meta rank. */
export function TransferSummary() {
  const transfers = useTransfers();
  const { active, queued, done, failed } = counts(transfers);
  const pct = Math.round(aggregate(active) * 100);
  const speed = active.reduce((s, t) => s + (t.speed || 0), 0);

  return (
    <div className="flex-1 min-w-0 flex items-center gap-3 text-[10px] font-medium text-fg-secondary tabular-nums">
      <span className="shrink-0 whitespace-nowrap">
        {active.length} active
        {queued > 0 && `, ${queued} queued`}, {done} done
        {failed > 0 && (
          <>
            , <span className="text-danger-text">{failed} failed</span>
          </>
        )}
      </span>
      {active.length > 0 && (<>
      <div
        role="progressbar"
        aria-label="Overall transfer progress"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        className="meter flex-1 min-w-12 max-w-80"
      >
        <span className="bg-accent" style={{ width: `${pct}%` }} />
      </div>
      <span className="shrink-0 whitespace-nowrap">
        {active.length > 0 && speed > 0 && `${formatSpeed(speed)}, `}
        {pct}%
      </span>
      </>)}
    </div>
  );
}

/** The header's right part: Pause / Resume, then Retry failed and Clear
 *  finished while they have something to do. */
export function TransferActions() {
  const transfers = useTransfers();
  const { paused } = useQueueControls();
  const { failed, finished } = counts(transfers);

  return (
    <>
      <button
        type="button"
        onClick={() => (paused ? resumeQueue() : pauseQueue())}
        data-tip={paused ? "Resume" : "Pause"}
        aria-label={paused ? "Resume queue" : "Pause queue"}
        className={ICON_BUTTON}
      >
        <Icon name={paused ? "play" : "pause"} className="text-[16px]" />
      </button>
      {failed > 0 && (
        <button type="button" onClick={retryAllFailed} className={BUTTON}>
          Retry failed
        </button>
      )}
      {finished > 0 && (
        <button type="button" onClick={clearDoneTransfers} className={BUTTON}>
          Clear finished
        </button>
      )}
    </>
  );
}

/** The transfer rows, newest first, or the empty state. */
export function TransferList() {
  const transfers = useTransfers();
  if (transfers.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
        <Icon name="transfers" className="text-[24px] text-fg-tertiary" />
        <div className="text-xs font-medium text-fg-secondary">No transfers yet</div>
      </div>
    );
  }
  return (
    <div>
      {transfers.map((t) => (
        <TransferRow key={t.id} t={t} />
      ))}
    </div>
  );
}

const STATUS_ICON: Record<Transfer["status"], { icon: IconName; color: string }> = {
  done: { icon: "check", color: "text-success-text" },
  error: { icon: "error", color: "text-danger-text" },
  queued: { icon: "clock", color: "text-fg-tertiary" },
  canceled: { icon: "ban", color: "text-fg-tertiary" },
  active: { icon: "up", color: "text-fg-secondary" },
};

const STATUS_NAME: Record<Transfer["status"], string> = {
  done: "Done",
  error: "Failed",
  queued: "Queued",
  canceled: "Canceled",
  active: "Running",
};

const METER_FILL: Partial<Record<Transfer["status"], string>> = {
  active: "bg-accent",
  done: "bg-success-text",
  error: "bg-danger-text",
};

/* Columns line up row to row: status icon, name, meter, percentage, speed,
   the two action slots (Cancel or Retry, then Remove). */
const ROW_GRID =
  "grid grid-cols-[14px_minmax(0,1fr)_140px_28px_150px_52px] items-center gap-3";

const TransferRow = memo(function TransferRow({ t }: { t: Transfer }) {
  const isQueued = t.status === "queued";
  const isActive = t.status === "active";
  const isDone = t.status === "done";
  const isError = t.status === "error";
  const isCanceled = t.status === "canceled";
  const progress = isDone ? 1 : t.total > 0 ? Math.min(1, t.transferred / t.total) : 0;
  const pct = Math.round(progress * 100);
  const remaining = Math.max(0, t.total - t.transferred);
  const eta = isActive && t.speed && t.speed > 0 ? remaining / t.speed : Infinity;
  const status = STATUS_ICON[t.status];
  const statusIcon: IconName = isActive ? (t.direction === "up" ? "up" : "down") : status.icon;
  const meterFill = METER_FILL[t.status];
  // The error's remediation goes in the row's tooltip (the raw detail when
  // there's no remediation), never after the summary.
  const errorTip = isError ? (t.error?.remediation ?? t.error?.detail ?? undefined) : undefined;

  return (
    <div
      data-tip={errorTip}
      className={`group ${ROW_GRID} h-10 px-2.5 border-b border-line-subtle bg-clip-padding hover:bg-hover-overlay has-[button:hover]:bg-transparent`}
    >
      <Icon
        name={statusIcon}
        title={STATUS_NAME[t.status]}
        className={`text-[14px] ${status.color}`}
      />

      <div className="min-w-0">
        <div className="truncate text-[11px] font-medium text-fg">{t.name}</div>
        <div
          className={`truncate text-[10px] font-medium tabular-nums ${
            isError ? "text-danger-text" : "text-fg-secondary"
          }`}
        >
          {isError
            ? (t.error?.summary ?? "Transfer failed")
            : isCanceled
              ? "Canceled"
              : isQueued
                ? "Waiting…"
                : `${formatBytes(isDone ? t.total : t.transferred)} of ${formatBytes(t.total)}`}
        </div>
      </div>

      {meterFill ? (
        <div
          role="progressbar"
          aria-label={`${t.name} progress`}
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          className="meter"
        >
          <span className={meterFill} style={{ width: `${pct}%` }} />
        </div>
      ) : (
        <div />
      )}

      <div className="text-right text-[10px] font-medium text-fg-secondary tabular-nums">
        {meterFill ? `${pct}%` : ""}
      </div>

      <div className="truncate text-[10px] font-medium text-fg-secondary tabular-nums">
        {isActive && t.speed && t.speed > 0
          ? `${formatSpeed(t.speed)}${isFinite(eta) ? `, ${formatEta(eta)} left` : ""}`
          : isDone
            ? formatBytes(t.total)
            : ""}
      </div>

      <div className="flex items-center justify-end gap-1 invisible group-hover:visible">
        {isActive || isQueued ? (
          <button
            type="button"
            onClick={() => cancelTransfer(t.id)}
            data-tip="Cancel"
            aria-label={`Cancel ${t.name}`}
            className={BARE_ROW_BUTTON}
          >
            <Icon name="close" className="text-[14px]" />
          </button>
        ) : isError || isCanceled ? (
          <button
            type="button"
            onClick={() => retryTransfer(t.id)}
            data-tip="Retry"
            aria-label={`Retry ${t.name}`}
            className={BARE_ROW_BUTTON}
          >
            <Icon name="retry" className="text-[14px]" />
          </button>
        ) : (
          <span className="w-6 h-6" />
        )}
        {isDone || isError || isCanceled ? (
          <button
            type="button"
            onClick={() => dismissTransfer(t.id)}
            data-tip="Remove"
            aria-label={`Remove ${t.name} from the list`}
            className={BARE_ROW_DANGER_BUTTON}
          >
            <Icon name="trash" className="text-[14px]" />
          </button>
        ) : (
          <span className="w-6 h-6" />
        )}
      </div>
    </div>
  );
});
