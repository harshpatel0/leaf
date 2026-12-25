//! Files to and from the phone. The window never names a file on this computer: it's chosen in the system's own dialog, dropped
//! on the window or copied, and what comes from the phone goes to a LeafDesk folder in Downloads.

use std::{path::PathBuf, sync::Mutex};

use rfd::AsyncFileDialog;
use serde_json::{json, Value};
use tauri::{AppHandle, DragDropEvent, Manager, State, WindowEvent};
use tauri_plugin_opener::OpenerExt;

use crate::{
    locks::{Area, Locks},
    running::{running, say, Running, Started},
};

/// What was last dropped on the window, until the window says where it goes.
#[derive(Default)]
pub struct Dropped(Mutex<Vec<PathBuf>>);

pub fn set_up(app: &AppHandle) {
    app.manage(Dropped::default());
    let Some(window) = app.get_webview_window("main") else { return };
    let app = app.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
            if paths.is_empty() {
                return;
            }
            *app.state::<Dropped>().0.lock().unwrap_or_else(|e| e.into_inner()) = paths.clone();
            say(&app, json!({ "event": "dropped" }));
        }
    });
}

fn send(started: &State<Started>, phone: &str, paths: Vec<PathBuf>, folder: Option<String>) -> Result<(), String> {
    let desk = &running(started)?.desk;
    for path in paths {
        if !desk.send_file(phone, path, folder.clone()) {
            return Err("Your phone isn’t connected".into());
        }
    }
    Ok(())
}

/// Brings a file from the phone to Downloads/LeafDesk, or for pasting elsewhere (`copied`) to a folder in it: those stay too, as a video editor
/// goes on using a file from where it was. Gives its number. `what` is a `DeskFileRef`: the phone decides whether it may be had.
#[tauri::command]
pub fn get_file(app: AppHandle, state: State<Started>, locks: State<Locks>, phone: &str, what: Value, copied: bool) -> Result<u32, String> {
    if !what.is_object() {
        return Err("Which file?".into());
    }
    locks.check(Area::of_file(&what))?;
    let mut folder = app.path().download_dir().map_err(|e| e.to_string())?.join("LeafDesk");
    if copied {
        folder.push("Copied");
    }
    running(&state)?.desk.get_file(phone, what, folder).ok_or_else(|| "Your phone isn’t connected".into())
}

/// Puts files that came from the phone on the clipboard.
#[tauri::command]
pub fn copy_files(state: State<Started>, ids: Vec<u32>) -> Result<(), String> {
    let Running { desk, copies, .. } = running(&state)?;
    let paths: Vec<PathBuf> = ids.into_iter().filter_map(|id| desk.saved_file(id)).collect();
    let copies = copies.as_ref().ok_or("LeafDesk can’t use the clipboard here. The files are in Downloads/LeafDesk/Copied")?;
    copies.put_files(&paths).map_err(|_| "The clipboard didn’t take that. The files are in Downloads/LeafDesk/Copied".into())
}

/// Asks which files, and sends them to a folder on the phone (without one, its downloads).
#[tauri::command]
pub async fn send_files(app: AppHandle, state: State<'_, Started>, phone: String, folder: Option<String>) -> Result<(), String> {
    // Some systems only let the main thread open one. Waiting for the answer is done here.
    let (opened, dialog) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        let _ = opened.send(AsyncFileDialog::new().set_title("Send to your phone").pick_files());
    })
    .map_err(|e| e.to_string())?;
    let files = dialog.await.map_err(|e| e.to_string())?.await.unwrap_or_default();
    send(&state, &phone, files.iter().map(|f| f.path().to_path_buf()).collect(), folder)
}

/// Sends what was last dropped on the window.
#[tauri::command]
pub fn send_dropped(state: State<Started>, dropped: State<Dropped>, phone: &str, folder: Option<String>) -> Result<(), String> {
    let paths = std::mem::take(&mut *dropped.0.lock().unwrap_or_else(|e| e.into_inner()));
    send(&state, phone, paths, folder)
}

/// Sends the files on this computer's clipboard: you pasted them into a folder of the phone's.
#[tauri::command]
pub fn send_copied(state: State<Started>, phone: &str, folder: Option<String>) -> Result<(), String> {
    let copied = running(&state)?.copies.as_ref().map(|copies| copies.files()).unwrap_or_default();
    if copied.is_empty() {
        return Err("There’s nothing to paste".into());
    }
    let files: Vec<PathBuf> = copied.into_iter().filter(|path| path.is_file()).collect();
    if files.is_empty() {
        return Err("LeafDesk can’t send whole folders yet. Copy the files in it instead".into());
    }
    send(&state, phone, files, folder)
}

#[tauri::command]
pub fn stop_file(state: State<Started>, id: u32) -> Result<(), String> {
    running(&state)?.desk.stop_file(id);
    Ok(())
}

/// Shows a file that came from the phone, in the system's file manager.
#[tauri::command]
pub fn show_file(app: AppHandle, state: State<Started>, id: u32) -> Result<(), String> {
    let path = running(&state)?.desk.saved_file(id).ok_or("That file isn’t here")?;
    app.opener().reveal_item_in_dir(path).map_err(|e| e.to_string())
}
