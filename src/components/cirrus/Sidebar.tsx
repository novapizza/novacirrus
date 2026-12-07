import { type Connection, KIND_LABEL } from "@/lib/cirrus/types";
import { Icon } from "@/components/nova/Icon";
import { MessageBox } from "@/components/nova/MessageBox";
import { BUTTON } from "@/components/nova/button-classes";
import { errText } from "@/lib/cirrus/errors";

/* The connection sidebar (STYLEGUIDE.md › Sidebar). Nova has no sidebar, so
   it copies the Settings nav column, as NovaFinder's does
   (NovaFinder/src/renderer/components/Sidebar/Sidebar.tsx): bg-toolbar with
   a line edge at its right (the resize handle draws it), 32px rows, the current place (the connected
   connection) bg-accent, a selected one the inset selection ring. */

const ROW = "group/row relative flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium";
const ROW_CONNECTED = "bg-accent text-on-accent";
const ROW_IDLE = "text-fg-secondary hover:bg-toolbar-hover hover:text-fg";
/** The selected (highlighted, not connected) row: Nova's inset selection ring. */
/** A row's own action (NovaFinder's sidebar ROW_ACTION): a bare 24px button,
 *  no fill (the row under it already has its hover fill), the icon fg under
 *  the pointer; Delete's turns danger-text. */
const ROW_ACTION = "inline-flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md text-fg-secondary hover:text-fg";
const ROW_ACTION_DANGER = "inline-flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md text-fg-secondary hover:text-danger-text";
/** A row action on the connected (accent) row: white, no fill, like
 *  NovaFinder's Empty Trash on its selected row. */
const ROW_ACTION_ON_ACCENT = "inline-flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md text-on-accent";
const ROW_SELECTED = "ring-inset ring-accent ring-[length:var(--selection-ring)]";

type Props = {
  connections: Connection[];
  /** The connection that is connected (drives the Remote pane). */
  connectedId: string | null;
  /** The highlighted connection (single click): no network. */
  selectedId: string | null;
  /** The connection whose handshake is running. */
  connectingId: string | null;
  onSelect: (c: Connection) => void;
  /** A click on the sidebar's free space: nothing stays selected. */
  onClearSelection: () => void;
  /** Double click, or the menu's Connect. */
  onConnect: (c: Connection) => void;
  onContextMenu: (c: Connection, x: number, y: number) => void;
  onNewConnection: () => void;
  onEdit: (c: Connection) => void;
  /** Asks first (the caller's confirm dialog). */
  onDelete: (c: Connection) => void;
  /** True while the first list loads; the sidebar stays blank. */
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
};

export function Sidebar(p: Props) {
  const cloud = p.connections.filter((c) => c.caps?.virtualBuckets);
  const servers = p.connections.filter((c) => !c.caps?.virtualBuckets);
  const empty = !p.error && !p.loading && p.connections.length === 0;

  return (
    <aside className="flex h-full w-full flex-col bg-toolbar">
      <div
        className="min-h-0 flex-1 space-y-4 overflow-y-auto p-2.5"
        onMouseDown={(e) => {
          // Free space only: rows, buttons and the error box keep their clicks.
          if (!(e.target as HTMLElement).closest("button, [role='alert'], [data-row]")) p.onClearSelection();
        }}
      >
        {servers.length > 0 && <Group title="Servers" items={servers} {...p} />}
        {cloud.length > 0 && <Group title="Cloud" items={cloud} {...p} />}

        {!!p.error && (
          <div className="space-y-2">
            <MessageBox kind="error" message="Couldn't load connections" detail={errText(p.error)} />
            {p.onRetry && (
              <button type="button" onClick={p.onRetry} className={BUTTON}>
                <Icon name="refresh" className="text-[16px]" />
                Retry
              </button>
            )}
          </div>
        )}

        {empty && (
          <div className="flex flex-col items-center gap-2 px-2 py-6 text-center">
            <Icon name="server" className="text-[24px] text-fg-tertiary" />
            <p className="text-xs font-medium text-fg-secondary">No connections yet</p>
          </div>
        )}

        {!p.loading && (
          <button type="button" onClick={p.onNewConnection} className={BUTTON}>
            <Icon name="plus" className="text-[16px]" />
            New connection
          </button>
        )}
      </div>
    </aside>
  );
}

function Group({ title, items, ...p }: Props & { title: string; items: Connection[] }) {
  return (
    <div>
      <p className="mb-1.5 px-1 text-xs font-medium text-fg-secondary">{title}</p>
      <div className="flex flex-col gap-1">
        {items.map((c) => {
          const connected = c.id === p.connectedId;
          const selected = !connected && c.id === p.selectedId;
          const connecting = c.id === p.connectingId;
          return (
            // A row of places; its own actions, Edit and Delete, sit at the
            // right as bare 24px buttons, shown while the row is under the
            // pointer (NovaFinder's sidebar row actions).
            <div
              key={c.id}
              data-row
              className={`${ROW} ${connected ? ROW_CONNECTED : ROW_IDLE} ${selected ? ROW_SELECTED : ""}`}
            >
              <button
                type="button"
                onClick={() => p.onSelect(c)}
                onDoubleClick={() => p.onConnect(c)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  p.onContextMenu(c, e.clientX, e.clientY);
                }}
                aria-current={connected ? "true" : undefined}
                aria-label={`${c.name}, ${KIND_LABEL[c.kind]}${connected ? ", connected" : ""}`}
                className="absolute inset-0 rounded-lg"
              />
              {/* The connection's colour: a content colour, the user's label
                  (STYLEGUIDE.md › Extra colours), NovaFinder's tag dot. */}
              <span className="pointer-events-none h-3.5 w-3.5 flex-shrink-0 rounded-full ring-1 ring-inset ring-line" style={{ backgroundColor: c.color }} />
              <span className="pointer-events-none min-w-0 flex-1 truncate">{c.name}</span>
              {connecting ? (
                <Icon name="spinner" className={`pointer-events-none animate-spin text-[16px] ${connected ? "text-on-accent" : "text-fg-secondary"}`} />
              ) : (
                <span className={`pointer-events-none flex-shrink-0 text-[10px] font-medium group-hover/row:hidden ${connected ? "text-on-accent" : "text-fg-tertiary"}`}>{KIND_LABEL[c.kind]}</span>
              )}
              <span className={`relative -mr-1.5 hidden items-center gap-0.5 group-hover/row:flex ${connecting ? "!hidden" : ""}`}>
                <button
                  type="button"
                  onClick={() => p.onEdit(c)}
                  className={connected ? ROW_ACTION_ON_ACCENT : ROW_ACTION}
                  data-tip="Edit"
                  aria-label={`Edit ${c.name}`}
                >
                  <Icon name="rename" className="text-[14px]" />
                </button>
                <button
                  type="button"
                  onClick={() => p.onDelete(c)}
                  className={connected ? ROW_ACTION_ON_ACCENT : ROW_ACTION_DANGER}
                  data-tip="Delete"
                  aria-label={`Delete ${c.name}`}
                >
                  <Icon name="trash" className="text-[14px]" />
                </button>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
