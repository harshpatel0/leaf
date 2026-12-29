#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! Leaf Installer: gets the newest Leaf and puts it on a phone, through adb, and nothing else. Pairing a phone with a computer is LeafDesk's.

#[path = "../../../mac_menu.rs"]
mod mac_menu;
mod leaf;

use std::{
    error::Error,
    sync::atomic::{AtomicUsize, Ordering},
};

use leafdesk_mirror::{has, install as put, pair_by_code, start, Adb, Found, Has, PairingCodes, State as PhoneState};
use leafdesk_updates::{choices, download, look, Choices, Found as FoundUpdate, NewVersion};
use serde::Serialize;
use tauri::{ipc::Channel, path::BaseDirectory, AppHandle, Manager, State};

use leaf::{Leaf, Newest};

const LEAF: &str = "com.harshpatel.leaf";

struct Installer {
    adb: Adb,
    codes: PairingCodes,
    leaf: Leaf,
    /// Held while it installs.
    busy: tokio::sync::Mutex<()>,
}

/// `Progress` in ui/host.ts.
#[derive(Clone, Copy, Serialize)]
struct Progress {
    /// It's all here, and going to the phone.
    copying: bool,
    /// Out of 1.
    part: f64,
}

/// Tells the window how far along something is, a hundred times at most.
fn tell(progress: &Channel<Progress>, copying: bool) -> impl Fn(f64) + '_ {
    let last = AtomicUsize::new(usize::MAX);
    move |part| {
        let percent = (part * 100.0) as usize;
        if last.swap(percent, Ordering::Relaxed) != percent {
            let _ = progress.send(Progress { copying, part: percent as f64 / 100.0 });
        }
    }
}

/// `Phone` in ui/host.ts.
#[derive(Serialize)]
struct Phone {
    #[serde(flatten)]
    found: Found,
    /// The Leaf on it. None: it has none, or can't be asked yet.
    leaf: Option<Has>,
}

#[tauri::command]
async fn newest(installer: State<'_, Installer>) -> Result<Newest, String> {
    installer.leaf.newest().await
}

#[tauri::command]
async fn phones(installer: State<'_, Installer>) -> Result<Vec<Phone>, String> {
    let mut phones = Vec::new();
    for mut found in installer.adb.phones().await? {
        let mut leaf = None;
        if found.state == PhoneState::Ready {
            match has(&installer.adb, &found.serial, LEAF).await {
                Ok(there) => leaf = there,
                // Not "it has none": that would offer the wrong thing.
                Err(_) => found.state = PhoneState::Away,
            }
        }
        phones.push(Phone { found, leaf });
    }
    Ok(phones)
}

/// For the phone to scan in its wireless debugging settings: an SVG.
#[tauri::command]
fn code(installer: State<Installer>) -> Result<String, String> {
    installer.codes.show()
}

#[tauri::command]
async fn scanned(installer: State<'_, Installer>) -> Result<bool, String> {
    installer.codes.scanned(&installer.adb).await
}

#[tauri::command]
async fn pair(installer: State<'_, Installer>, code: String, address: Option<String>) -> Result<(), String> {
    pair_by_code(&installer.adb, &code, address.as_deref()).await
}

#[tauri::command]
async fn install(installer: State<'_, Installer>, serial: String, progress: Channel<Progress>) -> Result<(), String> {
    let _busy = installer.busy.try_lock().map_err(|_| "It’s already installing")?;
    let apk = installer.leaf.apk(tell(&progress, false)).await?;
    let copied = tell(&progress, true);
    copied(0.0);
    put(&installer.adb, &serial, &apk, |gone| copied(gone as f64 / apk.len() as f64)).await
}

#[tauri::command]
async fn open(installer: State<'_, Installer>, serial: String) -> Result<(), String> {
    start(&installer.adb, &serial, LEAF).await
}

/// updates.ts, as this was built.
#[tauri::command]
fn update_choices() -> Choices {
    choices()
}

/// A newer Leaf Installer. None: this is the newest.
#[tauri::command]
async fn look_for_update(app: AppHandle, found: State<'_, FoundUpdate>) -> Result<Option<NewVersion>, String> {
    look(&app, &found, "leaf-installer.json").await
}

/// Puts it in this one's place and starts it. `percent` is how much has downloaded.
#[tauri::command]
async fn update(app: AppHandle, installer: State<'_, Installer>, found: State<'_, FoundUpdate>, percent: Channel<u64>) -> Result<(), String> {
    let _busy = installer.busy.try_lock().map_err(|_| "It’s installing Leaf. Try again when that’s done")?;
    let ready = download(&found, |now| drop(percent.send(now))).await?;
    installer.adb.stop().await;
    ready.install(&app)
}

fn main() -> Result<(), Box<dyn Error>> {
    mac_menu::set(tauri::Builder::default())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let resource = |name: &str| app.path().resolve(name, BaseDirectory::Resource);
            let adb = resource(if cfg!(windows) { "tools/adb.exe" } else { "tools/adb" })?;
            app.manage(Installer { adb: Adb::new(adb), codes: PairingCodes::default(), leaf: Leaf::new()?, busy: tokio::sync::Mutex::default() });
            app.manage(FoundUpdate::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![newest, phones, code, scanned, pair, install, open, update_choices, look_for_update, update])
        .build(tauri::generate_context!())?
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                tauri::async_runtime::block_on(app.state::<Installer>().adb.stop());
            }
        });
    Ok(())
}
