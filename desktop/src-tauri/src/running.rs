use std::{
    fs, io,
    path::PathBuf,
    sync::{Arc, OnceLock},
    thread,
};

use leafdesk_core::{Cache, Desk, DeskEvent};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::{features::copies::Copies, keys, service_keys::ServiceKeys};

/// Everything the commands work with.
pub struct Running {
    pub desk: Desk,
    pub cache: Cache,
    /// None where there's no clipboard to be had: everything else still works.
    pub copies: Option<Copies>,
}

/// Running, or why not: the window says so. Empty while the system asks to unlock its keychain, which can take a while.
pub type Started = Arc<OnceLock<Result<Running, String>>>;

pub fn running<'a>(started: &'a State<Started>) -> Result<&'a Running, String> {
    started.get().ok_or("LeafDesk is still starting")?.as_ref().map_err(Clone::clone)
}

/// Tells the window something (`HostEvent` in ui/link/host.ts).
pub fn say(app: &AppHandle, event: impl Serialize + Clone) {
    let _ = app.emit_to("main", "desk", event);
}

/// Not on the main thread: the window would freeze for as long as the keychain takes.
pub fn start(app: &AppHandle) {
    let started = Started::default();
    app.manage(started.clone());
    app.manage(Arc::new(ServiceKeys::default()));
    let app = app.clone();
    thread::spawn(move || started.set(run(&app)));
}

fn run(app: &AppHandle) -> Result<Running, String> {
    let (identity, cache_key) = keys::load()?;
    let folder: PathBuf = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    let ready = || -> io::Result<_> {
        fs::create_dir_all(&folder)?;
        let cache = Cache::open(&folder.join("cards"), &cache_key)?;
        let name = gethostname::gethostname().to_string_lossy().into_owned();
        // On the runtime, which outlives this.
        let (desk, events) = tauri::async_runtime::block_on(async { Desk::start(identity, &folder, name) })?;
        Ok((cache, desk, events))
    };
    let (cache, desk, mut events) = ready().map_err(|e| format!("LeafDesk couldn’t start: {e}"))?;

    let service_keys = app.state::<Arc<ServiceKeys>>().inner().clone();
    for phone in desk.phones() {
        service_keys.load(&phone.id);
    }
    let (window, kept) = (app.clone(), cache.clone());
    // On a thread of its own: the keychain can keep it waiting, and messages have to stay in order.
    thread::spawn(move || {
        while let Some(mut event) = events.blocking_recv() {
            match &mut event {
                DeskEvent::Unpaired { phone } => {
                    let _ = kept.remove(phone);
                    service_keys.forget(phone);
                }
                DeskEvent::Message { phone, message } => service_keys.heard(phone, message),
                _ => {}
            }
            say(&window, event);
        }
    });
    Ok(Running { desk, cache, copies: Copies::for_window(app) })
}
