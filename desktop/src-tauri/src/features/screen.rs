//! The phone's screen, in a window of its own. mirror/ does the talking to it, through adb; here is which phone, the window, and your PIN.

use std::{
    collections::BTreeMap,
    path::PathBuf,
    sync::{Mutex, MutexGuard},
    time::Duration,
};

use leafdesk_mirror::{is_locked, is_open_on, lock as lock_phone, pair_by_code, pair_by_qr, unlock, Adb, Control, Desktop, Found, Input, Options, PairingCode, Screen, State as PhoneState, Unlocked};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{
    ipc::{Channel, InvokeResponseBody},
    path::BaseDirectory,
    AppHandle, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tokio::{sync::watch, task::JoinHandle};

use super::direct::Direct;
use crate::{
    hello,
    locks::{Area, Locks},
    pins,
    running::{running, Started},
    scheme::phone_picture,
};

/// The window with the phone's screen, or a desktop.
const WINDOW: &str = "screen";
/// Those with one app in them: `app-1` and so on.
const APPS: &str = "app-";
/// Each has the phone make another picture.
const MOST_APPS: usize = 5;
/// How long a code to scan is good for.
const SCAN: Duration = Duration::from_secs(300);

/// `ScreenTarget` in ui/link/host.ts: which phone, and how you want it.
#[derive(Clone, Deserialize)]
pub struct Target {
    /// The paired phone this was opened beside.
    phone: String,
    /// The serial number of the one whose screen it is.
    hardware: String,
    name: String,
    /// A desktop beside the phone's own screen, instead of that.
    desktop: bool,
    /// An app to open there, by its package.
    app: Option<String>,
    /// It has a window to itself, and a display of its own on the phone that's always the window's size.
    alone: Option<Alone>,
    size: u16,
    /// Millions of bits a second.
    rate: u32,
    sound: bool,
    /// The phone's own screen goes dark meanwhile.
    dark: bool,
    /// How Leaf looks, for the window to pass to the new one.
    look: Value,
}

#[derive(Clone, Deserialize)]
pub struct Alone {
    package: String,
    name: String,
    /// Its picture, as the phone gives it.
    icon: Option<String>,
    /// How big its window was last time.
    width: f64,
    height: f64,
}

/// `ScreenAbout` in ui/link/host.ts.
#[derive(Serialize)]
pub struct About {
    name: String,
    desktop: bool,
    /// The package of the app that has this window to itself. `name` is that app's.
    app: Option<String>,
    look: Value,
    sound: bool,
    dark: bool,
    /// Its PIN is.
    remembered: bool,
    /// Why its PIN can't be. None: it can.
    unable: Option<&'static str>,
    /// It's waiting for Windows Hello, and nothing has been asked of the phone yet.
    locked: bool,
}

struct Live {
    /// What adb calls it for now.
    serial: String,
    control: Control,
    playing: JoinHandle<()>,
    /// The phone's sound plays in this one.
    sound: bool,
    /// The phone's been told its screen is open here.
    _told: Told,
}

/// Leaf shows on the phone that its screen is open here, for as long as this is kept. It can't tell by itself: this goes through adb.
struct Told {
    app: AppHandle,
    number: u64,
    /// The phone it goes to over WiFi Direct, which has to stay open for it.
    direct: Option<String>,
}

/// What's open of which phone, by a number of each one's own.
#[derive(Default)]
struct Views {
    last: u64,
    open: BTreeMap<u64, (String, &'static str)>,
}

impl Told {
    fn new(app: AppHandle, phone: String, view: &'static str, serial: &str) -> Self {
        let direct = running(&app.state::<Started>()).is_ok_and(|running| running.desk.direct_debugging().iter().any(|place| place.to_string() == serial));
        let number = {
            let screens = app.state::<Screens>();
            let mut views = lock(&screens.views);
            views.last += 1;
            let number = views.last;
            views.open.insert(number, (phone.clone(), view));
            number
        };
        say(&app, &phone, Some(view));
        let direct = direct.then_some(phone);
        if let Some(phone) = &direct {
            app.state::<Direct>().need(phone, &format!("screen {number}"), true);
        }
        Self { app, number, direct }
    }
}

impl Drop for Told {
    fn drop(&mut self) {
        if let Some(phone) = &self.direct {
            self.app.state::<Direct>().need(phone, &format!("screen {}", self.number), false);
        }
        let screens = self.app.state::<Screens>();
        let mut views = lock(&screens.views);
        let Some((phone, _)) = views.open.remove(&self.number) else { return };
        // Another window may still be open.
        let left = views.open.values().rev().find(|(of, _)| *of == phone).map(|(_, view)| *view);
        drop(views);
        say(&self.app, &phone, left);
    }
}

/// `DeskScreen` in src/desk/format.ts. A phone that isn't connected to LeafDesk itself doesn't hear.
fn say(app: &AppHandle, phone: &str, view: Option<&str>) {
    if let Ok(running) = running(&app.state::<Started>()) {
        running.desk.send(phone, serde_json::json!({ "t": "screen", "view": view }));
    }
}

impl Drop for Live {
    fn drop(&mut self) {
        // It lets go of its connections, and the phone stops.
        self.playing.abort();
    }
}

/// A window, and what's in it.
struct Inner {
    target: Target,
    live: Option<Live>,
    /// Windows Hello has said it's you, for this window.
    passed: bool,
}

/// By the window's name.
type Open = BTreeMap<String, Inner>;

pub struct Screens {
    adb: Adb,
    server: PathBuf,
    open: Mutex<Open>,
    views: Mutex<Views>,
    /// The code that's shown now. Another, or none, and waiting for it to be scanned ends.
    code: watch::Sender<u32>,
    shown: Mutex<Option<PairingCode>>,
    /// Held while unlocking: pressing it twice mustn't use up two tries.
    unlocking: tokio::sync::Mutex<()>,
}

impl Screens {
    /// One for all of LeafDesk, so what it started is stopped once.
    pub fn adb(&self) -> Adb {
        self.adb.clone()
    }
}

fn lock<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn set_up(app: &AppHandle) -> tauri::Result<()> {
    let tool = |name: &str| app.path().resolve(format!("tools/{name}"), BaseDirectory::Resource);
    let adb = tool(if cfg!(windows) { "adb.exe" } else { "adb" })?;
    app.manage(Screens { adb: Adb::new(adb), server: tool("scrcpy-server")?, open: Mutex::default(), views: Mutex::default(), code: watch::channel(0).0, shown: Mutex::default(), unlocking: tokio::sync::Mutex::default() });
    Ok(())
}

/// Whether a window still needs Windows Hello before anything's shown in it. An app's own window, when those are locked, asks each time one opens.
fn waits(is_app: bool, apps_locked: bool, passed: bool) -> bool {
    is_app && apps_locked && !passed
}

/// Before a window does anything with the phone. When apps have a lock of their own, that's the one that counts for theirs: you aren't asked twice.
fn check(screens: &Screens, locks: &Locks, window: &WebviewWindow) -> Result<(), String> {
    let (is_app, passed) = {
        let open = lock(&screens.open);
        let inner = open.get(window.label()).ok_or("No phone was chosen")?;
        (inner.target.alone.is_some(), inner.passed)
    };
    let apps_locked = locks.is_on(Area::Apps);
    if waits(is_app, apps_locked, passed) {
        return Err("That’s locked. Unlock it with Windows Hello first".into());
    }
    if is_app && apps_locked { Ok(()) } else { locks.check(Area::Screen) }
}

/// Asks Windows Hello, for the app in this window. False: you said no.
#[tauri::command]
pub async fn unlock_app(app: AppHandle, window: WebviewWindow) -> Result<bool, String> {
    let ask = move || {
        let screens = app.state::<Screens>();
        let name = target(&screens, &window)?.alone.map(|alone| alone.name).ok_or("There’s no app in this window")?;
        let said = hello::is_you(&window, &format!("Open {name}"))?;
        let mut open = lock(&screens.open);
        let Some(inner) = open.get_mut(window.label()) else { return Ok(false) };
        // None: it was busy asking about something else, which says nothing about this.
        inner.passed |= said == Some(true);
        Ok(inner.passed)
    };
    tauri::async_runtime::spawn_blocking(ask).await.map_err(|e| e.to_string())?
}

/// Phones whose screen can be had, or soon.
#[tauri::command]
pub async fn screen_phones(screens: State<'_, Screens>, locks: State<'_, Locks>, started: State<'_, Started>) -> Result<Vec<Found>, String> {
    // Which phones there are is needed before an app's window can ask.
    if !locks.is_on(Area::Apps) {
        locks.check(Area::Screen)?;
    }
    // adb finds phones on the same WiFi itself, but not over WiFi Direct.
    let places = running(&started).map(|running| running.desk.direct_debugging()).unwrap_or_default();
    for place in places {
        let _ = screens.adb.connect(&place.to_string()).await;
    }
    screens.adb.phones().await
}

/// A code for the phone to scan in its wireless debugging settings: an SVG. The one before no longer works.
#[tauri::command]
pub fn screen_code(screens: State<Screens>, locks: State<Locks>) -> Result<String, String> {
    locks.check(Area::Screen)?;
    let code = PairingCode::new()?;
    let qr = code.qr()?;
    *lock(&screens.shown) = Some(code);
    screens.code.send_modify(|number| *number += 1);
    Ok(qr)
}

/// Waits for the code to be scanned. False: another one's shown by now.
#[tauri::command]
pub async fn screen_scanned(screens: State<'_, Screens>) -> Result<bool, String> {
    let Some(code) = lock(&screens.shown).take() else { return Ok(false) };
    let mut other = screens.code.subscribe();
    tokio::select! {
        paired = pair_by_qr(&screens.adb, &code, SCAN) => paired.map(|()| true),
        _ = other.changed() => Ok(false),
    }
}

/// With the numbers the phone shows instead, and its address if it can't be found.
#[tauri::command]
pub async fn screen_pair(screens: State<'_, Screens>, locks: State<'_, Locks>, code: String, address: Option<String>) -> Result<(), String> {
    locks.check(Area::Screen)?;
    pair_by_code(&screens.adb, &code, address.as_deref()).await
}

/// The window that has this already, if it can be used again.
fn window_for(open: &Open, target: &Target) -> Option<String> {
    let same = |inner: &Inner| {
        let of = &inner.target;
        of.hardware == target.hardware && of.desktop == target.desktop && of.alone.as_ref().map(|alone| &alone.package) == target.alone.as_ref().map(|alone| &alone.package)
    };
    open.iter().find(|(_, inner)| same(inner)).map(|(name, _)| name.clone())
}

/// Not a plain command: on Windows, a window made in one of those never shows.
#[tauri::command]
pub async fn open_screen(app: AppHandle, screens: State<'_, Screens>, locks: State<'_, Locks>, target: Target) -> Result<(), String> {
    // An app's window opens locked, when apps have a lock of their own.
    if target.alone.is_none() || !locks.is_on(Area::Apps) {
        locks.check(Area::Screen)?;
    }
    let packages = [target.app.as_deref(), target.alone.as_ref().map(|alone| alone.package.as_str())];
    if packages.into_iter().flatten().any(|name| !is_package(name)) {
        return Err("That app can’t be opened from here".into());
    }
    let already = window_for(&lock(&screens.open), &target);
    if let Some((label, window)) = already.and_then(|label| app.get_webview_window(&label).map(|window| (label, window))) {
        if let Some(name) = target.app {
            let control = {
                let mut open = lock(&screens.open);
                let inner = open.get_mut(&label);
                let control = inner.as_ref().and_then(|inner| inner.live.as_ref()).map(|live| live.control.clone());
                // Still connecting: it's opened once that's done.
                if let (None, Some(inner)) = (&control, inner) {
                    inner.target.app = Some(name.clone());
                }
                control
            };
            if let Some(control) = control {
                control.send(&[Input::App { name }]).await?;
            }
        }
        let _ = window.unminimize();
        return window.set_focus().map_err(|e| e.to_string());
    }
    let label = if target.alone.is_some() {
        let free = (1..=MOST_APPS).map(|n| format!("{APPS}{n}")).find(|label| app.get_webview_window(label).is_none());
        free.ok_or("That’s as many of your phone’s apps as can be open at once. Close one first")?
    } else {
        if let Some(window) = app.get_webview_window(WINDOW) {
            window.destroy().map_err(|e| e.to_string())?;
        }
        WINDOW.to_string()
    };
    let title = target.alone.as_ref().map_or(&target.name, |alone| &alone.name).clone();
    let (width, height) = match &target.alone {
        Some(alone) => (alone.width.clamp(340.0, 8000.0), alone.height.clamp(340.0, 8000.0)),
        None if target.desktop => desktop_size(&app),
        None => (420.0, 860.0),
    };
    let icon = target.alone.as_ref().and_then(|alone| alone.icon.clone()).map(|icon| (target.phone.clone(), icon));
    lock(&screens.open).insert(label.clone(), Inner { target, live: None, passed: false });
    let window = WebviewWindowBuilder::new(&app, &label, WebviewUrl::default()).title(title).inner_size(width, height).min_inner_size(340.0, 340.0);
    // Several in the very same place would hide each other.
    let window = if label.starts_with(APPS) { window } else { window.center() };
    #[cfg(not(target_os = "macos"))]
    let window = window.decorations(false).shadow(true);
    #[cfg(target_os = "macos")]
    let window = window.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
    let window = match window.build() {
        Ok(window) => window,
        Err(why) => {
            lock(&screens.open).remove(&label);
            return Err(why.to_string());
        }
    };
    let closing = app.clone();
    window.on_window_event(move |event| {
        // Unless there's another by now.
        if matches!(event, WindowEvent::Destroyed) && closing.get_webview_window(&label).is_none() {
            let closed = lock(&closing.state::<Screens>().open).remove(&label);
            drop(closed);
        }
    });
    // The app's own, for the taskbar.
    if let Some((phone, icon)) = icon {
        if let Some(picture) = phone_picture(&app, &phone, &icon, "").await {
            if let Ok(picture) = tauri::image::Image::from_bytes(&picture.bytes) {
                let _ = window.set_icon(picture);
            }
        }
    }
    Ok(())
}

/// Most of this computer's screen.
fn desktop_size(app: &AppHandle) -> (f64, f64) {
    let screen = app.primary_monitor().ok().flatten().map(|monitor| monitor.size().to_logical::<f64>(monitor.scale_factor()));
    screen.map_or((1280.0, 800.0), |screen| ((screen.width * 0.8).min(1600.0), (screen.height * 0.8).min(1000.0)))
}

/// A name for an app and nothing else: scrcpy gives some other signs a meaning.
fn is_package(name: &str) -> bool {
    name.len() < 256 && name.contains('.') && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_')
}

fn target(screens: &Screens, window: &WebviewWindow) -> Result<Target, String> {
    lock(&screens.open).get(window.label()).map(|inner| inner.target.clone()).ok_or_else(|| "No phone was chosen".into())
}

#[tauri::command]
pub async fn screen_about(window: WebviewWindow, screens: State<'_, Screens>, locks: State<'_, Locks>) -> Result<About, String> {
    let passed = lock(&screens.open).get(window.label()).is_some_and(|inner| inner.passed);
    let Target { name, desktop, look, sound, dark, hardware, alone, .. } = target(&screens, &window)?;
    let (name, app) = alone.map_or((name, None), |alone| (alone.name, Some(alone.package)));
    let locked = waits(app.is_some(), locks.is_on(Area::Apps), passed);
    // The keychain can take its time.
    let remembered = tauri::async_runtime::spawn_blocking(move || pins::get(&hardware).is_some()).await.unwrap_or(false);
    Ok(About { name, desktop, app, look, sound, dark, remembered, unable: pins::unable(), locked })
}

/// Shows it: each piece of the picture and the sound goes to `to` as it comes, and in the end why it stopped. `desktop`: how big
/// that is, if it's one, which only the window knows.
#[tauri::command]
pub async fn start_screen(app: AppHandle, window: WebviewWindow, screens: State<'_, Screens>, locks: State<'_, Locks>, to: Channel<InvokeResponseBody>, desktop: Option<Desktop>) -> Result<(), String> {
    check(&screens, &locks, &window)?;
    let Target { phone, hardware, size, rate, sound, dark, name, desktop: wanted, alone, .. } = target(&screens, &window)?;
    let label = window.label();
    let desktop = desktop.filter(|_| wanted).map(|desktop| Desktop { bare: alone.is_some(), ..desktop });
    if wanted && desktop.is_none() {
        return Err("This window has no size yet".into());
    }
    let sound = {
        let mut open = lock(&screens.open);
        if let Some(inner) = open.get_mut(label) {
            inner.live = None;
        }
        // Each would play all of it.
        sound && !open.values().any(|inner| inner.target.hardware == hardware && inner.live.as_ref().is_some_and(|live| live.sound))
    };
    let found = screens.adb.phones().await?.into_iter().find(|phone| phone.hardware == hardware && phone.state == PhoneState::Ready);
    let serial = found.ok_or_else(|| format!("{name} isn’t connected. Is it on, and near?"))?.serial;
    let server = scrcpy(&screens)?;
    // scrcpy cuts each side of a desktop to this by itself, which would squash it. The window asks for one that's small enough (desktop.ts).
    let size = if desktop.is_some() { 0 } else { size };
    let options = Options { size, rate: rate.clamp(1, 50) * 1_000_000, sound, desktop };
    let screen = Screen::open(&screens.adb, &serial, &server, &options).await?;
    let control = screen.control.clone();
    if dark {
        control.send(&[Input::Light { on: false }]).await?;
    }
    let playing = tokio::spawn(async move {
        let pieces = to.clone();
        let why = screen.play(move |piece| pieces.send(InvokeResponseBody::Raw(piece)).is_ok()).await;
        let _ = to.send(InvokeResponseBody::Json(serde_json::json!({ "ended": why }).to_string()));
    });
    let view = match (&alone, wanted) {
        (Some(_), _) => "app",
        (None, true) => "desktop",
        (None, false) => "phone",
    };
    let told = Told::new(app, phone, view, &serial);
    let live = Live { serial, control: control.clone(), playing, sound, _told: told };
    let opening = {
        let mut open = lock(&screens.open);
        // It was closed meanwhile.
        let Some(inner) = open.get_mut(label) else { return Ok(()) };
        inner.live = Some(live);
        let first = inner.target.app.take();
        // Tried again, its display is a new one, with nothing on it.
        first.or(alone.map(|alone| alone.package))
    };
    if let Some(name) = opening {
        control.send(&[Input::App { name }]).await?;
    }
    Ok(())
}

fn live(screens: &Screens, window: &WebviewWindow) -> Result<(String, Control), String> {
    lock(&screens.open).get(window.label()).and_then(|inner| inner.live.as_ref()).map(|live| (live.serial.clone(), live.control.clone())).ok_or_else(|| "Your phone’s screen isn’t connected".into())
}

#[tauri::command]
pub async fn screen_input(window: WebviewWindow, screens: State<'_, Screens>, inputs: Vec<Input>) -> Result<(), String> {
    live(&screens, &window)?.1.send(&inputs).await
}

/// By its name, on the desktop.
#[tauri::command]
pub async fn screen_app(window: WebviewWindow, screens: State<'_, Screens>, name: String) -> Result<(), String> {
    let control = live(&screens, &window)?.1;
    control.open_app(&name).await
}

/// Whether the app this window's for is still in it. It may have been closed, or opened on the phone itself, which takes it from here.
#[tauri::command]
pub async fn screen_has_app(window: WebviewWindow, screens: State<'_, Screens>) -> Result<bool, String> {
    let (serial, control) = live(&screens, &window)?;
    match (target(&screens, &window)?.alone, control.display()) {
        (Some(alone), Some(display)) => is_open_on(&screens.adb, &serial, display, &alone.package).await,
        _ => Ok(true),
    }
}

/// Opens it here again.
#[tauri::command]
pub async fn screen_app_again(window: WebviewWindow, screens: State<'_, Screens>) -> Result<(), String> {
    let control = live(&screens, &window)?.1;
    match target(&screens, &window)?.alone {
        Some(alone) => control.send(&[Input::App { name: alone.package }]).await,
        None => Ok(()),
    }
}

/// Its server, which runs on the phone.
fn scrcpy(screens: &Screens) -> Result<Vec<u8>, String> {
    std::fs::read(&screens.server).map_err(|_| "This LeafDesk has no scrcpy in it. Install it again".into())
}

/// Whether the phone's lock screen is in the way.
#[tauri::command]
pub async fn screen_locked(window: WebviewWindow, screens: State<'_, Screens>) -> Result<bool, String> {
    let serial = live(&screens, &window)?.0;
    Ok(is_locked(&screens.adb, &serial).await?.showing)
}

/// Without a PIN, the one that's remembered is used, if there is one. `check`: locks the phone first, to see whether the PIN is right.
#[tauri::command]
pub async fn unlock_screen(window: WebviewWindow, screens: State<'_, Screens>, locks: State<'_, Locks>, pin: Option<String>, remember: bool, check: Option<bool>) -> Result<Unlocked, String> {
    self::check(&screens, &locks, &window)?;
    let _one = screens.unlocking.try_lock().map_err(|_| "Still unlocking")?;
    let (serial, control) = live(&screens, &window)?;
    let Target { hardware, phone, desktop, .. } = target(&screens, &window)?;
    let typed = pin.is_some();
    if check == Some(true) && !lock_phone(&screens.adb, &serial).await? {
        return Err("Your phone didn’t lock, so that PIN couldn’t be tried. Lock it yourself, then try again".into());
    }
    let of = hardware.clone();
    let pin = match pin {
        Some(pin) => Some(pin),
        None => tauri::async_runtime::spawn_blocking(move || pins::get(&of)).await.map_err(|e| e.to_string())?,
    };
    // What's typed on a desktop goes to what's open there, never to the lock screen. For that, the phone's own screen is needed for a moment.
    let own = if desktop && pin.is_some() && is_locked(&screens.adb, &serial).await?.showing {
        Some(Screen::open(&screens.adb, &serial, &scrcpy(&screens)?, &Options { size: 320, rate: 1_000_000, sound: false, desktop: None }).await?)
    } else {
        None
    };
    let how = unlock(&screens.adb, &serial, own.as_ref().map_or(&control, |own| &own.control), pin.as_deref()).await?;
    drop(own);
    let after = move || match (how, pin) {
        (Unlocked::OpenWithPin, Some(pin)) if typed && remember => pins::remember(&hardware, &phone, &pin).map_err(|why| format!("Your phone’s unlocked, but its PIN wasn’t remembered: {why}")),
        // It's been changed. Trying it again would only use up your tries.
        (Unlocked::Wrong, Some(_)) if !typed => pins::forget(&hardware),
        _ => Ok(()),
    };
    tauri::async_runtime::spawn_blocking(after).await.map_err(|e| e.to_string())??;
    Ok(how)
}

#[tauri::command]
pub async fn forget_pin(window: WebviewWindow, screens: State<'_, Screens>) -> Result<(), String> {
    let hardware = target(&screens, &window)?.hardware;
    tauri::async_runtime::spawn_blocking(move || pins::forget(&hardware)).await.map_err(|e| e.to_string())?
}

/// After everything's been locked: a screen that's locked too doesn't stay open. Apps in windows of their own do: it was you who opened
/// each, often from the tray, whose window goes as soon as the app's is there.
pub fn shut(app: &AppHandle) {
    let locks = app.state::<Locks>();
    if !locks.is_shut(Area::Screen) && !locks.is_shut(Area::App) {
        return;
    }
    if let Some(window) = app.get_webview_window(WINDOW) {
        let _ = window.destroy();
    }
}

/// As LeafDesk closes.
pub fn stop(app: &AppHandle) {
    let screens = app.state::<Screens>();
    let closed = std::mem::take(&mut *lock(&screens.open));
    drop(closed);
    tauri::async_runtime::block_on(screens.adb.stop());
}

#[cfg(test)]
mod tests {
    use super::{is_package, waits};

    #[test]
    fn only_apps_wait_and_only_until_it_is_you() {
        assert!(waits(true, true, false));
        assert!(!waits(true, true, true));
        assert!(!waits(true, false, false));
        assert!(!waits(false, true, false));
    }

    #[test]
    fn only_packages_are_opened() {
        assert!(is_package("com.example.some_app2"));
        for name in ["?clock", "+com.example.app", "clock", "com.example.app; reboot", "web:com.example/1"] {
            assert!(!is_package(name), "{name}");
        }
    }
}
