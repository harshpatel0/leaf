//! What's copied on this computer, while a phone shares its clipboard with it.

use std::{
    error::Error,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard},
    thread,
};

use clipboard_rs::{Clipboard, ClipboardContext, ClipboardHandler, ClipboardWatcher, ClipboardWatcherContext, ContentFormat};
use serde_json::json;
use tauri::{AppHandle, State};

use crate::running::{running, say, Started};

type Outcome<T> = Result<T, Box<dyn Error + Send + Sync>>;

/// Longer than anyone means to paste into another device.
const LONGEST: usize = 100_000;

/// How password managers ask for a copy to be left alone, on Windows, macOS and Linux.
const SECRET: [&str; 6] = [
    "ExcludeClipboardContentFromMonitorProcessing",
    "Clipboard Viewer Ignore",
    "CanIncludeInClipboardHistory",
    "org.nspasteboard.ConcealedType",
    "org.nspasteboard.TransientType",
    "x-kde-passwordManagerHint",
];

struct Shared {
    /// Kept: on Linux, what an app copied goes when the app's hold on it does.
    clipboard: ClipboardContext,
    on: bool,
    /// The last text sent or received, so nothing goes back where it came from.
    last: Option<String>,
}

#[derive(Clone)]
pub struct Copies(Arc<Mutex<Shared>>);

struct Watcher<F> {
    copies: Copies,
    copied: F,
}

impl<F: FnMut(String) + Send> ClipboardHandler for Watcher<F> {
    fn on_clipboard_change(&mut self) {
        if let Some(text) = self.copies.fresh() {
            (self.copied)(text);
        }
    }
}

impl Copies {
    /// None where there's no clipboard to be had.
    pub fn for_window(app: &AppHandle) -> Option<Self> {
        let app = app.clone();
        Self::start(move |text| say(&app, json!({ "event": "copied", "text": text }))).ok()
    }

    /// Watches from now on, but looks at nothing until it's switched on.
    fn start(copied: impl FnMut(String) + Send + 'static) -> Outcome<Self> {
        let copies = Self(Arc::new(Mutex::new(Shared { clipboard: ClipboardContext::new()?, on: false, last: None })));
        let handler = Watcher { copies: copies.clone(), copied };
        thread::spawn(move || {
            if let Ok(mut watcher) = ClipboardWatcherContext::new() {
                watcher.add_handler(handler);
                watcher.start_watch();
            }
        });
        Ok(copies)
    }

    fn lock(&self) -> MutexGuard<'_, Shared> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn share(&self, on: bool) {
        self.lock().on = on;
    }

    fn fresh(&self) -> Option<String> {
        let mut shared = self.lock();
        // Files can come with their paths as text, which isn't what was meant.
        if !shared.on || !shared.clipboard.has(ContentFormat::Text) || shared.clipboard.has(ContentFormat::Files) {
            return None;
        }
        // Can't tell whether it's a secret? Then treat it as one.
        let formats = shared.clipboard.available_formats().ok()?;
        if formats.iter().any(|f| SECRET.contains(&f.as_str())) {
            return None;
        }
        let text = shared.clipboard.get_text().ok()?;
        if text.is_empty() || text.len() > LONGEST || shared.last.as_ref() == Some(&text) {
            return None;
        }
        shared.last = Some(text.clone());
        Some(text)
    }

    /// Puts text from the phone on this computer's clipboard.
    fn put(&self, text: String) -> Outcome<()> {
        let mut shared = self.lock();
        if !shared.on || text.len() > LONGEST * 4 {
            return Ok(());
        }
        shared.last = Some(text.clone());
        shared.clipboard.set_text(text)
    }

    /// Files on this computer's clipboard, if that's what's there.
    pub fn files(&self) -> Vec<PathBuf> {
        let found = self.lock().clipboard.get_files().unwrap_or_default();
        found.iter().filter_map(|name| from_clipboard(name)).collect()
    }

    /// Puts files on this computer's clipboard, to paste. You asked for this here, so it's not a matter of sharing.
    pub fn put_files(&self, paths: &[PathBuf]) -> Outcome<()> {
        let files: Vec<String> = paths.iter().filter_map(|p| for_clipboard(p)).collect();
        if files.is_empty() {
            return Err("no files".into());
        }
        self.lock().clipboard.set_files(files)
    }
}

/// As the clipboard wants it: an address on Linux, a path elsewhere.
fn for_clipboard(path: &Path) -> Option<String> {
    if cfg!(target_os = "linux") {
        url::Url::from_file_path(path).ok().map(Into::into)
    } else {
        path.to_str().map(Into::into)
    }
}

/// The other way.
fn from_clipboard(name: &str) -> Option<PathBuf> {
    if name.starts_with("file:") { url::Url::parse(name.trim()).ok()?.to_file_path().ok() } else { Some(PathBuf::from(name)) }
}

/// Whether to pass on what's copied on this computer.
#[tauri::command]
pub fn share_copies(state: State<Started>, on: bool) -> Result<(), String> {
    if let Some(copies) = &running(&state)?.copies {
        copies.share(on);
    }
    Ok(())
}

#[tauri::command]
pub fn copy(state: State<Started>, text: String) -> Result<(), String> {
    match &running(&state)?.copies {
        Some(copies) => copies.put(text).map_err(|e| e.to_string()),
        None => Ok(()),
    }
}
