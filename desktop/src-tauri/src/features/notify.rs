use tauri::AppHandle;
use tauri_plugin_notification::NotificationExt;

/// Shows a notification of the phone's as one of this computer's.
#[tauri::command]
pub fn notify(app: AppHandle, title: &str, body: &str) -> Result<(), String> {
    app.notification().builder().title(title).body(body).show().map_err(|e| e.to_string())
}
