# NovaCirrus Style Guide

NovaCirrus follows the Nova Style Guide (`~/Documents/SaaS/Nova/STYLEGUIDE.md`). This file holds only what that guide leaves to the app: NovaCirrus's screens, its words, its colours, its sign-off, and where it differs from Nova and why. Started 2026-12-07.

Where Nova has no rule for a screen (the connection sidebar, the two file panes, the transfer queue), the section copies the closest rule and names it. NovaFinder (`~/Documents/SaaS/Nova/NovaFinder/STYLEGUIDE.md`) already solved file lists, path segments and status bars, and NovaPad (`~/Documents/SaaS/Nova/novapad/design/STYLEGUIDE.md`) a bottom panel; NovaCirrus copies them where it can, so the apps match.

Jasper approved this guide on 2026-12-07, with the decisions listed under [Decisions](#decisions-2026-12-07).

NovaCirrus is Tauri 2, React 19, Tailwind 4 and TanStack Router; the brief's notes on Electron apps (`titleBarOverlay`, `electron-updater`) map to Tauri's own options below.

## Screens

One main window, the **Browser** screen:

- **Top bar** across the whole window.
- **Sidebar** at the left: the saved connections, grouped Servers and Cloud.
- **Two file panes** side by side: Local at the left, Remote at the right. Each pane: its pane bar, the column header, the file list, its status bar.
- **Transfers** panel under the panes, resizable.
- **Bottom bar** under everything, with the sign-off.

Over these: Settings (a page), the New connection and Edit connection dialog, the Delete, New folder, Rename and conflict dialogs, the file context menu, the connection context menu, the Upload menu, toasts and tooltips. The Debug log and the Connections page get new homes (see [Sidebar](#sidebar) and [Settings](#settings)).

### Levels

Nova's three layers as written.

| Level | Fill | Surfaces |
|---|---|---|
| Lowest | `content` | The file lists, the transfer list, the Settings page |
| Bars | `toolbar` | Top bar, sidebar, pane bars, column headers, pane status bars, the Transfers header |
| Top | `elevated` | Controls on the bars, menus, callouts, dialogs, toasts, the bottom bar |

File and transfer rows sit on `content` with no fill of their own and take the `hover-overlay` under the pointer (Nova › Dense lists). NovaFinder lifted its rows to `elevated` (in its Differs); NovaCirrus keeps Nova's rule and looks again once the restyle is built (Jasper, 2026-12-07).

Resize handles between the sidebar, the panes and the Transfers panel: a 1px `line` with the resize pointer and no hover colour, as in NovaPad. Today they're 4px bars that turn blue and animate.

### Window

Today the window has no native frame: it's transparent with macOS vibrancy behind it, the corners and outline are CSS (`rounded-2xl`, a faded border), and the traffic lights are HTML buttons. All of that goes.

- **macOS:** the native frame with the title bar overlaid and hidden (`titleBarStyle: "Overlay"`, `hiddenTitle`, `decorations: true`, `transparent: false`), the real traffic lights at Nova's (20, 19). The app places them itself: `place_traffic_lights()` in `interface_size.rs` sets them through AppKit at launch, after each interface size change and after a resize, so they stay centred on the bar at every size (measured 2026-12-11). `tauri.conf.json` has no `trafficLightPosition`, because tao would put the lights back at that spot on every redraw. Tauri 2.13 has no public call to move them while the app runs; the function can go once it has one. The system draws the corners (21px) and the outline. `apply_vibrancy` goes from `lib.rs`.
- **Window background** from the `background` role, written once in Rust from a shared copy held equal to the CSS by a test (Nova › Window chrome › Shared copy of values).
- **Windows and Linux:** Tauri has no overlay for the native window controls, so the frame stays off and NovaCirrus draws minimise, maximise and close at the right of the top bar, 46px wide and the bar's full height, `fg-secondary`, `toolbar-hover` under the pointer, close `danger` with `on-danger` (see Differs). The bar is mirrored as Nova says. Not run on Windows yet.

### Top bar

Nova's top bar: 53px with its `edge-b`, `bg-toolbar`, the window's drag region.

- **Left:** "NovaCirrus" at the Logo rank, from x 96, with no logo for now (Jasper, 2026-12-07: the kit's mark looked wrong at 30px). Before the restyle the logo and name sat centred, 20px and 14px, followed by "— user@host". The connection's address moves to the Remote pane bar.
- **Right, the page's slot,** groups `gap-10`:
  - Refresh and Upload (`ICON_BUTTON`, one group, `gap-3`). Refresh stops spinning; each pane shows its own wait (see [File panes](#file-panes)). Upload opens the Upload menu as a Nova menu callout (triangle, 12px gap, the on strip while open) instead of a menu at the cursor. Upload is disabled while nothing is connected instead of toasting "No connection" (Nova › Hide or disable).
  - The search field: Nova's text field, 256px as today, the 16px search icon 7px in, the bare 20px × once something's typed. Placeholder "Search files"; with the Remote pane focused, "Search, ↵ for subfolders". Today's ⌘K key cap goes; the tooltip carries the key. While a remote search runs, the grey spinner takes the icon's place.
  - Disconnect (`BUTTON`, shown while connected). It stops turning red under the pointer: disconnecting deletes nothing.
  - Today's accent New connection button goes: the sidebar's New connection button and ⌘N stay (Jasper, 2026-12-07). The browser screen has no accent button; nothing on it is "the main action".
- **Right, the app's own:** theme (moon / sun) and Settings, `gap-3`. Settings shows the on state while open and closes it (tooltip "Close"). Today Upload sits after the gear; it moves into the page's slot.
- **Tooltips:** "Refresh (⌘R)", "Upload", "Search (⌘K)", "Theme", "Settings (⌘,)".

### Sidebar

Nova has no sidebar. Like NovaFinder's, it copies the Settings nav column.

- `bg-toolbar`, a `line` edge at its right, resizable as today.
- **Groups:** Servers and Cloud, each captioned at the Caption rank. Today's uppercase, letter-spaced labels and the "Quick Access" group go.
- **Rows:** a list of places (Nova › Dense lists): 32px, `gap-1`, the connection's colour as a 14px dot (NovaFinder's tag dot), the name at the Control rank, the kind ("SFTP", "S3") right-aligned at the Meta rank in `fg-tertiary`. Today's mono uppercase kind pill goes.
- **States:**
  - **Connected** (drives the Remote pane): `bg-accent text-on-accent`, the kind in `on-accent`. Today's sliding spring highlight and the green dot go; the fill says it.
  - **Selected** (a single click, no network): the inset `--selection-ring`.
  - **Connecting:** the grey 16px spinner in place of the kind.
  - Under the pointer: `toolbar-hover`.
- **The colour dot** stays and becomes a choice: the connection dialog gets a colour row (Jasper, 2026-12-07; see Dialogs). The Server and Cloud icons go; the group and the kind name say it.
- **New connection:** a `BUTTON` with a plus under the groups, replacing today's dashed "Add connection" box.
- **Empty:** Nova's empty state, a 24px `fg-tertiary` server icon over "No connections yet".
- **Loading:** a blank sidebar, no "Loading connections…" line (loads take milliseconds).
- **Couldn't load:** an error message box (Nova › Dialogs › Messages inside), "Couldn't load connections" with the reason on its second line, and Retry as a `BUTTON` under it.
- **Row actions** (Jasper, 2026-12-07: connections are managed in the sidebar, not in Settings): Edit (pencil) and Delete (trash) at the row's right, bare 24px buttons with 14px icons, no fill, shown while the row is under the pointer in place of the kind name (NovaFinder's sidebar row actions). The icon steps to `fg` under the pointer, Delete's to `danger-text`; on the connected row they're `on-accent`. Edit opens the connection dialog; Delete asks first ("Delete Production Web?", "You can't undo this.") and closes the session if it's the open one. The old Connections page and its Test button go; the dialog's Save and test covers a test.
- **Free space:** a click on the sidebar's empty space clears the selected row (Jasper, 2026-12-07). The connected row stays.
- **Context menu** on a row: Connect, or Reconnect and Disconnect, as today. Disconnect stops being red.
- **The footer** "v0.1 · alpha" goes; the version lives in Settings › About.
- **The Debug log** leaves the sidebar for the bottom panel (Jasper, 2026-12-07): see [Transfers and Log](#transfers-and-log).

### File panes

Nova has no file pane. Each pane is a bar, a table (Nova › Dense lists and tables) and a status bar, like NovaFinder's List view.

- **Pane bar:** 53px with its `edge-b`, `bg-toolbar`, `p-2.5`. It replaces today's three rows (title with a status dot, subtitle, breadcrumb).
  - **Left:** the path as segments in NovaFinder's path box (`h-8 rounded-lg bg-elevated border-line`): segments at the Control rank, the last one in `fg`, a 14px chevron between them; a click on a segment goes there. Remote at a bucket list shows "Buckets"; a remote search shows "Results for “term”" with the match count at the Meta rank after it.
  - **Right:** Up (`ICON_BUTTON`, ⌘↑), then on the Remote pane New folder (`ICON_BUTTON`), then the transfer action as a `BUTTON` with its icon: "Upload" on Local, "Download" on Remote, disabled while nothing is selected. It replaces the status bar's "Upload selected" link.
  - **Pane name:** "Local" and the connection's name for Remote ("Production Web"), at the Group rank before the path box. The kind and address (`deploy@example.com`) go in its tooltip. Today's "REMOTE · SFTP" and "SFTP · user@host:/path" lines go.
- **Focused pane** (Jasper, 2026-12-07): today a faint blue ring runs round the whole focused pane. Nova's focus ring is for keyboard focus only, so it goes. The focused pane's name shows in `fg`, the other in `fg-tertiary`, and its selection is `bg-accent` while the other pane's selection shows the selection ring.
- **Column header:** `bg-toolbar`, the Meta rank in `fg-secondary`, a `line` edge under it, sticky. Name, Size, Modified, sentence case (today uppercase). The sorted column shows a 14px chevron (up or down) in `fg`.
- **Rows:** 28px (`h-7 px-2.5`), touching, no zebra stripes, no lines between them (a long list reads fine without), a 16px icon in `fg-secondary`, the name at the List rank in `fg`, size and date at the List rank in `fg-secondary`, `tabular-nums`. Folders get the plain Lucide folder in `fg-secondary`; today's accent-tinted, filled folder goes (accent means selected).
- **Selected rows:** `bg-accent text-on-accent` in the focused pane, like NovaFinder (see Differs). Multi-select with Shift and ⌘ as today.
- **Dates:** `YYYY-MM-DD HH:MM`, 24-hour (Nova › Type). Today `toLocaleString()`, which also sorts as text, so the Modified sort puts "12/1" before "2/1"; the new format sorts right.
- **Sizes:** "12.4 MB" as today; folders show nothing in the Size column.
- **Status bar:** NovaFinder's: 24px with its `edge-t`, `bg-toolbar`, Meta rank, `tabular-nums`. "24 items", "24 items, 2 selected (13.1 MB)".
- **Waits:** the grey 16px spinner with "Loading…", centred in the list, after Nova's short delay. Today "Loading…" alone, or a pulsing orange dot in the header.
- **Empty states** (Nova's, a 24px `fg-tertiary` icon over a Caption):
  - Remote, not connected: plug icon, "Double-click a connection to open it". Today's "Add or pick a connection from the sidebar." says picking is enough; it isn't.
  - An empty folder: folder icon, "Empty folder".
  - No search matches: search icon, "No matches".
- **Context menu:** Nova's menu at the cursor (no triangle: nothing opened it). Open, Upload / Download, Rename, Duplicate, Copy path, then a `line-subtle` divider and Delete. Delete rests grey and turns `danger-text` under the pointer (Nova › Delete buttons). Key hints ("↵", "⌘⌫") at the right in `fg-tertiary`, Manrope.

### Transfers and Log

NovaPad's bottom panel: `bg-toolbar`, a 53px header with its `edge-b`, rows on `content`.

- **Header, left:** "Transfers" at the Section rank, then the counts at the Meta rank: "2 active, 3 queued, 14 done, 1 failed". Today a grey pill with " · " dividers.
- **Header, middle:** the overall meter, as NovaFinder's disk meter (Nova's slider track): 4px `line-strong`, the done part `accent`, no knob, no motion. Today a purple-to-blue gradient that springs. Then the speed and the percentage at the Meta rank, `tabular-nums`: "4.2 MB/s, 62%".
- **Header, right:** Pause (`ICON_BUTTON`, Pause / Play, tooltip "Pause" or "Resume", no accent tint while paused), Retry failed and Clear finished (`BUTTON`, shown while they have something to do, as today).
- **Parallel transfers:** today a tiny − 3 + stepper in the header. Nova has no stepper, so it moves to Settings › Transfers as "Transfer files at once" (a select, 1 to 8; Jasper, 2026-12-07).
- **Collapse:** today the chevron hides the list but the panel keeps its height, leaving a blank band. The panel now collapses to its header (an `ICON_BUTTON` with a chevron; Jasper, 2026-12-07), with no animation.
- **Rows:** Nova's dense rows with a second line, 40px, split by `line-subtle`, `hover-overlay` under the pointer.
  - **Status** as a bare 14px icon (Nova › Status tags): done check in `success-text`, failed alert in `danger-text`, queued clock and canceled ban in `fg-tertiary`, running arrow up or down in `fg-secondary`. Today each sits in a tinted circle.
  - **Name** at the List rank in `fg`; under it at the Meta rank "1.2 MB of 4.0 MB", "Waiting…", "Canceled", or the error's summary in `danger-text`. The error's remediation goes in the row's tooltip, not after an em dash.
  - **Meter** per row, the header meter's look: `accent` while running, `success-text` when done, `danger-text` when failed, nothing for queued and canceled. Percentage at the Meta rank, `tabular-nums`.
  - **Speed:** "1.2 MB/s, 1m 05s left" at the Meta rank. Done rows show the size.
  - **Actions:** 24px bare row buttons, shown while the row is under the pointer: Cancel (×), Retry, Remove (`BARE_DANGER_ICON_BUTTON`). Today Cancel and Remove both turn red, and Retry turns blue.
- **Empty:** Nova's empty state, arrows icon, "No transfers yet".
- **The Debug log** (today a fold at the bottom of the sidebar that opens to 38% of it): a second view of this panel, a segmented control "Transfers | Log" at the header's left in place of the title (Jasper, 2026-12-07).
  - Log header: the phase and level filters as Nova selects ("All phases", "Info and up"), Copy and Clear as `ICON_BUTTON`s.
  - Log rows: 24px, the time, level, phase, code and message in the system mono at the List rank (see Differs), the level in its status colour (error `danger-text`, warning `warning-text`, info `fg-secondary`, debug `fg-tertiary`). The phase and HTTP code chips go; they read as plain text "[auth] [HTTP 403]". The row's tooltip with all its fields goes too: the row already shows them, and a multi-line `title` breaks the tooltip rule.
  - Empty: "No log entries at this level".

### Dialogs

Nova's dialog as written: `bg-scrim` (no blur), `bg-elevated border-line rounded-lg p-3`, no shadow, no spring, the title at the Section rank, the body at the Body rank, buttons bottom right `gap-3`. Today's icon tiles, header X buttons, footer bands and blurred scrims go.

- **Delete items:** "Delete 3 items?" and "You can't undo this." Delete names what goes ("Delete 3 items"). It follows Nova (Jasper, 2026-12-07): a framed button whose label rests in `danger-text`, since you already picked what goes. No red fill. Enter still confirms, as today. Focus lands on the box, not the Delete button.
- **New folder / Rename:** title "New folder" or "Rename notes.txt", the field focused with the name's stem selected, as today. Buttons Cancel and Create (or Rename), accent. Today's 36px field becomes Nova's 32px.
- **Conflict** (Jasper, 2026-12-07): title "notes.txt already exists", body "An item with this name is already in the remote folder." Buttons Skip, Replace and Keep both (accent), and while more conflicts wait, a toggle row "Do this for the other 3" above them, replacing today's three option cards, the "All" buttons and the footnote that explains them. Esc skips, and a click on the scrim does nothing, as today (see Differs).
- **New connection / Edit connection:** 600px as today.
  - **Kind:** a stretched segmented control, S3 | R2 | S3-compatible | SFTP | FTP | FTPS, replacing the six icon cards. The kind's line under it ("Cloudflare R2") stays, at the Body rank.
  - **Fields:** Nova's text fields, two columns as today; each label at the Item rank, 4px above its field (copied from Settings › Row, label over description). Today's uppercase 11px labels and key icons inside the fields go.
  - **Selects** (FTP transfer mode, FTPS TLS): Nova's select with a chevron.
  - **SFTP auth:** a segmented control, Password | Private key, as today in Nova's look.
  - **Colour** (new, Jasper, 2026-12-07): a row "Choose colour" with Nova's colour swatches (24px circles, `gap-1.5`): today's default blue first (saved connections keep their dot), then NovaFinder's tag colours without its blue (red, orange, yellow, green, purple, grey), then Custom, Lumia's colour picker as a callout.
  - **Path-style addressing:** a toggle row in place of the checkbox: "Use path-style addresses", description "MinIO and some other S3-compatible servers need it."
  - **Host keys note:** an info message box: "NovaCirrus trusts a server's host key the first time and refuses it if it changes."
  - **Errors and test results:** a message box of their kind under the fields, the reason on its second line. "Required to save: Name, Host." stays as a line at the Body rank in `fg-secondary`.
  - **Header line** "Saved to your config; secrets stored in the OS keychain." and the footer's "SFTP · saved to OS keychain" become one line at the Body rank under the title: "NovaCirrus keeps passwords and keys in the macOS Keychain." (Windows: Credential Manager.)
  - **Buttons:** Cancel, Save and test, Save (accent). The X goes: the dialog has Cancel. "Saving…" while busy, the buttons disabled.
- **Focus on open:** the first text field (Nova), or the box when there's none.

### Settings

A page in place of everything under the top bar, sidebar included, built like Lumia's: the nav column (`w-48 bg-toolbar`, 32px rows, the current one `bg-accent text-on-accent`), every section in one scrolling `max-w-xl mx-auto` column (`px-5 pt-5 pb-8 space-y-6`), each under a heading at the Section rank. The nav jumps to a section and marks the one in view. The gear, ⌘, and ⌘/ open it. Today Settings is a 520px modal sheet with a Done button. Saved connections aren't settings: they're managed in the sidebar.

Sections, in nav order:

- **Files:**
  - "Show hidden files" (toggle): "Shows dotfiles in the Local pane."
  - "Save downloads to": the folder as `~/Downloads` in `fg-secondary`, its full path as the tooltip, a Change `BUTTON` that opens the system folder picker. With no folder set: "Asks for a folder each time". A set folder gets Reset (the framed rotate-back icon button) left of Change. Today Reset is a text link in an empty row of its own.
- **Transfers:** "Transfer files at once" (select, 1 to 8): "Runs this many uploads and downloads side by side."
- **Appearance:** Nova's Custom themes, built as in Lumia and NovaFinder: "Show theme button" (off adds "Choose theme", Light | Dark), "Choose accent", then "Choose dark base" or "Choose light base". Today: one Theme button. Last comes "Choose interface size" (Nova › Settings › Interface size): 100%, 110%, 125% or 150%, kept by the Rust side and applied before the window shows. ⌘=, ⌘- and ⌘0 step it and are fixed keys.
- **Keyboard** (Jasper, 2026-12-07: build the recorder): a row per action, the action at the Item rank, its keys at the right as Nova key caps. A click on the caps records (Nova › Recording a shortcut): a framed button in the on state, "Press keys" in `fg`, tooltip "Esc cancels"; Esc or a press anywhere else cancels; one row records at a time. A key that's taken is refused with a line under the group at the Body size in `danger-text` ("⌘R is taken by Refresh"). A changed row gets Reset left of its caps. Saved to localStorage; every shortcut in the app reads from that one list. Fixed keys (↵, ⌘A, Esc) show as caps without a recorder.
- **About:** "Version 0.1.0" (no date: NovaCirrus has no release notes), and under it what the updater found: "Latest version", "Version 0.2.0 is available" with Update (the new-things dot), "Version 0.2.0 is downloading", "Version 0.2.0 is ready" with Restart (the new-things dot), "Couldn't check for updates" in `danger-text`. Check (`ICON_BUTTON`, refresh icon) checks at once. A build without an update feed (a dev build) reads "Updates come with installed releases" and shows no Check. The dot also marks the gear and About in the nav. "Auto-update NovaCirrus" (a toggle, off by default): "Downloads updates by itself. Restart installs them." (Tauri's updater has no hook to install on quit.) Under it: "Licences", a link to Lucide's ISC licence and Manrope's OFL.
  - **The updater** (new, Jasper, 2026-12-07): `tauri-plugin-updater`, checking 5 seconds after launch and every 4 hours. A check isn't consent: it downloads only on Update (or with Auto-update on). "New update downloaded" is an info toast with Restart that stays until closed. Releases follow NovaProxy's pipeline: see [Releases](#releases).
- **Loading:** a blank `bg-content` page.

### Toasts

Nova's toasts, from Lumia's `Toast.tsx` (copied, and said so in the commit). Centred 8px under the top bar, one at a time, 32px. Today: a stack of 340px cards at the top right, each with a shadow, blur, a spring and its own ×.

- Kinds: success, error, warning, info, progress. "Disconnected" (the server dropped the session) becomes a warning; "Queued 3 transfers" a success.
- Timings: 2.5 seconds, 4 for an error with a reason (today 4 and 6).
- The raw error goes on the second line. `errText` joins summary and remediation with an em dash today; it joins them as two sentences instead.

### Other screens

- **Not found** and **Something went wrong** (router fallbacks): Nova's empty state in the window, "Page not found" with Back to files (accent), "Something went wrong" with the error at the Body rank and Try again (accent). Today a 72px "404" and shadcn buttons.

## Words

- **Things:** connection (a saved server or cloud account), server, bucket, folder, file, item (a file or a folder), transfer, queue. Panes: Local and Remote. Kinds: S3, R2, S3-compatible (today "Compat" and "S3-Compat"), SFTP, FTP, FTPS. Actions: connect, reconnect, disconnect, upload, download.
- **The app's name:** "NovaCirrus" (Jasper, 2026-12-07), in the bundle, the window title, the top bar and About. Today "Novacirrus"; Nova's guide writes "Nova Cirrus". The bundle identifier `io.cirrus.novacirrus` stays, so saved connections and host keys stay where they are.
- **Sentence case:** "New connection", "Copy path", "Clear finished". Today "Debug Log", "Save & Test", "Quick Access".
- **Tooltips:** one word plus the key: "Refresh (⌘R)". Today: "Double-click or right-click to connect", "Upload to current remote folder", "Disconnect from the current remote", "Copy visible log to clipboard".
- **Toasts** (Nova › Words), from today's copy:
  - "Could not load home" → "Couldn't open Home".
  - "Could not read folder" → "Couldn't open folder"; "Could not list remote" → "Couldn't open remote folder".
  - "Search failed" → "Couldn't search".
  - "Delete failed: notes.txt" → "Couldn't delete notes.txt".
  - "Rename failed", "Duplicate failed", "Copy failed" → "Couldn't rename", "Couldn't duplicate", "Couldn't copy path".
  - "Copied" with the path on line two → "Path copied".
  - "Copied log", "12 lines" → "Log copied (12 lines)".
  - "Folder created", "Renamed", "Duplicated", "Connection saved": the name leaves the second line.
  - "No connection" / "Pick a connection first." goes: Upload and New folder are disabled while nothing is connected.
  - "Disconnected" / "The server closed the connection." keeps its reason, no closing period.
- **Placeholders:** "Optional" for today's "(optional)", "Leave empty for AWS" for "(leave empty for default AWS)".
- **Empty cells** stay empty; today "—" marks them.
- No "successfully", no em dashes, no " · " dividers.

## Extra colours

- **Connection colours:** content colours, the user's label for each connection, kept raw like NovaFinder's tag colours and fixed whatever the theme picks. The presets are NovaFinder's tag colours; the default is today's blue.
- Nothing else: the meters use `accent` and the status pairs, the log levels the status text colours.

## Sign-off, icon and logo

Jasper, 2026-12-07: the shared sign-off; no logo in the top bar and Tauri's default app icon until NovaCirrus has a mark he likes.

- **Sign-off:** "Made with love by devs in Hanoi and a pixel pusher in Berlin", the line Lumia, NovaFinder, NovaGitX and NovaPad use.
- **App icon:** Tauri's default in `src-tauri/icons/` for now (Jasper, 2026-12-07). The Nova kit's cloud mark (`~/Documents/SaaS/Nova/icons/out/novacirrus/`) was tried and dropped, like the top-bar logo; once a new mark exists, copy it in as `icons/README.md` says: `pnpm tauri icon …/icon.png`, then the kit's `icon.icns` over Tauri's.
- **Logo in the top bar:** none for now (Jasper, 2026-12-07). The kit's `logo.svg` at 30px looked wrong; the bar shows the name alone. Today's raster `cirrus-logo.png` and Tauri's leftover `public/tauri.svg` and `public/vite.svg` are gone.

## Differs from Nova

| NovaCirrus does | Nova says | Why |
|---|---|---|
| On Windows and Linux, draws its own minimise, maximise and close at the right of the top bar | Native window controls | Tauri has no overlay for the native controls; with the frame on, a second title bar would sit above the top bar. Not run on Windows yet. |
| A selected file row is `bg-accent text-on-accent`, as in NovaFinder | Selected rows get the inset selection ring | Shift and ⌘ selections read as one block, and the two apps match. The unfocused pane keeps the ring. |
| Each pane has a status bar over the bottom bar | The bottom bar holds only the sign-off | Item counts and the selection's size at a glance, as in NovaFinder. |
| Each pane has a 53px pane bar under the top bar, and the window has a Transfers panel with its own header | Tools sit in the top bar | Two panes each need their own path and actions; the queue needs its controls next to it. |
| Log lines use the system mono | Manrope only; mono for count badges | Times, levels and codes line up in columns. |
| The first launch takes the Mac's light or dark, then keeps the user's last pick, as today | Start dark | Same as NovaFinder and Lumia: a new user on a light Mac doesn't open to a dark window. |
| No logo in the top bar, only the name, and Tauri's default app icon (Jasper, 2026-12-07) | The bare mark `logo.svg` at 30px before the name; the app icon from the Nova icon kit | The kit's cloud mark looked wrong; both come back once it's redrawn. |
| The conflict dialog ignores a click on the scrim | A click on the scrim cancels | It never took one, as in NovaFinder; a stray click would skip a file mid-upload. |
| Rows have no line between them in the file lists | Dense lists split rows by `line-subtle` (or by nothing in a sidebar) | Nova allows either; the column header carries the edge. Listed so the choice is on record. |

## Releases

Copied from NovaProxy (`~/Documents/SaaS/Nova/novaproxy/.github/workflows/release.yml`; Jasper, 2026-12-07). Nothing is released yet; the pipeline waits for the first tag.

- **Trigger:** push a tag such as `v0.2.0`. A preflight job stops the run when the tag disagrees with `tauri.conf.json` or `package.json`. A manual run builds and signs everything as a dry run and publishes nothing.
- **Builds:** macOS Apple silicon and Intel (the DMG plus the updater's `.app.tar.gz`), Windows x64 (NSIS and MSI), through `tauri-action`. Signed and notarised with the org's Apple secrets; Windows signs through Azure Trusted Signing when its secrets exist.
- **Updater:** the workflow writes the update feed's URL and public key into a config file at build time, so a dev build has no feed. `TAURI_SIGNING_PRIVATE_KEY` signs the update files.
- **Hosting:** a draft GitHub release, every installer mirrored to NovaCirrus's own R2 bucket with `latest.yml` (downloads) and `latest.json` (the updater), old versions pruned to the newest two, then the release goes public.
- **Secrets** the repo needs before the first tag: see `RELEASING.md`.

## Decisions (2026-12-07)

Jasper's answers to the guide's open questions, folded into the sections above: releases set up but not shipped; the name "NovaCirrus"; the top bar's New connection goes; pane focus as proposed; the delete confirm follows Nova; the conflict dialog's buttons and toggle; the log in the bottom panel; the parallel-transfer select in Settings and a real collapse; a shortcut recorder; Connections managed from sidebar row icons (first planned as a Settings section, dropped the same day); a colour picker for connections; the kit's icon and logo with the shared sign-off; file rows stay on `content` until Jasper looks again after the build.
