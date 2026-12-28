//! Newer LeafDesks (desktop/updates).

use leafdesk_updates::{choices, download, look, Choices, Found, NewVersion};
use serde_json::json;
use tauri::{AppHandle, Manager, State};

use super::screen;
use crate::running::say;

pub fn set_up(app: &AppHandle) {
    app.manage(Found::default());
}

#[tauri::command]
pub fn update_choices() -> Choices {
    choices()
}

/// None: this is the newest.
#[tauri::command]
pub async fn look_for_update(app: AppHandle, found: State<'_, Found>) -> Result<Option<NewVersion>, String> {
    look(&app, &found, "leafdesk.json").await
}

/// Downloads the one that was found, puts it in place and starts it. How far along it is comes as `update` events.
#[tauri::command]
pub async fn update(app: AppHandle, found: State<'_, Found>) -> Result<(), String> {
    let ready = download(&found, |percent| say(&app, json!({ "event": "update", "percent": percent }))).await?;
    screen::let_go(&app).await;
    ready.install(&app)
}
