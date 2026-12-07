import type { ComponentType, CSSProperties, ReactNode, SVGProps } from 'react'
import {
  ArrowDown, ArrowDownUp, ArrowUp, Ban, Bug, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleAlert,
  CircleCheck, CircleX, Clock, Cloud, Copy, CopyPlus, Download, ExternalLink, File, FileCode, FileImage, FileText,
  FileType, FileUp, Folder, FolderOpen, FolderPlus, FolderUp, Info, Keyboard, LoaderCircle, Minus, Palette, Pause,
  Pencil, Play, Plug, Plus, RefreshCw, RotateCcw, RotateCw, Search, Server, Settings, Square, Sun, Trash2,
  TriangleAlert, Unplug, Upload, X, ArrowLeftRight, SlidersHorizontal, HardDrive,
} from 'lucide-react'

/* The one icon component (Nova › Icons), from NovaFinder's (itself from
   Lumia's). Size comes from the font size, one of four: text-[14px] (tags),
   text-[16px] (icon buttons), text-[20px], text-[24px]. The line width comes
   from `.icon` in styles.css, so never pass strokeWidth. Add an icon by
   mapping a name here. Licence: Lucide, ISC (licenses/Lucide-ISC.txt). */

type SvgIcon = ComponentType<SVGProps<SVGSVGElement>>

/** A custom icon on Lucide's grid (24 units, round caps and joins). */
const lucideSvg = (children: ReactNode): SvgIcon => (props) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>{children}</svg>
)

/** Lumia's slim moon (lumia-app/src/components/Icon.tsx): Lucide's moon
 *  with a bigger, closer cut-out. */
const MoonSlim = lucideSvg(<path d="M20.98 12.597A9 9 0 1 1 11.403 3.02A6.773 6.773 0 1 0 20.98 12.597Z" />)

const ICONS = {
  // Top bar
  refresh: RefreshCw,
  upload: Upload,
  search: Search,
  dark_mode: MoonSlim,
  light_mode: Sun,
  settings: Settings,
  back: ChevronLeft,
  // Panes and files
  up: ArrowUp,
  down: ArrowDown,
  parent: ChevronUp,
  new_folder: FolderPlus,
  download: Download,
  folder: Folder,
  folder_open: FolderOpen,
  file: File,
  file_text: FileText,
  file_image: FileImage,
  file_code: FileCode,
  file_type: FileType,
  upload_files: FileUp,
  upload_folder: FolderUp,
  rename: Pencil,
  duplicate: CopyPlus,
  copy: Copy,
  trash: Trash2,
  sort: ArrowDownUp,
  // Connections
  connect: Plug,
  disconnect: Unplug,
  server: Server,
  cloud: Cloud,
  drive: HardDrive,
  // Transfers and log
  transfers: ArrowLeftRight,
  pause: Pause,
  play: Play,
  retry: RotateCw,
  clock: Clock,
  ban: Ban,
  bug: Bug,
  // Small parts
  chevron_right: ChevronRight,
  chevron_down: ChevronDown,
  chevron_up: ChevronUp,
  close: X,
  plus: Plus,
  minus: Minus,
  check: Check,
  spinner: LoaderCircle,
  square: Square,
  external: ExternalLink,
  // Toasts and messages
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  error: CircleAlert,
  error_x: CircleX,
  // Settings
  general: SlidersHorizontal,
  appearance: Palette,
  keyboard: Keyboard,
  reset: RotateCcw,
} satisfies Record<string, SvgIcon>

export type IconName = keyof typeof ICONS

type IconProps = {
  name: IconName
  className?: string
  style?: CSSProperties
  /** Names the icon for screen readers; without it the icon is decoration. */
  title?: string
}

export function Icon({ name, className = '', style, title }: IconProps) {
  const Svg: SvgIcon = ICONS[name]
  return (
    <Svg
      className={`icon inline-block w-[1em] h-[1em] shrink-0 align-middle ${className}`}
      style={style}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      aria-label={title}
    />
  )
}
