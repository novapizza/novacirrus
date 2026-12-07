import { useState } from "react";
import { Icon } from "@/components/nova/Icon";
import { ICON_BUTTON } from "@/components/nova/button-classes";
import { Segmented } from "@/components/nova/Segmented";
import { TransferActions, TransferList, TransferSummary } from "./TransferQueue";
import {
  DEFAULT_LOG_FILTER,
  LogActions,
  LogFilters,
  LogList,
  LogListener,
  type LogFilter,
} from "./DebugLogPanel";

type View = "transfers" | "log";

/**
 * The bottom panel (STYLEGUIDE.md › Transfers and Log), after NovaPad's
 * (PanelHeader.tsx, BottomPanelContainer.tsx): a 53px header with its edge
 * on bg-toolbar, rows on bg-content. "Transfers | Log" picks the view.
 * Collapsed, it shows only the header; the caller sizes the panel to it.
 */
export function BottomPanel({
  collapsed,
  onToggleCollapsed,
}: {
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const [view, setView] = useState<View>("transfers");
  const [filter, setFilter] = useState<LogFilter>(DEFAULT_LOG_FILTER);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-toolbar">
      <LogListener />
      <div
        className={`h-[53px] shrink-0 pb-px px-2.5 flex items-center gap-10 bg-toolbar ${
          collapsed ? "" : "edge-b"
        }`}
      >
        <div className="flex-1 min-w-0 flex items-center gap-3">
          <Segmented<View>
            value={view}
            onChange={setView}
            options={[
              { key: "transfers", label: "Transfers" },
              { key: "log", label: "Log" },
            ]}
          />
          {view === "transfers" ? (
            <TransferSummary />
          ) : (
            <LogFilters filter={filter} onChange={setFilter} />
          )}
        </div>
        <div className="shrink-0 flex items-center gap-3">
          {view === "transfers" ? <TransferActions /> : <LogActions filter={filter} />}
          <button
            type="button"
            onClick={onToggleCollapsed}
            data-tip={collapsed ? "Expand" : "Collapse"}
            aria-label={collapsed ? "Expand panel" : "Collapse panel"}
            aria-expanded={!collapsed}
            className={ICON_BUTTON}
          >
            <Icon name={collapsed ? "chevron_up" : "chevron_down"} className="text-[16px]" />
          </button>
        </div>
      </div>
      {!collapsed && (
        <div className="flex-1 min-h-0 overflow-y-auto bg-content">
          {view === "transfers" ? <TransferList /> : <LogList filter={filter} />}
        </div>
      )}
    </div>
  );
}
