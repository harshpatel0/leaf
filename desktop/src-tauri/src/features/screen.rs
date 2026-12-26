//! The phone's screen, in a window of its own. mirror/ does the talking to it, through adb; here is which phone, the window, and your PIN.

use std::{
    path::PathBuf,
    sync::{Mutex, MutexGuard},
    time::Duration,
};

use leafdesk_mirror::{is_locked, lock as lock_phone, pair_by_code, pair_by_qr, unlock, Adb, Control, Desktop, Found, Input, Options, PairingCode, Screen, State as PhoneState, Unlocked};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{
    ipc::{Channel, InvokeResponseBody},
    path::BaseDirectory,
    AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tokio::{sync::watch, task::JoinHandle};

use crate::{
    locks::{Area, Locks},
    pins,
    running::{running, Started},
};

const WINDOW: &str = "screen";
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
    size: u16,
    /// Millions of bits a second.
    rate: u32,
    sound: bool,
    /// The phone's own screen goes dark meanwhile.
    dark: bool,
    /// How Leaf looks, for the window to pass to the new one.
    look: Value,
}

/// `ScreenAbout` in ui/link/host.ts.
#[derive(Serialize)]
pub struct About {
    name: String,
    desktop: bool,
    look: Value,
    sound: bool,
    dark: bool,
    /// Its PIN is.
    remembered: bool,
    /// Why its PIN can't be. None: it can.
    unable: Option<&'static str>,
}

struct Live {
    /// What adb calls it for now.
    serial: String,
    control: Control,
    playing: JoinHandle<()>,
    /// The phone's been told its screen is open here.
    _told: Told,
}

/// Leaf shows on the phone that its screen is open here, for as long as this is kept. It can't tell by itself: this goes through adb.
struct Told {
    app: AppHandle,
    phone: String,
}

impl Told {
    fn new(app: AppHandle, phone: String, desktop: bool) -> Self {
        let told = Self { app, phone };
        told.say(Some(if desktop { "desktop" } else { "phone" }));
        told
    }

    /// `DeskScreen` in src/desk/format.ts. A phone that isn't connected to LeafDesk itself doesn't hear.
    fn say(&self, view: Option<&str>) {
        if let Ok(running) = running(&self.app.state::<Started>()) {
            running.desk.send(&self.phone, serde_json::json!({ "t": "screen", "view": view }));
        }
    }
}

impl Drop for Told {
    fn drop(&mut self) {
        self.say(None);
    }
}

impl Drop for Live {
    fn drop(&mut self) {
        // It lets go of its connections, and the phone stops.
        self.playing.abort();
    }
}

#[derive(Default)]
struct Inner {
    target: Option<Target>,
    live: Option<Live>,
}

pub struct Screens {
    adb: Adb,
    server: PathBuf,
    inner: Mutex<Inner>,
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
    app.manage(Screens { adb: Adb::new(adb), server: tool("scrcpy-server")?, inner: Mutex::default(), code: watch::channel(0).0, shown: Mutex::default(), unlocking: tokio::sync::Mutex::default() });
    Ok(())
}

/// Phones whose screen can be had, or soon.
#[tauri::command]
pub async fn screen_phones(screens: State<'_, Screens>, locks: State<'_, Locks>) -> Result<Vec<Found>, String> {
    locks.check(Area::Screen)?;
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

/// Not a plain command: on Windows, a window made in one of those never shows.
#[tauri::command]
pub async fn open_screen(app: AppHandle, screens: State<'_, Screens>, locks: State<'_, Locks>, target: Target) -> Result<(), String> {
    locks.check(Area::Screen)?;
    if target.app.as_deref().is_some_and(|name| !is_package(name)) {
        return Err("That app can’t be opened from here".into());
    }
    if let Some(window) = app.get_webview_window(WINDOW) {
        let same = lock(&screens.inner).target.as_ref().is_some_and(|before| before.hardware == target.hardware && before.desktop == target.desktop);
        if same {
            if let Some(name) = target.app {
                let control = {
                    let mut inner = lock(&screens.inner);
                    let control = inner.live.as_ref().map(|live| live.control.clone());
                    // Still connecting: it's opened once that's done.
                    if let (None, Some(target)) = (&control, &mut inner.target) {
                        target.app = Some(name.clone());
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
        window.destroy().map_err(|e| e.to_string())?;
    }
    let title = target.name.clone();
    let (width, height) = if target.desktop { desktop_size(&app) } else { (420.0, 860.0) };
    *lock(&screens.inner) = Inner { target: Some(target), live: None };
    let window = WebviewWindowBuilder::new(&app, WINDOW, WebviewUrl::default()).title(title).inner_size(width, height).min_inner_size(340.0, 340.0).center();
    #[cfg(not(target_os = "macos"))]
    let window = window.decorations(false).shadow(true);
    #[cfg(target_os = "macos")]
    let window = window.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
    let window = window.build().map_err(|e| e.to_string())?;
    let app = app.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::Destroyed = event {
            // Unless there's another by now.
            if app.get_webview_window(WINDOW).is_none() {
                lock(&app.state::<Screens>().inner).live = None;
            }
        }
    });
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

fn target(screens: &Screens) -> Result<Target, String> {
    lock(&screens.inner).target.clone().ok_or_else(|| "No phone was chosen".into())
}

#[tauri::command]
pub async fn screen_about(screens: State<'_, Screens>) -> Result<About, String> {
    let Target { name, desktop, look, sound, dark, hardware, .. } = target(&screens)?;
    // The keychain can take its time.
    let remembered = tauri::async_runtime::spawn_blocking(move || pins::get(&hardware).is_some()).await.unwrap_or(false);
    Ok(About { name, desktop, look, sound, dark, remembered, unable: pins::unable() })
}

/// Shows it: each piece of the picture and the sound goes to `to` as it comes, and in the end why it stopped. `desktop`: how big
/// that is, if it's one, which only the window knows.
#[tauri::command]
pub async fn start_screen(app: AppHandle, screens: State<'_, Screens>, locks: State<'_, Locks>, to: Channel<InvokeResponseBody>, desktop: Option<Desktop>) -> Result<(), String> {
    locks.check(Area::Screen)?;
    let Target { phone, hardware, size, rate, sound, dark, name, desktop: wanted, .. } = target(&screens)?;
    let desktop = desktop.filter(|_| wanted);
    if wanted && desktop.is_none() {
        return Err("This window has no size yet".into());
    }
    lock(&screens.inner).live = None;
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
    let told = Told::new(app, phone, wanted);
    let opening = {
        let mut inner = lock(&screens.inner);
        inner.live = Some(Live { serial, control: control.clone(), playing, _told: told });
        inner.target.as_mut().and_then(|target| target.app.take())
    };
    if let Some(name) = opening {
        control.send(&[Input::App { name }]).await?;
    }
    Ok(())
}

fn live(screens: &Screens) -> Result<(String, Control), String> {
    lock(&screens.inner).live.as_ref().map(|live| (live.serial.clone(), live.control.clone())).ok_or_else(|| "Your phone’s screen isn’t connected".into())
}

#[tauri::command]
pub async fn screen_input(screens: State<'_, Screens>, inputs: Vec<Input>) -> Result<(), String> {
    live(&screens)?.1.send(&inputs).await
}

/// By its name, on the desktop.
#[tauri::command]
pub async fn screen_app(screens: State<'_, Screens>, name: String) -> Result<(), String> {
    let control = live(&screens)?.1;
    control.open_app(&name).await
}

/// Its server, which runs on the phone.
fn scrcpy(screens: &Screens) -> Result<Vec<u8>, String> {
    std::fs::read(&screens.server).map_err(|_| "This LeafDesk has no scrcpy in it. Install it again".into())
}

/// Whether the phone's lock screen is in the way.
#[tauri::command]
pub async fn screen_locked(screens: State<'_, Screens>) -> Result<bool, String> {
    let serial = live(&screens)?.0;
    Ok(is_locked(&screens.adb, &serial).await?.showing)
}

/// Without a PIN, the one that's remembered is used, if there is one. `check`: locks the phone first, to see whether the PIN is right.
#[tauri::command]
pub async fn unlock_screen(screens: State<'_, Screens>, locks: State<'_, Locks>, pin: Option<String>, remember: bool, check: Option<bool>) -> Result<Unlocked, String> {
    locks.check(Area::Screen)?;
    let _one = screens.unlocking.try_lock().map_err(|_| "Still unlocking")?;
    let (serial, control) = live(&screens)?;
    let Target { hardware, phone, desktop, .. } = target(&screens)?;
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
pub async fn forget_pin(screens: State<'_, Screens>) -> Result<(), String> {
    let hardware = target(&screens)?.hardware;
    tauri::async_runtime::spawn_blocking(move || pins::forget(&hardware)).await.map_err(|e| e.to_string())?
}

/// After everything's been locked: a screen that's locked too doesn't stay open.
pub fn shut(app: &AppHandle) {
    let locks = app.state::<Locks>();
    if locks.is_shut(Area::Screen) || locks.is_shut(Area::App) {
        if let Some(window) = app.get_webview_window(WINDOW) {
            let _ = window.destroy();
        }
    }
}

/// As LeafDesk closes.
pub fn stop(app: &AppHandle) {
    let screens = app.state::<Screens>();
    lock(&screens.inner).live = None;
    tauri::async_runtime::block_on(screens.adb.stop());
}

#[cfg(test)]
mod tests {
    use super::is_package;

    #[test]
    fn only_packages_are_opened() {
        assert!(is_package("com.example.some_app2"));
        for name in ["?clock", "+com.example.app", "clock", "com.example.app; reboot", "web:com.example/1"] {
            assert!(!is_package(name), "{name}");
        }
    }
}
