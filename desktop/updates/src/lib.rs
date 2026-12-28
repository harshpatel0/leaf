//! Newer LeafDesks, Leaf Installers and Leaf Runtimes, from Leaf's releases on GitHub. Each comes signed, and only one signed with the key in its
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

/// updates.ts in the main folder, as it was when this was built.
const CHOICES: &str = include_str!("../../../updates.ts");

fn choice(name: &str) -> &'static str {
    let start = format!("export const {name} =");
    let value = CHOICES.lines().find_map(|line| line.strip_prefix(&start)).unwrap_or_default();
    value.split(';').next().unwrap_or_default().trim().trim_matches(['\'', '"'])
}

/// Whether this build updates itself at all.
pub fn on() -> bool {
    choice("LEAF_UPDATES") == "true"
}

/// The folder someone's own build updates from. None: Leaf's releases.
pub fn own_folder() -> Option<&'static str> {
    Some(choice("LEAF_UPDATE_URL").trim_end_matches('/')).filter(|folder| !folder.is_empty())
}

/// `UpdateChoices` in ui/link/host.ts.
#[derive(Serialize)]
pub struct Choices {
    on: bool,
    /// Someone's own folder of releases. None: Leaf's.
    from: Option<&'static str>,
}

pub fn choices() -> Choices {
    Choices { on: on(), from: own_folder() }
}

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

/// None: this is the newest, or updates are off. `about` is this app's file in a release.
///
/// A release has one file for each system, processor and kind of package, and the updater only takes the one that matches how this
/// app was installed. A newer one may not have any for here, such as on a processor nothing is built for, or if you built it yourself.
pub async fn look(app: &AppHandle, found: &Found, about: &str) -> Result<Option<NewVersion>, String> {
    if !on() {
        return Ok(None);
    }
    let newest = Arc::new(Mutex::new(None));
    let seen = newest.clone();
    let mut builder = app.updater_builder();
    if let Some(folder) = own_folder() {
        let address = format!("{folder}/{about}").parse().map_err(|_| "LEAF_UPDATE_URL in updates.ts isn’t an address")?;
        builder = builder.endpoints(vec![address]).map_err(|e| e.to_string())?;
    }
    let updater = builder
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_both_choices() {
        assert!(["true", "false"].contains(&choice("LEAF_UPDATES")));
        assert!(CHOICES.lines().any(|line| line.starts_with("export const LEAF_UPDATE_URL = ")));
    }
}
