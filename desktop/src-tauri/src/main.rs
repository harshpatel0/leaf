#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! The LeafDesk window. It shows Leaf's own cards (../dist) and passes messages between them and `leafdesk-core`, which does
//! the talking to phones.

mod copies;

use std::{error::Error, fs, io, net::SocketAddr, path::PathBuf, sync::{Arc, OnceLock}};

use copies::Copies;
use leafdesk_core::{Cache, Desk, Identity, Pairing, PhoneState};
use serde_json::{json, Value};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, State, WindowEvent,
};
use tauri_plugin_notification::NotificationExt;

struct Running {
    desk: Desk,
    cache: Cache,
    /// None where there's no clipboard to be had: everything else still works.
    copies: Option<Copies>,
}

/// Running, or why not: the window says so. Empty while the system asks to unlock its keychain, which can take a while.
type Started = Arc<OnceLock<Result<Running, String>>>;

fn running<'a>(started: &'a State<Started>) -> Result<&'a Running, String> {
    started.get().ok_or("LeafDesk is still starting")?.as_ref().map_err(Clone::clone)
}

/// The window asks for these first, and waits here until LeafDesk is running.
#[tauri::command]
async fn phones(state: State<'_, Started>) -> Result<Vec<PhoneState>, String> {
    let started = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || started.wait().as_ref().map(|r| r.desk.phones()).map_err(Clone::clone))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn begin_pairing(state: State<Started>) -> Result<Pairing, String> {
    running(&state)?.desk.begin_pairing().map_err(|e| e.to_string())
}

#[tauri::command]
fn cancel_pairing(state: State<Started>) -> Result<(), String> {
    running(&state)?.desk.cancel_pairing();
    Ok(())
}

#[tauri::command]
fn try_address(state: State<Started>, address: &str) -> Result<(), String> {
    let address: SocketAddr = address.parse().map_err(|_| "That should look like 192.168.1.20:41234".to_string())?;
    running(&state)?.desk.try_address(address);
    Ok(())
}

#[tauri::command]
fn send(state: State<Started>, phone: &str, message: Value) -> Result<bool, String> {
    Ok(running(&state)?.desk.send(phone, message))
}

#[tauri::command]
fn unpair(state: State<Started>, phone: &str) -> Result<(), String> {
    // Its cards go when the core says it's unpaired, whichever side ended it.
    running(&state)?.desk.unpair(phone).map_err(|e| e.to_string())
}

#[tauri::command]
fn cached(state: State<Started>, phone: &str) -> Result<Option<String>, String> {
    Ok(running(&state)?.cache.get(phone))
}

#[tauri::command]
fn keep(state: State<Started>, phone: &str, json: &str) -> Result<(), String> {
    let Running { desk, cache, .. } = running(&state)?;
    // Unpaired a moment ago: nothing of it may be left behind.
    if desk.phones().iter().any(|p| p.id == phone) {
        cache.put(phone, json).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Shows a notification of the phone's as one of this computer's.
#[tauri::command]
fn notify(app: AppHandle, title: &str, body: &str) -> Result<(), String> {
    app.notification().builder().title(title).body(body).show().map_err(|e| e.to_string())
}

/// Whether to pass on what's copied on this computer.
#[tauri::command]
fn share_copies(state: State<Started>, on: bool) -> Result<(), String> {
    if let Some(copies) = &running(&state)?.copies {
        copies.share(on);
    }
    Ok(())
}

#[tauri::command]
fn copy(state: State<Started>, text: String) -> Result<(), String> {
    match &running(&state)?.copies {
        Some(copies) => copies.put(text).map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

/// This computer's key and the cache's, from the system's keychain. They're never kept anywhere else: without a keychain,
/// LeafDesk doesn't run.
fn keys() -> Result<(Identity, [u8; 32]), String> {
    let no_keychain = |e: keyring::Error| format!("LeafDesk keeps its key in your system’s keychain, and couldn’t open it. Unlock it and start LeafDesk again. ({e})");
    let entry = keyring::Entry::new("LeafDesk", "this computer").map_err(no_keychain)?;
    let saved = match entry.get_secret() {
        Ok(saved) => saved,
        Err(keyring::Error::NoEntry) => {
            let mut made = Identity::create().map_err(|e| e.to_string())?.to_bytes().to_vec();
            made.extend(Cache::new_key().map_err(|e| e.to_string())?);
            entry.set_secret(&made).map_err(no_keychain)?;
            made
        }
        Err(e) => return Err(no_keychain(e)),
    };
    let damaged = "LeafDesk’s key in the keychain is damaged. Delete “LeafDesk” there, then pair your phone again.";
    let (identity, cache) = saved.split_at_checked(64).ok_or(damaged)?;
    Ok((Identity::from_bytes(identity).map_err(|_| damaged)?, cache.try_into().map_err(|_| damaged)?))
}

fn start(app: &AppHandle) -> Result<Running, String> {
    let (identity, cache_key) = keys()?;
    let folder: PathBuf = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    let ready = || -> io::Result<_> {
        fs::create_dir_all(&folder)?;
        let cache = Cache::open(&folder.join("cards"), &cache_key)?;
        let name = gethostname::gethostname().to_string_lossy().into_owned();
        // On the runtime, which outlives this.
        let (desk, events) = tauri::async_runtime::block_on(async { Desk::start(identity, &folder, name) })?;
        let window = app.clone();
        let copies = Copies::start(move |text| {
            let _ = window.emit_to("main", "desk", json!({ "event": "copied", "text": text }));
        });
        Ok((Running { desk, cache, copies: copies.ok() }, events))
    };
    let (running, mut events) = ready().map_err(|e| format!("LeafDesk couldn’t start: {e}"))?;

    let (app, cache) = (app.clone(), running.cache.clone());
    tauri::async_runtime::spawn(async move {
        while let Some(event) = events.recv().await {
            if let leafdesk_core::DeskEvent::Unpaired { phone } = &event {
                let _ = cache.remove(phone);
            }
            let _ = app.emit_to("main", "desk", event);
        }
    });
    Ok(running)
}

fn open(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Closing the window leaves LeafDesk here, still showing notifications.
fn tray(app: &AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "open", "Open LeafDesk", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let mut tray = TrayIconBuilder::new().tooltip("LeafDesk").menu(&Menu::with_items(app, &[&show, &quit])?).on_menu_event(|app, event| match event.id().as_ref() {
        "open" => open(app),
        "quit" => app.exit(0),
        _ => {}
    });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

fn main() -> Result<(), Box<dyn Error>> {
    tauri::Builder::default()
        // Two at once would fight over the phone.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| open(app)))
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let started = Started::default();
            app.manage(started.clone());
            let handle = app.handle().clone();
            // Not here: the window would freeze for as long as the keychain takes.
            std::thread::spawn(move || started.set(start(&handle)));
            // Without a place to go, closing the window just quits.
            if tray(app.handle()).is_ok() {
                if let Some(window) = app.get_webview_window("main") {
                    let hiding = window.clone();
                    window.on_window_event(move |event| {
                        if let WindowEvent::CloseRequested { api, .. } = event {
                            api.prevent_close();
                            let _ = hiding.hide();
                        }
                    });
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![phones, begin_pairing, cancel_pairing, try_address, send, unpair, cached, keep, notify, share_copies, copy])
        .build(tauri::generate_context!())?
        .run(|_app, _event| {
            // Its icon in the Dock was clicked.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                open(_app);
            }
        });
    Ok(())
}
