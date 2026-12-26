//! Newer LeafDesks, from Leaf's releases on GitHub. Each comes signed, and only one signed with the key in tauri.conf.json is installed.
//! docs/RELEASING.md says how they're made.

use std::{
    sync::{Arc, Mutex, PoisonError},
    time::Duration,
};

use serde::Serialize;
use serde_json::json;
use tauri::{utils::config::BundleType, AppHandle, Manager, State};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

use super::screen;
use crate::running::say;

const WAIT: Duration = Duration::from_secs(20);
/// The end of the fingerprint of site/leaf-packages.asc, which tools/release/release.test.ts checks.
const PACKAGES_KEY: &str = "a1fb2c24";

/// The one that was found last.
#[derive(Default)]
pub struct Found(Mutex<Option<Update>>);

/// `NewVersion` in ui/link/host.ts.
#[derive(Serialize)]
pub struct NewVersion {
    version: String,
    /// There's one for here, which can put itself in place.
    able: bool,
}

pub fn set_up(app: &AppHandle) {
    app.manage(Found::default());
}

/// Whether a newer package would go in. Fedora's rpm turns down one signed with a key it hasn't been given, which it has when Leaf's repo
/// was added, but not when LeafDesk was only downloaded.
async fn takes_ours() -> bool {
    if tauri::utils::platform::bundle_type() != Some(BundleType::Rpm) {
        return true;
    }
    let keys = tauri::async_runtime::spawn_blocking(|| std::process::Command::new("rpm").args(["-q", "gpg-pubkey"]).output()).await;
    matches!(keys, Ok(Ok(said)) if String::from_utf8_lossy(&said.stdout).contains(PACKAGES_KEY))
}

/// None: this is the newest.
///
/// A release has one file for each system, processor and kind of package, and the updater only takes the one that matches how this
/// LeafDesk was installed. A newer one may not have any for here, such as on a processor nothing is built for, or if you built it yourself.
#[tauri::command]
pub async fn look_for_update(app: AppHandle, found: State<'_, Found>) -> Result<Option<NewVersion>, String> {
    let newest = Arc::new(Mutex::new(None));
    let seen = newest.clone();
    let updater = app
        .updater_builder()
        .version_comparator(move |current, release| {
            let newer = release.version > current;
            if newer {
                *seen.lock().unwrap_or_else(PoisonError::into_inner) = Some(release.version.to_string());
            }
            newer
        })
        .timeout(WAIT)
        .build()
        .map_err(|e| e.to_string())?;
    let checked = updater.check().await;
    let newest = newest.lock().unwrap_or_else(PoisonError::into_inner).take();
    let (update, new) = match (checked, newest) {
        (Ok(Some(update)), _) if !takes_ours().await => (None, Some(NewVersion { version: update.version, able: false })),
        (Ok(update), _) => {
            let new = update.as_ref().map(|update| NewVersion { version: update.version.clone(), able: true });
            (update, new)
        }
        (Err(Error::TargetNotFound(_) | Error::TargetsNotFound(_)), Some(version)) => (None, Some(NewVersion { version, able: false })),
        (Err(_), _) => return Err("Couldn’t look for updates. Try again later".into()),
    };
    *found.0.lock().unwrap_or_else(PoisonError::into_inner) = update;
    Ok(new)
}

/// Downloads the one that was found, puts it in place and starts it. How far along it is comes as `update` events.
#[tauri::command]
pub async fn update(app: AppHandle, found: State<'_, Found>) -> Result<(), String> {
    let update = found.0.lock().unwrap_or_else(PoisonError::into_inner).clone().ok_or("Look for updates first")?;
    let (mut got, mut said) = (0, 0);
    let bytes = update
        .download(
            |piece, size| {
                got += piece as u64;
                let percent = size.filter(|size| *size > 0).map_or(0, |size| got * 100 / size);
                if percent > said {
                    said = percent;
                    say(&app, json!({ "event": "update", "percent": percent }));
                }
            },
            || {},
        )
        .await
        .map_err(|_| "The update didn’t download. Try again")?;
    screen::let_go(&app).await;
    // On Windows LeafDesk ends here, and the installer opens the new one.
    update.install(bytes).map_err(|_| "The update couldn’t be installed. Try again, or get it from Leaf’s website")?;
    app.restart();
}
