//! Settings › Appearance › Interface size (Nova › Settings › Interface size).
//!
//! One factor zooms the whole webview. Rust keeps it in
//! `interface-size.json` next to connections.json and applies it while
//! building the window, before it shows, so nothing paints at 100% first.
//! The minimum window size and the traffic lights follow it (Nova › Window
//! chrome › Top bar).

use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::menu::MenuItem;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, Monitor, WebviewWindow, WebviewWindowBuilder, Wry,
};

pub const STEPS: [f64; 4] = [1.0, 1.1, 1.25, 1.5];
/// Sent to every window with the new factor.
pub const EVENT: &str = "interface-size";

pub const MENU_RESET: &str = "interface-size-reset";
pub const MENU_IN: &str = "interface-size-in";
pub const MENU_OUT: &str = "interface-size-out";

const FILE: &str = "interface-size.json";
const MIN_W: f64 = 960.0;
const MIN_H: f64 = 600.0;

#[derive(Serialize, Deserialize)]
struct Saved {
    factor: f64,
}

/// The nearest step, so a hand-edited file still lands on one.
fn snap(z: f64) -> f64 {
    if !z.is_finite() {
        return 1.0;
    }
    STEPS
        .iter()
        .copied()
        .min_by(|a, b| (a - z).abs().total_cmp(&(b - z).abs()))
        .unwrap_or(1.0)
}

fn index(z: f64) -> usize {
    STEPS.iter().position(|s| (s - z).abs() < 1e-9).unwrap_or(0)
}

pub struct InterfaceSize {
    factor: Mutex<f64>,
    path: PathBuf,
    menu: Mutex<Option<[MenuItem<Wry>; 3]>>,
}

impl InterfaceSize {
    pub fn load(dir: PathBuf) -> Self {
        let path = dir.join(FILE);
        let factor = fs::read(&path)
            .ok()
            .and_then(|b| serde_json::from_slice::<Saved>(&b).ok())
            .map(|s| snap(s.factor))
            .unwrap_or(1.0);
        Self { factor: Mutex::new(factor), path, menu: Mutex::new(None) }
    }

    pub fn get(&self) -> f64 {
        *self.factor.lock().unwrap()
    }

    fn save(&self, z: f64) {
        *self.factor.lock().unwrap() = z;
        if let Ok(json) = serde_json::to_vec(&Saved { factor: z }) {
            if let Err(e) = fs::write(&self.path, json) {
                log::warn!("couldn't save interface size: {e}");
            }
        }
    }
}

/// Where the traffic lights go at `z`, in tao's terms (its
/// inset_traffic_lights). Nova wants their top-left at (round(20z),
/// round((52z - 14) / 2)). tao's y is not the lights' top: y 28 puts them at
/// 19 (measured on macOS 27), so the difference is added on.
#[cfg(target_os = "macos")]
fn traffic_lights(z: f64) -> (f64, f64) {
    let top = ((52.0 * z - 14.0) / 2.0).round();
    ((20.0 * z).round(), top + 9.0)
}

/// Move the traffic lights for `z`. Tauri 2.13 places them only when it
/// builds a window and has no public setter for later, so this does what
/// tao's inset_traffic_lights does, on the main thread. tauri.conf sets no
/// trafficLightPosition, so tao never puts them back to a launch value.
/// It can go once Tauri adds a runtime setter.
#[cfg(target_os = "macos")]
fn place_traffic_lights(window: &tauri::Window, z: f64) {
    use objc2_app_kit::{NSWindow, NSWindowButton, NSWindowStyleMask};
    let (x, y) = traffic_lights(z);
    let w = window.clone();
    let _ = window.run_on_main_thread(move || {
        let Ok(ptr) = w.ns_window() else { return };
        // SAFETY: Tauri's NSWindow pointer, alive while `w` is; used on the main thread.
        let ns = unsafe { &*(ptr as *const NSWindow) };
        // Fullscreen shows the lights in its own bar; leave them there.
        if ns.styleMask().contains(NSWindowStyleMask::FullScreen) {
            return;
        }
        let close = ns.standardWindowButton(NSWindowButton::CloseButton);
        let mini = ns.standardWindowButton(NSWindowButton::MiniaturizeButton);
        let zoom = ns.standardWindowButton(NSWindowButton::ZoomButton);
        let (Some(close), Some(mini), Some(zoom)) = (close, mini, zoom) else { return };
        // SAFETY: plain view hierarchy reads on the main thread.
        let Some(bar) = (unsafe { close.superview().and_then(|v| v.superview()) }) else { return };
        // The title bar view grows to the button's height plus y; the
        // buttons keep their size and move along it.
        let first = close.frame();
        let height = first.size.height + y;
        let mut frame = bar.frame();
        frame.size.height = height;
        frame.origin.y = ns.frame().size.height - height;
        bar.setFrame(frame);
        let gap = mini.frame().origin.x - first.origin.x;
        for (i, button) in [close, mini, zoom].iter().enumerate() {
            let mut origin = button.frame().origin;
            origin.x = x + i as f64 * gap;
            button.setFrameOrigin(origin);
        }
    });
}

/// macOS lays the buttons out again on a resize, leaving fullscreen (which
/// ends in a resize), a focus change and an appearance change: put them back.
pub fn on_window_event(window: &tauri::Window, event: &tauri::WindowEvent) {
    #[cfg(target_os = "macos")]
    {
        use tauri::WindowEvent::*;
        if matches!(event, Resized(_) | Focused(_) | ThemeChanged(_) | ScaleFactorChanged { .. }) {
            place_traffic_lights(window, window.state::<InterfaceSize>().get());
        }
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (window, event);
}

/// The monitor's work area in logical px.
fn work_area(m: &Monitor) -> LogicalSize<f64> {
    m.work_area().size.to_logical(m.scale_factor())
}

/// 960 x 600 grown by `z`, no larger than the work area.
fn min_size(z: f64, monitor: Option<&Monitor>) -> LogicalSize<f64> {
    let (mut w, mut h) = (MIN_W * z, MIN_H * z);
    if let Some(area) = monitor.map(work_area) {
        w = w.min(area.width);
        h = h.min(area.height);
    }
    LogicalSize::new(w.round(), h.round())
}

/// Build a window from its tauri.conf entry (`"create": false`) at the saved
/// size: zoom, minimum size and traffic lights set before it shows.
pub fn build_window(app: &AppHandle, label: &str) -> tauri::Result<WebviewWindow> {
    let z = app.state::<InterfaceSize>().get();
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == label)
        .cloned()
        .ok_or_else(|| tauri::Error::WindowNotFound)?;
    let show = config.visible;
    let monitor = app.primary_monitor().ok().flatten();
    let min = min_size(z, monitor.as_ref());

    let builder = WebviewWindowBuilder::from_config(app, &config)?
        .visible(false)
        .min_inner_size(min.width, min.height)
        .inner_size(config.width.max(min.width), config.height.max(min.height));
    let window = builder.build()?;
    window.set_zoom(z)?;
    #[cfg(target_os = "macos")]
    place_traffic_lights(&window.as_ref().window(), z);
    if show {
        window.show()?;
    }
    Ok(window)
}

/// Zoom one window to `z` and grow its minimum size, and the window itself
/// if it's now smaller than that.
fn apply_to(window: &WebviewWindow, z: f64) -> tauri::Result<()> {
    window.set_zoom(z)?;
    let monitor = window.current_monitor()?;
    let min = min_size(z, monitor.as_ref());
    window.set_min_size(Some(min))?;
    if window.is_fullscreen()? || window.is_maximized()? {
        return Ok(());
    }
    let scale = window.scale_factor()?;
    let size = window.inner_size()?.to_logical::<f64>(scale);
    if size.width >= min.width && size.height >= min.height {
        return Ok(());
    }
    let grown = LogicalSize::new(size.width.max(min.width), size.height.max(min.height));
    window.set_size(grown)?;
    // Keep the grown window inside the work area.
    if let Some(m) = monitor {
        let area = m.work_area();
        let pos = window.outer_position()?;
        let outer = window.outer_size()?;
        let max_x = area.position.x + area.size.width as i32 - outer.width as i32;
        let max_y = area.position.y + area.size.height as i32 - outer.height as i32;
        let x = pos.x.min(max_x).max(area.position.x);
        let y = pos.y.min(max_y).max(area.position.y);
        if (x, y) != (pos.x, pos.y) {
            window.set_position(tauri::PhysicalPosition::new(x, y))?;
        }
    }
    Ok(())
}

/// Save `z` (snapped to a step), apply it to every window, update the menu
/// and tell the pages.
pub fn set(app: &AppHandle, z: f64) -> f64 {
    let z = snap(z);
    let state = app.state::<InterfaceSize>();
    state.save(z);
    for window in app.webview_windows().values() {
        if let Err(e) = apply_to(window, z) {
            log::warn!("couldn't apply interface size: {e}");
        }
        #[cfg(target_os = "macos")]
        place_traffic_lights(&window.as_ref().window(), z);
    }
    update_menu(app, z);
    let _ = app.emit(EVENT, z);
    z
}

/// One step up (`1`), down (`-1`), or back to 100% (`0`). Stops at the ends.
pub fn step(app: &AppHandle, delta: i32) -> f64 {
    let current = app.state::<InterfaceSize>().get();
    let next = match delta {
        0 => 1.0,
        d => {
            let i = index(current) as i32 + d.signum();
            STEPS[i.clamp(0, STEPS.len() as i32 - 1) as usize]
        }
    };
    if (next - current).abs() < 1e-9 {
        return current;
    }
    set(app, next)
}

/// View menu items: Reset Zoom, Zoom In, Zoom Out. Each is off where it
/// would do nothing, so the menu shows the same value as the row. Tauri
/// 2.13 parses accelerators by physical key and drops "CmdOrCtrl++", so
/// Zoom In shows ⌘=; the page takes ⌘+ too (lib/cirrus/interface-size.ts).
pub fn menu_items(app: &AppHandle) -> tauri::Result<[MenuItem<Wry>; 3]> {
    let z = app.state::<InterfaceSize>().get();
    let i = index(z);
    let items = [
        MenuItem::with_id(app, MENU_RESET, "Reset Zoom", i != 0, Some("CmdOrCtrl+0"))?,
        MenuItem::with_id(app, MENU_IN, "Zoom In", i + 1 < STEPS.len(), Some("CmdOrCtrl+="))?,
        MenuItem::with_id(app, MENU_OUT, "Zoom Out", i != 0, Some("CmdOrCtrl+-"))?,
    ];
    *app.state::<InterfaceSize>().menu.lock().unwrap() = Some(items.clone());
    Ok(items)
}

fn update_menu(app: &AppHandle, z: f64) {
    let i = index(z);
    if let Some([reset, bigger, smaller]) = app.state::<InterfaceSize>().menu.lock().unwrap().as_ref() {
        let _ = reset.set_enabled(i != 0);
        let _ = bigger.set_enabled(i + 1 < STEPS.len());
        let _ = smaller.set_enabled(i != 0);
    }
}

#[tauri::command]
pub fn interface_size_get(state: tauri::State<'_, InterfaceSize>) -> f64 {
    state.get()
}

#[tauri::command]
pub fn interface_size_set(app: AppHandle, factor: f64) -> f64 {
    set(&app, factor)
}

/// `delta`: 1 larger, -1 smaller, 0 back to 100%.
#[tauri::command]
pub fn interface_size_step(app: AppHandle, delta: i32) -> f64 {
    step(&app, delta)
}
