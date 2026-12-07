import { PanelResizeHandle } from "react-resizable-panels";

/* Resize handles between the sidebar, the panes and the bottom panel: a 1px
   line with the resize pointer and no hover colour (STYLEGUIDE.md › Levels,
   as NovaPad's). react-resizable-panels keeps a few pixels of grab area
   round it (hitAreaMargins). */

export function VHandle() {
  return <PanelResizeHandle className="w-px shrink-0 bg-line" style={{ cursor: "col-resize" }} />;
}

export function HHandle() {
  return <PanelResizeHandle className="h-px shrink-0 bg-line" style={{ cursor: "row-resize" }} />;
}
