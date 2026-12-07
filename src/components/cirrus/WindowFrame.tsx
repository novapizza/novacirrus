import type { ReactNode } from "react";
import { BottomBar } from "@/components/nova/BottomBar";

/** The window's content: everything stacked on `background`, the bottom bar
 *  with the sign-off at the foot (Nova › Window chrome). The system draws
 *  the corners and the outline. */
export function WindowFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-background">
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      <BottomBar />
    </div>
  );
}
