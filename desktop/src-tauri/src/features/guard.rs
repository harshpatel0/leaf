//! Starting LeafDesk, locking parts of it until it’s you, and where its secrets are kept.

use std::time::Duration;

use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Manager, WebviewWindow};

use crate::{
    identity, keys,
    locks::{self, Area, Locks},
    pins,
    running::{self, running, say, Begun, Started},
    secrets, service_keys, tray,
};

/// `Guard` in ui/link/host.ts.
#[derive(Serialize)]
pub struct Guard {
    locks: locks::State,
    /// What you're asked with here: "Windows Hello", "Touch ID" and so on.
    method: &'static str,
    /// Why you can't be asked here. None: you can.
    unable: Option<String>,
    /// Secrets are in a plain file, which you accepted.
    unprotected: bool,
}

/// For what waits on you, or on the system.
async fn aside<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(|e| e.to_string())
}

/// Tells the windows what's locked, when that has changed.
pub fn tell(app: &AppHandle) {
    say(app, json!({ "event": "locks", "locks": app.state::<Locks>().state() }));
}

/// What isn't used for a while locks by itself.
pub fn set_up(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut told = app.state::<Locks>().state();
        loop {
            tokio::time::sleep(Duration::from_secs(10)).await;
            let now = app.state::<Locks>().state();
            if now != told {
                tell(&app);
                told = now;
            }
        }
    });
}

/// The window asks for this first, and again after what was in the way is dealt with.
#[tauri::command]
pub async fn begin(app: AppHandle) -> Result<Begun, String> {
    aside(move || running::begin(&app)).await
}

#[tauri::command]
pub async fn guard(app: AppHandle) -> Result<Guard, String> {
    aside(move || {
        let name = identity::name();
        Guard { locks: app.state::<Locks>().state(), method: name.as_ref().copied().unwrap_or("your password"), unable: name.err(), unprotected: secrets::in_file() }
    })
    .await
}

/// Opens something locked. False: you said no.
#[tauri::command]
pub async fn unlock(app: AppHandle, window: WebviewWindow, area: Area) -> Result<bool, String> {
    aside(move || {
        let _held = tray::hold(&app);
        let locks = app.state::<Locks>();
        match identity::is_you(&window, area.why())? {
            Some(true) => {
                locks.open(area);
                tell(&app);
                Ok(true)
            }
            Some(false) => Ok(false),
            // Answered at the other press.
            None => Ok(!locks.is_shut(area)),
        }
    })
    .await?
}

/// Whether something needs you. Either way it's asked for now: to be sure it works, or that it's you taking the lock off.
#[tauri::command]
pub async fn set_lock(app: AppHandle, window: WebviewWindow, area: Area, on: bool) -> Result<bool, String> {
    aside(move || {
        let yes = identity::is_you(&window, "Change what LeafDesk locks")? == Some(true);
        if yes {
            app.state::<Locks>().switch(area, on)?;
            tell(&app);
        }
        Ok(yes)
    })
    .await?
}

/// Keeps LeafDesk's secrets in a plain file: `accepted` is what you typed to say you know what that means.
#[tauri::command]
pub async fn leave_keychain(app: AppHandle, window: WebviewWindow, accepted: String) -> Result<(), String> {
    aside(move || {
        let started = app.state::<Started>();
        // Not running? Then the keychain can't be read, and there's nothing to bring.
        let Ok(running) = running(&started) else { return secrets::move_to_file(&accepted, &[]) };
        // A lock kept in a file is easier to take off, so whoever's asking has to be you.
        if !app.state::<Locks>().state().on.is_empty() && identity::is_you(&window, "Change where LeafDesk keeps its keys")? != Some(true) {
            return Err("LeafDesk’s keys stay where they are".into());
        }
        let mut names = vec![keys::NAME.to_string(), locks::NAME.to_string()];
        names.extend(running.desk.phones().iter().map(|phone| service_keys::name(&phone.id)));
        secrets::move_to_file(&accepted, &names)?;
        // The risks that were accepted weren't about your phone's PIN.
        pins::forget_all()
    })
    .await?
}

#[tauri::command]
pub async fn use_keychain() -> Result<(), String> {
    aside(secrets::move_to_keychain).await?
}
