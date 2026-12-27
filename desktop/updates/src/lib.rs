//! Newer LeafDesks and Leaf Installers, from Leaf's releases on GitHub. Each comes signed, and only one signed with the key in its
//! tauri.conf.json is installed. docs/RELEASING.md says how they're made.

use std::{
    sync::{Arc, Mutex, PoisonError},
    time::Duration,
};

use serde::Serialize;
use tauri::{utils::config::BundleType, AppHandle};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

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

/// Whether a newer package would go in. Fedora's rpm turns down one signed with a key it hasn't been given, which it has when Leaf's repo
/// was added, but not when this was only downloaded.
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
/// app was installed. A newer one may not have any for here, such as on a processor nothing is built for, or if you built it yourself.
pub async fn look(app: &AppHandle, found: &Found) -> Result<Option<NewVersion>, String> {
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

/// An update that's here, and goes in when you say.
pub struct Ready {
    update: Update,
    bytes: Vec<u8>,
}

/// Downloads the one that was found. `percent` hears how far along it is.
pub async fn download(found: &Found, percent: impl Fn(u64)) -> Result<Ready, String> {
    let update = found.0.lock().unwrap_or_else(PoisonError::into_inner).clone().ok_or("Look for updates first")?;
    let (mut got, mut said) = (0, 0);
    let bytes = update
        .download(
            |piece, size| {
                got += piece as u64;
                let now = size.filter(|size| *size > 0).map_or(0, |size| got * 100 / size);
                if now > said {
                    said = now;
                    percent(now);
                }
            },
            || {},
        )
        .await
        .map_err(|_| "The update didn’t download. Try again")?;
    Ok(Ready { update, bytes })
}

impl Ready {
    /// Puts it in place and starts it. adb has to have stopped, as a file in use can't be replaced on Windows. There the app ends here, and
    /// the installer opens the new one.
    pub fn install(self, app: &AppHandle) -> Result<(), String> {
        self.update.install(self.bytes).map_err(|_| "The update couldn’t be installed. Try again, or get it from Leaf’s website")?;
        app.restart();
    }
}
