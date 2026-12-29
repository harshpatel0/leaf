#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! Leaf Runtime for CardKit Developers: your cards on a Leaf that runs on this computer. The window does the work with Leaf's own
//! code; here is what a window can't do: read your files and notice them change, reach your server, and run a pack's code.

#[path = "../../../mac_menu.rs"]
mod mac_menu;
mod code;
mod source;
mod web;

use std::{
    collections::HashMap,
    error::Error,
    path::PathBuf,
    sync::{Arc, Mutex},
    thread,
    time::Duration,
};

use leafdesk_updates::{choices, download, look, Choices, Found, NewVersion};
use tauri::{ipc::Channel, AppHandle, Emitter, State};

const LOOK_EVERY: Duration = Duration::from_millis(400);

#[derive(Default)]
struct Watched(Arc<Mutex<Option<PathBuf>>>);

/// What it was started with: a file, a folder or an address.
#[tauri::command]
fn initial() -> Option<String> {
    let given = std::env::args().nth(1)?;
    if given.contains("://") {
        return Some(given);
    }
    std::path::absolute(&given).ok().map(|path| path.to_string_lossy().into_owned())
}

/// The system's own file dialog. None: it was closed.
#[tauri::command]
async fn pick(folder: bool) -> Option<String> {
    let dialog = rfd::AsyncFileDialog::new().set_title(if folder { "A card pack’s folder" } else { "A card pack or a card’s XML" });
    let picked = if folder { dialog.pick_folder().await } else { dialog.add_filter("Card pack or XML", &["zip", "xml", "cardpack"]).add_filter("Any file", &["*"]).pick_file().await };
    picked.map(|one| one.path().to_string_lossy().into_owned())
}

#[tauri::command]
async fn read(path: String) -> Result<source::Source, String> {
    source::read(&PathBuf::from(path))
}

/// Says `changed` whenever this is saved, until told of another. None: nothing is watched.
#[tauri::command]
fn watch(watched: State<Watched>, path: Option<String>) {
    *watched.0.lock().unwrap() = path.map(PathBuf::from);
}

fn keep_watching(watched: Arc<Mutex<Option<PathBuf>>>, changed: impl Fn() + Send + 'static) {
    thread::spawn(move || {
        let mut of = None;
        let mut told = None;
        let mut last = None;
        loop {
            thread::sleep(LOOK_EVERY);
            let path = watched.lock().unwrap().clone();
            let now = path.as_deref().and_then(source::signature);
            if path != of {
                (of, told, last) = (path, now.clone(), now);
                continue;
            }
            // Gone for a moment, as some editors do on the way to saving, or still being written.
            if now.is_some() && now == last && now != told {
                told.clone_from(&now);
                changed();
            }
            last = now;
        }
    });
}

#[tauri::command]
async fn ask(client: State<'_, reqwest::Client>, url: String, method: String, headers: HashMap<String, String>, body: Option<String>, most: usize) -> Result<web::Answered, String> {
    web::ask(&client, &url, &method, &headers, body, most).await
}

#[tauri::command]
async fn run_code(script: String, most: usize) -> Result<code::Ran, String> {
    tauri::async_runtime::spawn_blocking(move || code::run(&script, most)).await.map_err(|_| "Its code couldn’t be run.".to_string())?
}

/// updates.ts, as this was built.
#[tauri::command]
fn update_choices() -> Choices {
    choices()
}

/// A newer Leaf Runtime. None: this is the newest.
#[tauri::command]
async fn look_for_update(app: AppHandle, found: State<'_, Found>) -> Result<Option<NewVersion>, String> {
    look(&app, &found, "leaf-runtime.json").await
}

/// Puts it in this one's place and starts it. `percent` is how much has downloaded.
#[tauri::command]
async fn update(app: AppHandle, found: State<'_, Found>, percent: Channel<u64>) -> Result<(), String> {
    let ready = download(&found, |now| drop(percent.send(now))).await?;
    ready.install(&app)
}

fn main() -> Result<(), Box<dyn Error>> {
    let watched = Watched::default();
    let looking = watched.0.clone();
    mac_menu::set(tauri::Builder::default())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Found::default())
        .manage(watched)
        .manage(web::client()?)
        .setup(move |app| {
            let app = app.handle().clone();
            keep_watching(looking, move || drop(app.emit("changed", ())));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![initial, pick, read, watch, ask, run_code, update_choices, look_for_update, update])
        .run(tauri::generate_context!())?;
    Ok(())
}
