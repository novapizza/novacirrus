import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useModalEsc } from "@/hooks/use-modal-esc";
import { Icon, type IconName } from "@/components/nova/Icon";
import {
  MENU_BOX,
  MENU_DIVIDER,
  MENU_ROW,
  MENU_ROW_ACTIVE,
  MENU_ROW_DANGER,
} from "@/components/nova/menu-classes";

/* Nova's menu at the pointer (Nova › Callouts and menus), after NovaFinder's
   ContextMenu.tsx: the menu box with no triangle (nothing opened it), 28px
   rows with 16px icons, key hints at the right in fg-tertiary. Kept 8px
   inside the window, flipped to the pointer's other side when there's no
   room. Closes on a pick, a press outside, Esc or a window resize. Up and
   Down move through the rows, Enter picks. */

export type MenuItem =
  | {
      type: "item";
      label: string;
      icon?: IconName;
      onClick: () => void;
      /** A delete: grey at rest, danger-text under the pointer. */
      danger?: boolean;
      disabled?: boolean;
      /** Key hint at the right, e.g. "↵" or "⌘⌫". */
      shortcut?: string;
    }
  | { type: "separator" };

type Props = {
  open: boolean;
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
};

const MARGIN = 8;

export function ContextMenu({ open, x, y, items, onClose }: Props) {
  if (!open) return null;
  return createPortal(<Menu x={x} y={y} items={items} onClose={onClose} />, document.body);
}

function Menu({ x, y, items, onClose }: Omit<Props, "open">) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ left: x, top: y, maxHeight: undefined as number | undefined });
  const [active, setActive] = useState(-1);

  const pickable = useMemo(
    () =>
      items.reduce<number[]>((acc, it, i) => {
        if (it.type === "item" && !it.disabled) acc.push(i);
        return acc;
      }, []),
    [items],
  );

  useModalEsc(true, onClose);

  // Place it before the first paint: at the pointer, flipped to the other
  // side of it when there's no room, then kept 8px inside the window.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxHeight = vh - MARGIN * 2;
    const h = Math.min(el.scrollHeight, maxHeight);
    let left = x + w > vw - MARGIN && x - w >= MARGIN ? x - w : x;
    let top = y + h > vh - MARGIN && y - h >= MARGIN ? y - h : y;
    left = Math.max(MARGIN, Math.min(left, vw - MARGIN - w));
    top = Math.max(MARGIN, Math.min(top, vh - MARGIN - h));
    setPos((p) =>
      p.left === left && p.top === top && p.maxHeight === maxHeight ? p : { left, top, maxHeight },
    );
  }, [x, y, items]);

  // Take the keyboard while open; give focus back to where it was on close,
  // unless something the pick opened (a dialog) has taken it since.
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    const menu = ref.current;
    return () => {
      const now = document.activeElement;
      if (!now || now === document.body || (menu && menu.contains(now))) {
        prev?.focus?.({ preventScroll: true });
      }
    };
  }, []);

  // A press outside or a window resize closes it.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onResize = () => onClose();
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("resize", onResize);
    };
  }, [onClose]);

  const pick = (i: number) => {
    const it = items[i];
    if (!it || it.type !== "item" || it.disabled) return;
    it.onClick();
    onClose();
  };

  const move = (dir: 1 | -1) => {
    if (pickable.length === 0) return;
    const at = pickable.indexOf(active);
    const next =
      at < 0
        ? dir === 1
          ? 0
          : pickable.length - 1
        : (at + dir + pickable.length) % pickable.length;
    setActive(pickable[next]);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    // Keep keys inside the menu: the file pane under it reacts to arrows
    // and Enter too (React events bubble through the portal).
    e.stopPropagation();
    if (e.key === "ArrowDown") {
      e.preventDefault();
      move(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      move(-1);
    } else if (e.key === "Home") {
      e.preventDefault();
      setActive(pickable[0] ?? -1);
    } else if (e.key === "End") {
      e.preventDefault();
      setActive(pickable[pickable.length - 1] ?? -1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (active >= 0) pick(active);
    }
  };

  return (
    <div
      ref={ref}
      role="menu"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos.left, top: pos.top, maxHeight: pos.maxHeight }}
      className={`fixed z-[100] min-w-[220px] overflow-y-auto outline-none ${MENU_BOX}`}
    >
      {items.map((it, i) => {
        if (it.type === "separator") return <div key={i} className={MENU_DIVIDER} />;
        const on = i === active;
        const look = it.danger
          ? `${MENU_ROW_DANGER} ${on ? "bg-elevated-hover text-danger-text" : ""}`
          : `${MENU_ROW} ${on ? MENU_ROW_ACTIVE : ""}`;
        return (
          <button
            key={i}
            role="menuitem"
            disabled={it.disabled}
            onMouseEnter={() => !it.disabled && setActive(i)}
            onMouseLeave={() => setActive((a) => (a === i ? -1 : a))}
            onClick={() => pick(i)}
            className={look}
          >
            {it.icon ? (
              <Icon name={it.icon} className="text-[16px]" />
            ) : (
              <span className="w-4 shrink-0" />
            )}
            <span className="flex-1 truncate">{it.label}</span>
            {it.shortcut && (
              <span className="ml-3 shrink-0 text-[10px] text-fg-tertiary tabular-nums">
                {it.shortcut}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
