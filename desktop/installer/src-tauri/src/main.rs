#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! Leaf Installer: puts the Leaf it comes with on a phone, through adb, and nothing else. Pairing a phone with a computer is LeafDesk's.

use std::{
    error::Error,
    path::PathBuf,
    sync::atomic::{AtomicUsize, Ordering},
};

use leafdesk_mirror::{has, install as put, pair_by_code, start, Adb, Found, Has, PairingCodes, State as PhoneState};
use serde::{Deserialize, Serialize};
use tauri::{ipc::Channel, path::BaseDirectory, Manager, State};

const LEAF: &str = "com.harshpatel.leaf";

struct Installer {
    adb: Adb,
    codes: PairingCodes,
    apk: PathBuf,
    bundled: Bundled,
    /// Held while it installs.
    busy: tokio::sync::Mutex<()>,
}

/// What get-leaf.mjs noted.
#[derive(Clone, Deserialize, Serialize)]
struct Bundled {
    version: String,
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
fn bundled(installer: State<Installer>) -> Bundled {
    installer.bundled.clone()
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

/// `sent` hears how much of it is on the phone, out of 1.
#[tauri::command]
async fn install(installer: State<'_, Installer>, serial: String, sent: Channel<f64>) -> Result<(), String> {
    let _busy = installer.busy.try_lock().map_err(|_| "It’s already installing")?;
    let apk = tokio::fs::read(&installer.apk).await.map_err(|e| format!("The Leaf that comes with this couldn’t be read. Install Leaf Installer again ({e})"))?;
    let last = AtomicUsize::new(0);
    put(&installer.adb, &serial, &apk, |gone| {
        // A hundred of these are plenty.
        let part = gone * 100 / apk.len();
        if last.swap(part, Ordering::Relaxed) != part {
            let _ = sent.send(part as f64 / 100.0);
        }
    })
    .await
}

#[tauri::command]
async fn open(installer: State<'_, Installer>, serial: String) -> Result<(), String> {
    start(&installer.adb, &serial, LEAF).await
}

fn main() -> Result<(), Box<dyn Error>> {
    tauri::Builder::default()
        .setup(|app| {
            let resource = |name: &str| app.path().resolve(name, BaseDirectory::Resource);
            let adb = resource(if cfg!(windows) { "tools/adb.exe" } else { "tools/adb" })?;
            let bundled = serde_json::from_slice(&std::fs::read(resource("leaf/leaf.json")?)?)?;
            app.manage(Installer { adb: Adb::new(adb), codes: PairingCodes::default(), apk: resource("leaf/leaf.apk")?, bundled, busy: tokio::sync::Mutex::default() });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![bundled, phones, code, scanned, pair, install, open])
        .build(tauri::generate_context!())?
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                tauri::async_runtime::block_on(app.state::<Installer>().adb.stop());
            }
        });
    Ok(())
}
