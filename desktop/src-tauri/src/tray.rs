//! LeafDesk's icons in the tray, and the small window a click on each brings up: At a Glance, notifications and cards for its own
//! (ui/tray/), and the phone's apps for the other. It goes as soon as you're elsewhere. On Windows, the apps can have a button in the
//! taskbar too (taskbar.rs).

use std::{
    fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicUsize, Ordering},
        Mutex, MutexGuard,
    },
    time::{Duration, Instant},
};

use serde_json::json;
use tauri::{
    menu::{Menu, MenuItem},
    image::Image,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::Color,
    AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};

use crate::{running::shown, window};

/// A small window with an icon of its own.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Popup {
    Glance,
    Apps,
}

/// Their windows' names, which their icons have too.
pub const WINDOWS: [&str; 2] = [Popup::Glance.name(), Popup::Apps.name()];

impl Popup {
    const ALL: [Popup; 2] = [Popup::Glance, Popup::Apps];

    const fn name(self) -> &'static str {
        match self {
            Popup::Glance => "tray",
            Popup::Apps => "apps",
        }
    }

    const fn title(self) -> &'static str {
        match self {
            Popup::Glance => "LeafDesk",
            Popup::Apps => "Android app launcher",
        }
    }

    const fn size(self) -> (f64, f64) {
        match self {
            Popup::Glance => (380.0, 780.0),
            Popup::Apps => (456.0, 660.0),
        }
    }

    /// Leaf is shaped like a phone.
    fn size_in(self, classic: bool) -> (f64, f64) {
        match self {
            Popup::Glance if !classic => (400.0, 840.0),
            _ => self.size(),
        }
    }
}

/// Between it and the edges of the screen.
const GAP: f64 = 12.0;
/// Pressing the icon takes you out of the window, which hides it before the click is heard. This soon after, that's what happened.
const JUST_NOW: Duration = Duration::from_millis(300);
/// Coming up from the taskbar, the apps' window loses the focus and gets it back a few times, so whether you've left is only looked at once
/// it's been up this long, and a moment after it seems so.
#[cfg(windows)]
const SETTLE: Duration = Duration::from_millis(800);
#[cfg(windows)]
const MOMENT: Duration = Duration::from_millis(120);

#[derive(Default)]
pub struct Tray {
    glance: Mutex<Inner>,
    apps: Mutex<Inner>,
    /// Something of the system's is in front that belongs to one of them, such as the box asking that it's you.
    held: AtomicUsize,
    /// The apps have a button in the taskbar.
    taskbar: AtomicBool,
    /// The window has the classic list in it, not Leaf (`trayStyle` in ui/link/prefs.ts).
    classic: AtomicBool,
}

#[derive(Default)]
struct Inner {
    /// Where the icon was when it was last clicked. Linux doesn't say.
    icon: Option<Area>,
    hidden: Option<Instant>,
    /// Whether it's up, as far as we know. If it is and this isn't, Windows brought it up, from the taskbar.
    up: bool,
    /// Since when.
    #[cfg(windows)]
    since: Option<Instant>,
    /// It was open as the icon was pressed, so the click closes it.
    closing: bool,
}

impl Tray {
    fn lock(&self, popup: Popup) -> MutexGuard<'_, Inner> {
        let inner = match popup {
            Popup::Glance => &self.glance,
            Popup::Apps => &self.apps,
        };
        inner.lock().unwrap_or_else(|e| e.into_inner())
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

    fn holds(&self, x: f64, y: f64) -> bool {
        x >= self.x && x < self.x + self.width && y >= self.y && y < self.y + self.height
    }
}

pub fn set_up(app: &AppHandle) -> tauri::Result<()> {
    app.manage(Tray::default());
    // Kept here too: the taskbar can ask for a window before any has said.
    app.state::<Tray>().classic.store(classic_file(app).is_some_and(|file| file.exists()), Ordering::SeqCst);
    let item = |id: &str, words: &str| MenuItem::with_id(app, id, words, true, None::<&str>);
    let (glance, apps) = (item("glance", "Cards and notifications")?, item("apps", Popup::Apps.title())?);
    let (open, quit) = (item("open", "Open LeafDesk")?, item("quit", "Quit")?);
    add(app, Popup::Glance, &Menu::with_items(app, &[&glance, &apps, &open, &quit])?)?;
    // Without this one there's still the menu.
    if let Err(why) = Menu::with_items(app, &[&apps, &open]).and_then(|menu| add(app, Popup::Apps, &menu)) {
        eprintln!("the apps' icon: {why}");
    }
    #[cfg(windows)]
    follow_taskbar(app);
    // Hears the menus of both.
    app.on_menu_event(|app, event| match event.id().as_ref() {
        "glance" => show(app, Popup::Glance),
        "apps" => show_apps(app),
        "open" => window::open(app),
        "quit" => app.exit(0),
        _ => {}
    });
    Ok(())
}

fn add(app: &AppHandle, popup: Popup, menu: &Menu<tauri::Wry>) -> tauri::Result<()> {
    let mut icon = TrayIconBuilder::with_id(popup.name())
        .tooltip(popup.title())
        .menu(menu)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(move |icon, event| {
            if let TrayIconEvent::Click { rect, button: MouseButton::Left, button_state, .. } = event {
                let (at, size) = (rect.position.to_physical::<f64>(1.0), rect.size.to_physical::<f64>(1.0));
                pressed(icon.app_handle(), popup, button_state, Area { x: at.x, y: at.y, width: size.width, height: size.height });
            }
        });
    if let Some(picture) = picture(app, popup) {
        icon = icon.icon(picture);
    }
    // A Mac then draws it in the menu bar's own colour, whatever that is at the time.
    #[cfg(target_os = "macos")]
    {
        icon = icon.icon_as_template(true);
    }
    icon.build(app)?;
    Ok(())
}

/// An icon's shape, with nothing behind it, in the colour that shows where it sits.
fn picture(app: &AppHandle, popup: Popup) -> Option<Image<'static>> {
    let shape = Image::from_bytes(match popup {
        Popup::Glance => include_bytes!("../icons/tray-leaf.png"),
        Popup::Apps => include_bytes!("../icons/tray-apps.png"),
    })
    .ok()?;
    let tone = if light_bar(app) { 0 } else { 255 };
    let dots = shape.rgba().chunks_exact(4).flat_map(|dot| [tone, tone, tone, dot[3]]).collect();
    Some(Image::new_owned(dots, shape.width(), shape.height()))
}

/// Whether the taskbar is light. It has a setting apart from apps'.
#[cfg(windows)]
fn light_bar(_: &AppHandle) -> bool {
    use windows::core::w;
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
    let (mut value, mut size) = (0u32, 4u32);
    // SAFETY: a number's room for a number.
    let got = unsafe { RegGetValueW(HKEY_CURRENT_USER, THEME, w!("SystemUsesLightTheme"), RRF_RT_REG_DWORD, None, Some((&raw mut value).cast()), Some(&mut size)) };
    got.is_ok() && value == 1
}

#[cfg(windows)]
const THEME: windows::core::PCWSTR = windows::core::w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize");

/// Draws both again whenever Windows' colours change.
#[cfg(windows)]
fn follow_taskbar(app: &AppHandle) {
    use windows::Win32::System::Registry::{RegNotifyChangeKeyValue, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER, KEY_NOTIFY, REG_NOTIFY_CHANGE_LAST_SET};
    let app = app.clone();
    std::thread::spawn(move || {
        let mut key = HKEY::default();
        // SAFETY: the key is kept for as long as it's listened to, which is as long as LeafDesk runs.
        if unsafe { RegOpenKeyExW(HKEY_CURRENT_USER, THEME, None, KEY_NOTIFY, &mut key) }.is_err() {
            return;
        }
        // Waits here until something under it is written.
        while unsafe { RegNotifyChangeKeyValue(key, false, REG_NOTIFY_CHANGE_LAST_SET, None, false) }.is_ok() {
            for popup in Popup::ALL {
                if let (Some(icon), Some(picture)) = (app.tray_by_id(popup.name()), picture(&app, popup)) {
                    let _ = icon.set_icon(Some(picture));
                }
            }
        }
    });
}

/// A Mac colours it itself (`icon_as_template`).
#[cfg(target_os = "macos")]
fn light_bar(_: &AppHandle) -> bool {
    true
}

/// Linux doesn't say what colour its panel is. GNOME's is dark whatever the theme; others' go with it.
#[cfg(target_os = "linux")]
fn light_bar(app: &AppHandle) -> bool {
    let gnome = std::env::var("XDG_CURRENT_DESKTOP").is_ok_and(|desktop| desktop.contains("GNOME"));
    !gnome && app.get_webview_window("main").and_then(|window| window.theme().ok()) == Some(tauri::Theme::Light)
}

fn is_open(app: &AppHandle, popup: Popup) -> bool {
    app.get_webview_window(popup.name()).is_some_and(|window| can_be_seen(&window))
}

/// With a button in the taskbar, it's minimised and not hidden.
fn can_be_seen(window: &WebviewWindow) -> bool {
    window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false)
}

pub fn any_open(app: &AppHandle) -> bool {
    Popup::ALL.into_iter().any(|popup| is_open(app, popup))
}

fn pressed(app: &AppHandle, popup: Popup, state: MouseButtonState, icon: Area) {
    let tray = app.state::<Tray>();
    match state {
        MouseButtonState::Down => {
            let open = is_open(app, popup);
            let mut inner = tray.lock(popup);
            inner.closing = open || inner.hidden.is_some_and(|at| at.elapsed() < JUST_NOW);
        }
        MouseButtonState::Up => {
            let closing = {
                let mut inner = tray.lock(popup);
                inner.icon = Some(icon);
                inner.closing
            };
            if closing { hide(app, popup) } else { show(app, popup) }
        }
    }
}

/// Made the first time it's wanted, and kept: another web page takes a moment to start, and memory.
fn show(app: &AppHandle, popup: Popup) {
    let app = app.clone();
    // Not here: on Windows, a window made while an event is being handled never shows.
    tauri::async_runtime::spawn(async move {
        let window = match app.get_webview_window(popup.name()) {
            Some(window) => window,
            None => match make(&app, popup) {
                Ok(window) => window,
                Err(why) => return eprintln!("the {} window: {why}", popup.name()),
            },
        };
        // First, or it would seem to be Windows that did it.
        {
            let tray = app.state::<Tray>();
            let mut inner = tray.lock(popup);
            inner.up = true;
            #[cfg(windows)]
            {
                inner.since = Some(Instant::now());
            }
        }
        let _ = window.unminimize();
        let _ = place(&app, popup, &window);
        let _ = window.show();
        let _ = window.set_focus();
        shown(&app, popup.name(), true);
    });
}

/// From the taskbar, when their button there is pinned.
pub fn show_apps(app: &AppHandle) {
    let tray = app.state::<Tray>();
    // Leaf has them on its Drawer page. A button in the taskbar can only bring up the window that's its own.
    if !tray.classic.load(Ordering::SeqCst) && !tray.taskbar.load(Ordering::SeqCst) {
        tray.lock(Popup::Glance).icon = by_taskbar(app);
        show(app, Popup::Glance);
        let _ = app.emit_to(Popup::Glance.name(), "desk", json!({ "event": "page", "page": "drawer" }));
        return;
    }
    tray.lock(Popup::Apps).icon = by_taskbar(app);
    show(app, Popup::Apps);
}

/// Where in the taskbar you pressed. Without a mouse, the middle of it.
fn by_taskbar(app: &AppHandle) -> Option<Area> {
    let at = |x: f64, y: f64| Area { x, y, width: 0.0, height: 0.0 };
    if let Ok(mouse) = app.cursor_position() {
        if let Ok(Some(monitor)) = app.monitor_from_point(mouse.x, mouse.y) {
            if !room(&monitor).holds(mouse.x, mouse.y) {
                return Some(at(mouse.x, mouse.y));
            }
        }
    }
    let monitor = app.primary_monitor().ok()??;
    let (place, size) = (monitor.position(), monitor.size());
    Some(at(f64::from(place.x) + f64::from(size.width) / 2.0, f64::from(place.y) + f64::from(size.height) - 1.0))
}

/// Windows brought it up by itself: its button in the taskbar was pressed.
fn brought_up(app: &AppHandle, popup: Popup) {
    let Some(window) = app.get_webview_window(popup.name()) else { return };
    let tray = app.state::<Tray>();
    if !tray.taskbar.load(Ordering::SeqCst) || tray.lock(popup).up || !can_be_seen(&window) {
        return;
    }
    // It was up until you pressed, so that was to put it away.
    let was_up = tray.lock(popup).hidden.is_some_and(|at| at.elapsed() < JUST_NOW);
    if was_up { put_away(app, &window) } else { show_apps(app) }
}

fn make(app: &AppHandle, popup: Popup) -> tauri::Result<WebviewWindow> {
    let (width, height) = popup.size_in(app.state::<Tray>().classic.load(Ordering::SeqCst));
    let window = WebviewWindowBuilder::new(app, popup.name(), WebviewUrl::default())
        .title(popup.title())
        .inner_size(width, height)
        // Windows paints the frame around a window with a shadow white, unless it's one you can resize. It's put back each time it opens.
        .resizable(cfg!(windows))
        .min_inner_size(300.0, 300.0)
        .decorations(false)
        .shadow(true)
        .always_on_top(true)
        .skip_taskbar(popup != Popup::Apps || !app.state::<Tray>().taskbar.load(Ordering::SeqCst))
        .visible(false)
        .background_color(Color(10, 10, 10, 255))
        .build()?;
    #[cfg(windows)]
    if popup == Popup::Apps {
        crate::taskbar::name(&window, popup.title());
        if let Ok(picture) = Image::from_bytes(include_bytes!("../icons/launcher.png")) {
            let _ = window.set_icon(picture);
        }
    }
    let app = app.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::Focused(false) if app.state::<Tray>().held.load(Ordering::SeqCst) == 0 => left(&app, popup),
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            hide(&app, popup);
        }
        // Either can be the first to say so.
        WindowEvent::Focused(true) | WindowEvent::Resized(_) if popup == Popup::Apps => brought_up(&app, popup),
        _ => {}
    });
    Ok(window)
}

/// Its window lost the focus.
fn left(app: &AppHandle, popup: Popup) {
    #[cfg(windows)]
    if popup == Popup::Apps && app.state::<Tray>().taskbar.load(Ordering::SeqCst) {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let up_for = app.state::<Tray>().lock(popup).since.map_or(SETTLE, |at| at.elapsed());
            tokio::time::sleep(SETTLE.saturating_sub(up_for).max(MOMENT)).await;
            let Some(window) = app.get_webview_window(popup.name()) else { return };
            let tray = app.state::<Tray>();
            if !tray.lock(popup).up || tray.held.load(Ordering::SeqCst) > 0 || crate::taskbar::is_front(&window) {
                return;
            }
            if can_be_seen(&window) {
                return hide(&app, popup);
            }
            // Windows has minimised it already, as its button was pressed.
            tray.lock(popup).up = false;
            shown(&app, popup.name(), false);
            window::left(&app);
        });
        return;
    }
    hide(app, popup);
}

/// Whichever is open.
pub fn hide_all(app: &AppHandle) {
    Popup::ALL.into_iter().for_each(|popup| hide(app, popup));
}

fn hide(app: &AppHandle, popup: Popup) {
    if !is_open(app, popup) {
        return;
    }
    if let Some(window) = app.get_webview_window(popup.name()) {
        {
            let tray = app.state::<Tray>();
            let mut inner = tray.lock(popup);
            inner.up = false;
            inner.hidden = Some(Instant::now());
        }
        if popup == Popup::Apps { put_away(app, &window) } else { let _ = window.hide(); }
    }
    shown(app, popup.name(), false);
    window::left(app);
}

/// The apps' window: hidden, or kept in the taskbar.
fn put_away(app: &AppHandle, window: &WebviewWindow) {
    #[cfg(windows)]
    if app.state::<Tray>().taskbar.load(Ordering::SeqCst) {
        return crate::taskbar::minimise(window);
    }
    let _ = (app, window.hide());
}

fn room(monitor: &Monitor) -> Area {
    let area = monitor.work_area();
    Area { x: area.position.x.into(), y: area.position.y.into(), width: area.size.width.into(), height: area.size.height.into() }
}

fn place(app: &AppHandle, popup: Popup, window: &WebviewWindow) -> tauri::Result<()> {
    let tray = app.state::<Tray>();
    // Opened from the other icon's menu: by that one, then.
    let known = tray.lock(popup).icon;
    let icon = known.or_else(|| Popup::ALL.into_iter().find_map(|other| tray.lock(other).icon));
    let on: Option<Monitor> = match icon.map(|icon| icon.centre()) {
        Some((x, y)) => app.monitor_from_point(x, y)?,
        None => None,
    };
    let Some(monitor) = on.map_or_else(|| app.primary_monitor(), |monitor| Ok(Some(monitor)))? else { return Ok(()) };
    let to = beside(icon, room(&monitor), popup.size_in(tray.classic.load(Ordering::SeqCst)), monitor.scale_factor());
    // Where first: moving to another screen can change its size.
    window.set_position(PhysicalPosition::new(to.x.round() as i32, to.y.round() as i32))?;
    window.set_size(PhysicalSize::new(to.width.round() as u32, to.height.round() as u32))
}

/// By the icon, inside what the taskbar leaves of the screen. Without an icon, in the top right corner, where Linux has them.
fn beside(icon: Option<Area>, room: Area, size: (f64, f64), scale: f64) -> Area {
    let gap = GAP * scale;
    let width = (size.0 * scale).min(room.width - 2.0 * gap);
    let height = (size.1 * scale).min(room.height - 2.0 * gap);
    let (left, top) = (room.x + gap, room.y + gap);
    let (right, bottom) = (room.x + room.width - gap - width, room.y + room.height - gap - height);
    let Some((x, y)) = icon.map(|icon| icon.centre()) else { return Area { x: right, y: top, width, height } };
    Area { x: (x - width / 2.0).max(left).min(right), y: if y > room.centre().1 { bottom } else { top }, width, height }
}

/// While this is kept, the tray's windows stay though you're elsewhere.
pub struct Held(AppHandle);

pub fn hold(app: &AppHandle) -> Held {
    app.state::<Tray>().held.fetch_add(1, Ordering::SeqCst);
    Held(app.clone())
}

impl Drop for Held {
    fn drop(&mut self) {
        // Back to it, or it wouldn't notice when you leave.
        if let Some(popup) = Popup::ALL.into_iter().find(|popup| is_open(&self.0, *popup)) {
            if let Some(window) = self.0.get_webview_window(popup.name()) {
                let _ = window.set_focus();
            }
        }
        self.0.state::<Tray>().held.fetch_sub(1, Ordering::SeqCst);
    }
}

/// Which of the two is in the tray's window, so it's shaped for it.
#[tauri::command]
pub fn tray_style(app: AppHandle, leaf: bool) {
    app.state::<Tray>().classic.store(!leaf, Ordering::SeqCst);
    let Some(file) = classic_file(&app) else { return };
    let kept = if leaf { fs::remove_file(file) } else { file.parent().map_or(Ok(()), fs::create_dir_all).and_then(|()| fs::write(file, [])) };
    if let Err(why) = kept {
        if why.kind() != std::io::ErrorKind::NotFound {
            eprintln!("the tray's style: {why}");
        }
    }
}

/// There while you've chosen the classic tray.
fn classic_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_local_data_dir().ok().map(|folder| folder.join("classic-tray"))
}

#[tauri::command]
pub fn hide_tray(app: AppHandle) {
    hide_all(&app);
}

/// Whether the phone's apps have an icon of their own.
#[tauri::command]
pub fn show_apps_icon(app: AppHandle, on: bool) -> Result<(), String> {
    app.tray_by_id(Popup::Apps.name()).map_or(Ok(()), |icon| icon.set_visible(on)).map_err(|e| e.to_string())
}

/// Whether they have a button in the taskbar, which only Windows does: elsewhere it would go with LeafDesk's own. Async, as a window made
/// in a command that isn't never shows.
#[tauri::command]
pub async fn show_apps_taskbar(app: AppHandle, on: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        app.state::<Tray>().taskbar.store(on, Ordering::SeqCst);
        let window = match app.get_webview_window(Popup::Apps.name()) {
            Some(window) => window,
            None if !on => return Ok(()),
            None => make(&app, Popup::Apps).map_err(|e| e.to_string())?,
        };
        window.set_skip_taskbar(!on).map_err(|e| e.to_string())?;
        if can_be_seen(&window) {
            return Ok(());
        }
        if on { crate::taskbar::minimise(&window) } else { crate::taskbar::hide(&window) }
    }
    let _ = (app, on);
    Ok(())
}

/// Asked as a window starts, since it wasn't listening yet when it was shown or hidden.
#[tauri::command]
pub fn is_shown(window: WebviewWindow) -> bool {
    window.is_visible().unwrap_or(true) && (!WINDOWS.contains(&window.label()) || can_be_seen(&window))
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

    const SIZE: (f64, f64) = Popup::Glance.size();
    const ROOM: Area = Area { x: 0.0, y: 0.0, width: 1920.0, height: 1032.0 };
    const fn icon(x: f64, y: f64) -> Option<Area> {
        Some(Area { x, y, width: 24.0, height: 24.0 })
    }

    #[test]
    fn above_a_taskbar_and_below_a_menu_bar() {
        // At the far right, it stays on the screen.
        assert_eq!(beside(icon(1880.0, 1044.0), ROOM, SIZE, 1.0), Area { x: 1528.0, y: 240.0, width: 380.0, height: 780.0 });
        assert_eq!(beside(icon(988.0, 0.0), Area { y: 25.0, ..ROOM }, SIZE, 1.0), Area { x: 810.0, y: 37.0, width: 380.0, height: 780.0 });
        assert_eq!(beside(None, ROOM, SIZE, 1.0), Area { x: 1528.0, y: 12.0, width: 380.0, height: 780.0 });
    }

    #[test]
    fn fits_a_small_screen_and_one_to_the_left() {
        let room = Area { x: -1366.0, y: 0.0, width: 1366.0, height: 728.0 };
        let is = beside(icon(-60.0, 740.0), room, SIZE, 1.25);
        assert_eq!((is.width, is.height, is.y), (475.0, 698.0, 15.0));
        assert_eq!(is.x + is.width, -15.0);
    }
}
