// Copied from Lumia (lumia-app/src/components/MessageBox.tsx), 2026-12-02, for the Nova restyle.
// Comments name Lumia's screens. Change it in both apps.
import { Icon } from './Icon'

/** A message inside a dialog or a panel (STYLEGUIDE › Dialogs), drawn like a
 *  toast of its kind: rounded-lg, a line edge, px-3 py-2, the kind's pale
 *  fill, its 14px icon vertically centred however many lines, the message in
 *  12px medium fg, the reason (a raw error) on a second line in 11px medium
 *  fg-secondary. One definition since 2026-11-27 (the dialogs, the sticker
 *  sidebar and Settings › Wallpapers each drew their own). */
export function MessageBox({ kind, message, detail }: {
  /** `info` and `success`: NovaCirrus additions (the connection dialog's
   *  host key note and test result), drawn like the toasts of those kinds. */
  kind: 'error' | 'warning' | 'info' | 'success'
  message: string
  detail?: string
}) {
  const look = LOOKS[kind]
  return (
    <div className={`flex items-center gap-2 rounded-lg border border-line px-3 py-2 ${look.fill}`}>
      <Icon name={kind} className={`text-[14px] ${look.icon}`} />
      <div className="min-w-0">
        <p className="text-xs font-medium text-fg leading-4">{message}</p>
        {detail && <p className="mt-0.5 text-[11px] font-medium text-fg-secondary leading-4 break-words">{detail}</p>}
      </div>
    </div>
  )
}

/** Fill and icon colour per kind (Nova › Toasts › Fill by kind). */
const LOOKS = {
  error: { fill: 'bg-danger-subtle', icon: 'text-danger-text' },
  warning: { fill: 'bg-warning-subtle', icon: 'text-warning-text' },
  info: { fill: 'bg-elevated', icon: 'text-accent-text' },
  success: { fill: 'bg-success-subtle', icon: 'text-success-text' },
} as const
