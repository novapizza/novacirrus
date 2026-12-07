import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CalloutArrow, CALLOUT_GAP } from './CalloutArrow'
import { MENU_BOX, PANEL_BOX } from './menu-classes'

/** Room kept between a callout and the window's edge (Nova › Callouts and
 *  menus › Placement). */
const EDGE = 8

/** Something that opens from a control and points at it (Nova › Callouts
 *  and menus): below the control, CALLOUT_GAP from its visible edge, centred
 *  on it, kept 8px inside the window, flipped above when there's no room.
 *  The triangle points at the control. Closes on a press outside (the
 *  control itself excepted: its own click toggles), Esc, or a window
 *  resize. While open, the control shows the on-state strip (the caller
 *  draws it) and no tooltip. */
export function Callout({ anchor, onClose, children, panel, width }: {
  anchor: HTMLElement | null
  onClose: () => void
  children: ReactNode
  /** A panel (10px padding) instead of a menu (4px). */
  panel?: boolean
  width?: number
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number; side: 'top' | 'bottom'; tip: number } | null>(null)

  useLayoutEffect(() => {
    const box = boxRef.current
    if (!box || !anchor) return
    const a = anchor.getBoundingClientRect()
    const { width: w, height: h } = box.getBoundingClientRect()
    const centre = a.left + a.width / 2
    const left = Math.min(Math.max(EDGE, centre - w / 2), window.innerWidth - w - EDGE)
    let top = a.bottom + CALLOUT_GAP
    let side: 'top' | 'bottom' = 'top'
    if (top + h > window.innerHeight - EDGE && a.top - CALLOUT_GAP - h >= EDGE) {
      top = a.top - CALLOUT_GAP - h
      side = 'bottom'
    }
    // The triangle stays inside the box near its ends (its 16px base plus the 8px corner).
    const tip = Math.min(Math.max(16, centre - left), w - 16)
    setPos({ left, top, side, tip })
  }, [anchor, children])

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (boxRef.current?.contains(t) || anchor?.contains(t)) return
      onClose()
    }
    // Esc closes the callout. When focus sits in the anchor (the search
    // field), the field keeps its own Esc too (it clears the search).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (!anchor?.contains(document.activeElement)) e.stopPropagation()
      onClose()
    }
    document.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', onClose)
    }
  }, [anchor, onClose])

  return createPortal(
    <div
      ref={boxRef}
      className={`fixed z-[100] ${panel ? PANEL_BOX : MENU_BOX} [-webkit-app-region:no-drag]`}
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width }}
    >
      {pos && <CalloutArrow side={pos.side} centre={pos.tip} />}
      {children}
    </div>,
    document.body,
  )
}
