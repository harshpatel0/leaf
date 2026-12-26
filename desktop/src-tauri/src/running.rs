use std::{
    error::Error,
    fs, io,
    path::PathBuf,
    sync::{Arc, Mutex, OnceLock},
    thread,
};

use leafdesk_core::{Cache, Desk, DeskEvent};
use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::{
    features::{copies::Copies, direct::Direct},
    keys,
    locks::{Area, Locks},
    pins,
    secrets,
    service_keys::ServiceKeys,
    tray, window,
};

/// Everything the commands work with.
pub struct Running {
    pub desk: Desk,
    pub cache: Cache,
    /// None where there's no clipboard to be had: everything else still works.
    pub copies: Option<Copies>,
}

/// Empty until it's running: the window asks for that (`begin`), and again after anything that was in the way.
#[derive(Default)]
pub struct Started {
    running: OnceLock<Running>,
    beginning: Mutex<()>,
}

/// `Begun` in ui/link/host.ts.
#[derive(Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum Begun {
    Ready,
    /// You've asked for Windows Hello before LeafDesk opens. Nothing's been read or connected yet.
    Locked,
    /// Its secrets can't be reached, or one made.
    NoKeys { why: String },
    Broken { why: String },
}

pub fn running<'a>(started: &'a State<Started>) -> Result<&'a Running, String> {
    started.running.get().ok_or_else(|| "LeafDesk isn’t running yet".into())
}

/// Tells LeafDesk's windows something (`HostEvent` in ui/link/host.ts). Not the one with the phone's screen in it, which has its own way.
pub fn say(app: &AppHandle, event: impl Serialize + Clone) {
    for name in [window::WINDOW].iter().chain(&tray::WINDOWS) {
        let _ = app.emit_to(*name, "desk", event.clone());
    }
}

/// Tells one whether it can be seen: hiding it is something a web page doesn't always notice.
pub fn shown(app: &AppHandle, name: &str, on: bool) {
    let _ = app.emit_to(name, "desk", json!({ "event": "shown", "on": on }));
}

pub fn set_up(app: &AppHandle) -> Result<(), Box<dyn Error>> {
    secrets::set_up(&app.path().app_local_data_dir()?);
    app.manage(Started::default());
    app.manage(Locks::default());
    app.manage(Arc::new(ServiceKeys::default()));
    Ok(())
}

/// Not on the main thread: the window would freeze for as long as the keychain takes to be unlocked.
pub fn begin(app: &AppHandle) -> Begun {
    let started = app.state::<Started>();
    let _one = started.beginning.lock().unwrap_or_else(|e| e.into_inner());
    let locks = app.state::<Locks>();
    if started.running.get().is_none() {
        // Read once: you may have unlocked it since.
        if !locks.is_loaded() {
            if let Err(why) = locks.load() {
                return Begun::NoKeys { why };
            }
        }
        if locks.is_shut(Area::App) {
            return Begun::Locked;
        }
        match run(app) {
            Ok(running) => {
                let _ = started.running.set(running);
            }
            Err(stopped) => return stopped,
        }
    }
    if locks.is_shut(Area::App) { Begun::Locked } else { Begun::Ready }
}

fn run(app: &AppHandle) -> Result<Running, Begun> {
    let broken = |why: String| Begun::Broken { why: format!("LeafDesk couldn’t start: {why}") };
    let (identity, cache_key) = keys::load().map_err(|why| Begun::NoKeys { why })?;
    let folder: PathBuf = app.path().app_local_data_dir().map_err(|e| broken(e.to_string()))?;
    let ready = || -> io::Result<_> {
        fs::create_dir_all(&folder)?;
        let cache = Cache::open(&folder.join("cards"), &cache_key)?;
        let name = gethostname::gethostname().to_string_lossy().into_owned();
        // On the runtime, which outlives this.
        let (desk, events) = tauri::async_runtime::block_on(async { Desk::start(identity, &folder, name, leafdesk_core::radio()) })?;
        Ok((cache, desk, events))
    };
    let (cache, desk, mut events) = ready().map_err(|e| broken(e.to_string()))?;

    let service_keys = app.state::<Arc<ServiceKeys>>().inner().clone();
    for phone in desk.phones() {
        service_keys.load(&phone.id);
    }
    let (window, kept) = (app.clone(), cache.clone());
    // On a thread of its own: the keychain can keep it waiting, and messages have to stay in order.
    thread::spawn(move || {
        while let Some(mut event) = events.blocking_recv() {
            window.state::<Direct>().heard(&event);
            match &mut event {
                DeskEvent::Unpaired { phone } => {
                    let _ = kept.remove(phone);
                    service_keys.forget(phone);
                    let _ = pins::forget_of(phone);
                }
                DeskEvent::Message { phone, message } => service_keys.heard(phone, message),
                _ => {}
            }
            say(&window, event);
        }
    });
    Ok(Running { desk, cache, copies: Copies::for_window(app) })
}
