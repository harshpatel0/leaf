//! What's copied on this computer, while a phone shares its clipboard with it: text by way of the window, and pictures straight to the
//! phone, as they're too big for that.

use std::{
    error::Error,
    io::Cursor,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard},
    thread,
};

use clipboard_rs::{common::RustImage, Clipboard, ClipboardContext, ClipboardHandler, ClipboardWatcher, ClipboardWatcherContext, ContentFormat};
use image::{DynamicImage, ImageFormat, RgbaImage};
use leafdesk_core::{Desk, Went};
use serde_json::json;
use tauri::{AppHandle, Manager, State};

use crate::running::{running, say, Running, Started};

type Outcome<T> = Result<T, Box<dyn Error + Send + Sync>>;

/// Longer than anyone means to paste into another device.
const LONGEST: usize = 100_000;
/// Of a picture, once it's a PNG. The phone takes no more either (DeskCopies.kt).
const BIGGEST: usize = 25 * 1024 * 1024;

/// How password managers ask for a copy to be left alone, on Windows, macOS and Linux.
const SECRET: [&str; 5] = [
    "ExcludeClipboardContentFromMonitorProcessing",
    "Clipboard Viewer Ignore",
    "org.nspasteboard.ConcealedType",
    "org.nspasteboard.TransientType",
    "x-kde-passwordManagerHint",
];
/// Windows' own way: a number that's 0 for a secret. Apps that have none say 1.
const MAY_KEEP: &str = "CanIncludeInClipboardHistory";

struct Shared {
    /// Kept: on Linux, what an app copied goes when the app's hold on it does.
    clipboard: ClipboardContext,
    /// The phone that shares its clipboard, if one does.
    with: Option<String>,
    /// The last text sent or received, so nothing goes back where it came from.
    last: Option<String>,
    /// The picture that's on the clipboard now, to paste on the phone.
    picture: Option<Picture>,
    /// The last one sent, by its number. A newer one takes its place.
    going: Option<u32>,
}

struct Picture {
    png: Arc<Vec<u8>>,
    /// Its last way to the phone.
    sent: Option<Went>,
}

enum Copied {
    Text(String),
    Picture(DynamicImage),
}

#[derive(Clone)]
pub struct Copies {
    shared: Arc<Mutex<Shared>>,
    /// Held while something copied is looked at, so pasting it straight away waits for that.
    looking: Arc<Mutex<()>>,
}

struct Watcher<F> {
    copies: Copies,
    copied: F,
}

impl<F: FnMut(Option<String>) + Send> ClipboardHandler for Watcher<F> {
    fn on_clipboard_change(&mut self) {
        let copies = self.copies.clone();
        let _looking = copies.looking.lock().unwrap_or_else(|e| e.into_inner());
        match copies.fresh() {
            Some(Copied::Text(text)) => (self.copied)(Some(text)),
            // Not while the clipboard's held: a big one takes a moment.
            Some(Copied::Picture(picture)) => {
                if copies.keep(picture) {
                    (self.copied)(None);
                }
            }
            None => {}
        }
    }
}

impl Copies {
    /// None where there's no clipboard to be had.
    pub fn for_window(app: &AppHandle) -> Option<Self> {
        let app = app.clone();
        Self::start(move |text| match text {
            Some(text) => say(&app, json!({ "event": "copied", "text": text })),
            None => {
                if let Ok(Running { desk, copies: Some(copies), .. }) = running(&app.state()) {
                    copies.send(desk);
                }
            }
        })
        .ok()
    }

    /// Watches from now on, but looks at nothing until it's switched on. `copied` hears of text, or without any, of a picture.
    fn start(copied: impl FnMut(Option<String>) + Send + 'static) -> Outcome<Self> {
        let shared = Shared { clipboard: ClipboardContext::new()?, with: None, last: None, picture: None, going: None };
        let copies = Self { shared: Arc::new(Mutex::new(shared)), looking: Arc::default() };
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
        self.shared.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn share(&self, with: Option<String>) {
        let mut shared = self.lock();
        if shared.with != with {
            shared.picture = None;
        }
        shared.with = with;
    }

    fn fresh(&self) -> Option<Copied> {
        let mut shared = self.lock();
        shared.picture = None;
        shared.with.as_ref()?;
        // Can't tell whether it's a secret? Then treat it as one.
        let formats = shared.clipboard.available_formats().ok()?;
        if formats.iter().any(|f| SECRET.contains(&f.as_str())) {
            return None;
        }
        if formats.iter().any(|f| f == MAY_KEEP) && !shared.clipboard.get_buffer(MAY_KEEP).is_ok_and(|says| says.iter().any(|&b| b != 0)) {
            return None;
        }
        // Files can come with their paths as text, which isn't what was meant.
        let files = shared.clipboard.has(ContentFormat::Files);
        if files || !shared.clipboard.has(ContentFormat::Text) {
            // Some of what takes screenshots gives the file it saved as well.
            return shared.clipboard.has(ContentFormat::Image).then(|| shared.clipboard.get_image().ok()?.get_dynamic_image().ok()).flatten().map(Copied::Picture);
        }
        let text = shared.clipboard.get_text().ok()?;
        if text.is_empty() || text.len() > LONGEST || shared.last.as_ref() == Some(&text) {
            return None;
        }
        shared.last = Some(text.clone());
        Some(Copied::Text(text))
    }

    /// False when it's more than a phone should be sent.
    fn keep(&self, picture: DynamicImage) -> bool {
        let Some(png) = as_png(picture) else { return false };
        let mut shared = self.lock();
        // Switched off meanwhile.
        if shared.with.is_none() {
            return false;
        }
        shared.picture = Some(Picture { png: Arc::new(png), sent: None });
        true
    }

    /// Sends the picture that's on the clipboard to the phone's. None when there's no picture, or no phone.
    fn send(&self, desk: &Desk) -> Option<Went> {
        let mut shared = self.lock();
        let phone = shared.with.clone()?;
        let picture = shared.picture.as_mut()?;
        let (id, went) = desk.send_picture(&phone, picture.png.clone())?;
        picture.sent = Some(went.clone());
        if let Some(before) = shared.going.replace(id) {
            desk.stop_file(before);
        }
        Some(went)
    }

    /// One that's on its way there now.
    fn sending(&self) -> Option<Went> {
        let shared = self.lock();
        let went = shared.picture.as_ref()?.sent.clone()?;
        let on_its_way = went.borrow().is_none();
        on_its_way.then_some(went)
    }

    /// Puts text from the phone on this computer's clipboard.
    fn put(&self, text: String) -> Outcome<()> {
        let mut shared = self.lock();
        if shared.with.is_none() || text.len() > LONGEST * 4 {
            return Ok(());
        }
        shared.last = Some(text.clone());
        shared.clipboard.set_text(text)
    }

    /// Something of LeafDesk's own, that you asked for here.
    pub fn put_own(&self, text: String) -> Outcome<()> {
        self.lock().clipboard.set_text(text)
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

/// None when it's too big.
fn as_png(picture: DynamicImage) -> Option<Vec<u8>> {
    let mut to = Cursor::new(Vec::new());
    solid(picture.into_rgba8()).write_to(&mut to, ImageFormat::Png).ok()?;
    let png = to.into_inner();
    (png.len() <= BIGGEST).then_some(png)
}

/// Some apps on Windows leave how solid each dot is at nothing, which would make for an empty picture.
fn solid(mut picture: RgbaImage) -> RgbaImage {
    if picture.pixels().all(|dot| dot.0[3] == 0) {
        picture.pixels_mut().for_each(|dot| dot.0[3] = 255);
    }
    picture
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

/// Which phone to pass on what's copied on this computer to, or none.
#[tauri::command]
pub fn share_copies(state: State<Started>, phone: Option<String>) -> Result<(), String> {
    if let Some(copies) = &running(&state)?.copies {
        copies.share(phone);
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

/// Puts the picture that's on this computer's clipboard on the phone's, for pasting there. Comes back once it's there.
#[tauri::command]
pub async fn paste_picture(state: State<'_, Started>) -> Result<(), String> {
    let Running { desk, copies, .. } = running(&state)?;
    let copies = copies.clone().ok_or("LeafDesk can’t use the clipboard here")?;
    // One that was only just copied is still being looked at.
    let looked = copies.clone();
    tauri::async_runtime::spawn_blocking(move || drop(looked.looking.lock())).await.map_err(|e| e.to_string())?;
    if copies.lock().with.is_none() {
        return Err("To paste pictures, let this computer share your clipboard: it’s in Leaf’s settings, under LeafDesk".into());
    }
    // Sent again even if it was before: something else may be on the phone's clipboard by now.
    let mut went = copies.sending().or_else(|| copies.send(desk)).ok_or("Copy that picture again to paste it")?;
    let how = went.wait_for(Option::is_some).await.map_err(|_| "Your phone went away")?.clone();
    how.unwrap_or(Ok(()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    #[test]
    fn a_picture_with_nothing_solid_becomes_solid() {
        let empty = RgbaImage::from_pixel(2, 1, Rgba([9, 8, 7, 0]));
        assert_eq!(solid(empty).get_pixel(1, 0), &Rgba([9, 8, 7, 255]));
        let mut some = RgbaImage::from_pixel(2, 1, Rgba([9, 8, 7, 0]));
        some.put_pixel(0, 0, Rgba([1, 1, 1, 90]));
        assert_eq!(solid(some.clone()), some);
    }

    #[test]
    fn pictures_go_as_png() {
        let png = as_png(DynamicImage::new_rgb8(3, 2)).unwrap();
        assert_eq!(image::load_from_memory(&png).unwrap().into_rgba8().dimensions(), (3, 2));
    }
}
