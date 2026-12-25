//! LeafDesk's icon in the tray, and the small window a click on it brings up: At a Glance, notifications and cards (ui/tray/). It goes
//! as soon as you're elsewhere.

use std::{
    sync::{
        atomic::{AtomicUsize, Ordering},
        Mutex, MutexGuard,
    },
    time::{Duration, Instant},
};

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::Color,
    AppHandle, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};

use crate::{running::shown, window};

pub const WINDOW: &str = "tray";
const WIDTH: f64 = 380.0;
const HEIGHT: f64 = 780.0;
/// Between it and the edges of the screen.
const GAP: f64 = 12.0;
/// Pressing the icon takes you out of the window, which hides it before the click is heard. This soon after, that's what happened.
const JUST_NOW: Duration = Duration::from_millis(300);

#[derive(Default)]
pub struct Tray {
    inner: Mutex<Inner>,
    /// Something of the system's is in front that belongs to it, such as Windows Hello.
    held: AtomicUsize,
}

#[derive(Default)]
struct Inner {
    /// Where the icon was when it was last clicked. Linux doesn't say.
    icon: Option<Area>,
    hidden: Option<Instant>,
    /// It was open as the icon was pressed, so the click closes it.
    closing: bool,
}

impl Tray {
    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }
}

/// In physical pixels.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Area {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

impl Area {
    fn centre(&self) -> (f64, f64) {
        (self.x + self.width / 2.0, self.y + self.height / 2.0)
    }
}

pub fn set_up(app: &AppHandle) -> tauri::Result<()> {
    app.manage(Tray::default());
    let glance = MenuItem::with_id(app, "glance", "Cards and notifications", true, None::<&str>)?;
    let open = MenuItem::with_id(app, "open", "Open LeafDesk", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let mut icon = TrayIconBuilder::new()
        .tooltip("LeafDesk")
        .menu(&Menu::with_items(app, &[&glance, &open, &quit])?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "glance" => show(app),
            "open" => window::open(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|icon, event| {
            if let TrayIconEvent::Click { rect, button: MouseButton::Left, button_state, .. } = event {
                let (at, size) = (rect.position.to_physical::<f64>(1.0), rect.size.to_physical::<f64>(1.0));
                pressed(icon.app_handle(), button_state, Area { x: at.x, y: at.y, width: size.width, height: size.height });
            }
        });
    if let Some(picture) = app.default_window_icon() {
        icon = icon.icon(picture.clone());
    }
    icon.build(app)?;
    Ok(())
}

fn is_open(app: &AppHandle) -> bool {
    app.get_webview_window(WINDOW).is_some_and(|window| window.is_visible().unwrap_or(false))
}

fn pressed(app: &AppHandle, state: MouseButtonState, icon: Area) {
    let tray = app.state::<Tray>();
    match state {
        MouseButtonState::Down => {
            let open = is_open(app);
            let mut inner = tray.lock();
            inner.closing = open || inner.hidden.is_some_and(|at| at.elapsed() < JUST_NOW);
        }
        MouseButtonState::Up => {
            let closing = {
                let mut inner = tray.lock();
                inner.icon = Some(icon);
                inner.closing
            };
            if closing { hide(app) } else { show(app) }
        }
    }
}

/// Made the first time it's wanted, and kept: another web page takes a moment to start, and memory.
fn show(app: &AppHandle) {
    let app = app.clone();
    // Not here: on Windows, a window made while an event is being handled never shows.
    tauri::async_runtime::spawn(async move {
        let window = match app.get_webview_window(WINDOW) {
            Some(window) => window,
            None => match make(&app) {
                Ok(window) => window,
                Err(why) => return eprintln!("the tray's window: {why}"),
            },
        };
        let _ = place(&app, &window);
        let _ = window.show();
        let _ = window.set_focus();
        shown(&app, WINDOW, true);
    });
}

fn make(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let window = WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::default())
        .title("LeafDesk")
        .inner_size(WIDTH, HEIGHT)
        // Windows paints the frame around a window with a shadow white, unless it's one you can resize. It's put back each time it opens.
        .resizable(cfg!(windows))
        .min_inner_size(300.0, 300.0)
        .decorations(false)
        .shadow(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .background_color(Color(10, 10, 10, 255))
        .build()?;
    let app = app.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::Focused(false) if app.state::<Tray>().held.load(Ordering::SeqCst) == 0 => hide(&app),
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            hide(&app);
        }
        _ => {}
    });
    Ok(window)
}

pub fn hide(app: &AppHandle) {
    if !is_open(app) {
        return;
    }
    if let Some(window) = app.get_webview_window(WINDOW) {
        let _ = window.hide();
    }
    app.state::<Tray>().lock().hidden = Some(Instant::now());
    shown(app, WINDOW, false);
    window::left(app);
}

fn place(app: &AppHandle, window: &WebviewWindow) -> tauri::Result<()> {
    let icon = app.state::<Tray>().lock().icon;
    let on: Option<Monitor> = match icon.map(|icon| icon.centre()) {
        Some((x, y)) => app.monitor_from_point(x, y)?,
        None => None,
    };
    let Some(monitor) = on.map_or_else(|| app.primary_monitor(), |monitor| Ok(Some(monitor)))? else { return Ok(()) };
    let (area, scale) = (monitor.work_area(), monitor.scale_factor());
    let room = Area { x: area.position.x.into(), y: area.position.y.into(), width: area.size.width.into(), height: area.size.height.into() };
    let to = beside(icon, room, scale);
    // Where first: moving to another screen can change its size.
    window.set_position(PhysicalPosition::new(to.x.round() as i32, to.y.round() as i32))?;
    window.set_size(PhysicalSize::new(to.width.round() as u32, to.height.round() as u32))
}

/// By the icon, inside what the taskbar leaves of the screen. Without an icon, in the top right corner, where Linux has them.
fn beside(icon: Option<Area>, room: Area, scale: f64) -> Area {
    let gap = GAP * scale;
    let width = (WIDTH * scale).min(room.width - 2.0 * gap);
    let height = (HEIGHT * scale).min(room.height - 2.0 * gap);
    let (left, top) = (room.x + gap, room.y + gap);
    let (right, bottom) = (room.x + room.width - gap - width, room.y + room.height - gap - height);
    let Some((x, y)) = icon.map(|icon| icon.centre()) else { return Area { x: right, y: top, width, height } };
    Area { x: (x - width / 2.0).max(left).min(right), y: if y > room.centre().1 { bottom } else { top }, width, height }
}

/// While this is kept, the tray's window stays though you're elsewhere.
pub struct Held(AppHandle);

pub fn hold(app: &AppHandle) -> Held {
    app.state::<Tray>().held.fetch_add(1, Ordering::SeqCst);
    Held(app.clone())
}

impl Drop for Held {
    fn drop(&mut self) {
        // Back to it, or it wouldn't notice when you leave.
        if is_open(&self.0) {
            if let Some(window) = self.0.get_webview_window(WINDOW) {
                let _ = window.set_focus();
            }
        }
        self.0.state::<Tray>().held.fetch_sub(1, Ordering::SeqCst);
    }
}

#[tauri::command]
pub fn hide_tray(app: AppHandle) {
    hide(&app);
}

/// Asked as a window starts, since it wasn't listening yet when it was shown or hidden.
#[tauri::command]
pub fn is_shown(window: WebviewWindow) -> bool {
    window.is_visible().unwrap_or(true)
}

/// From the tray's window to the other.
#[tauri::command]
pub fn open_main(app: AppHandle) {
    window::open(&app);
}

#[tauri::command]
pub fn quit(app: AppHandle) {
    app.exit(0);
}

#[cfg(test)]
mod tests {
    use super::*;

    const ROOM: Area = Area { x: 0.0, y: 0.0, width: 1920.0, height: 1032.0 };
    const fn icon(x: f64, y: f64) -> Option<Area> {
        Some(Area { x, y, width: 24.0, height: 24.0 })
    }

    #[test]
    fn above_a_taskbar_and_below_a_menu_bar() {
        // At the far right, it stays on the screen.
        assert_eq!(beside(icon(1880.0, 1044.0), ROOM, 1.0), Area { x: 1528.0, y: 240.0, width: 380.0, height: 780.0 });
        assert_eq!(beside(icon(988.0, 0.0), Area { y: 25.0, ..ROOM }, 1.0), Area { x: 810.0, y: 37.0, width: 380.0, height: 780.0 });
        assert_eq!(beside(None, ROOM, 1.0), Area { x: 1528.0, y: 12.0, width: 380.0, height: 780.0 });
    }

    #[test]
    fn fits_a_small_screen_and_one_to_the_left() {
        let room = Area { x: -1366.0, y: 0.0, width: 1366.0, height: 728.0 };
        let is = beside(icon(-60.0, 740.0), room, 1.25);
        assert_eq!((is.width, is.height, is.y), (475.0, 698.0, 15.0));
        assert_eq!(is.x + is.width, -15.0);
    }
}
