//! Saves a note on this computer, where you choose in the system's own dialog: as Markdown, or as a PDF (printing.rs).

use std::{
    fs,
    path::{Path, PathBuf},
};

use rfd::AsyncFileDialog;
use tauri::{AppHandle, Manager};
use tokio::sync::oneshot;

use crate::printing::{browser, print};

type Outcome<T> = Result<T, String>;

/// Where it was saved, in words. None: you backed out.
type Saved = Option<String>;

#[tauri::command]
pub async fn save_note(app: AppHandle, name: String, text: String) -> Outcome<Saved> {
    let Some(to) = ask(&app, &name, "Markdown", "md").await? else { return Ok(None) };
    fs::write(&to, text).map_err(|e| e.to_string())?;
    Ok(Some(in_words(&to)))
}

#[tauri::command]
pub async fn save_note_pdf(app: AppHandle, name: String, page: String) -> Outcome<Saved> {
    let browser = browser().ok_or("LeafDesk makes PDFs with Chrome, Edge or Chromium, and couldn’t find one on this computer")?;
    let Some(to) = ask(&app, &name, "PDF", "pdf").await? else { return Ok(None) };
    let cache = app.path().app_cache_dir().map_err(|e| e.to_string())?;
    let made = print(&browser, &cache, &page).await?;
    fs::write(&to, made).map_err(|e| e.to_string())?;
    Ok(Some(in_words(&to)))
}

async fn ask(app: &AppHandle, name: &str, kind: &'static str, ending: &'static str) -> Outcome<Option<PathBuf>> {
    let name = format!("{}.{ending}", safe(name));
    // Some systems only let the main thread open one. Waiting for the answer is done here.
    let (opened, dialog) = oneshot::channel();
    app.run_on_main_thread(move || {
        let _ = opened.send(AsyncFileDialog::new().set_title("Save your note").set_file_name(name).add_filter(kind, &[ending]).save_file());
    })
    .map_err(|e| e.to_string())?;
    let chosen = dialog.await.map_err(|e| e.to_string())?.await;
    Ok(chosen.map(|file| {
        let path = file.path().to_path_buf();
        // Not every system's dialog puts it back once you've typed a name of your own.
        if path.extension().is_some() { path } else { path.with_extension(ending) }
    }))
}

/// A name any system takes.
fn safe(name: &str) -> String {
    let clean: String = name.chars().map(|c| if c.is_control() || r#"\/:*?"<>|"#.contains(c) { ' ' } else { c }).take(60).collect();
    let clean = clean.trim_matches(|c: char| c.is_whitespace() || c == '.');
    if clean.is_empty() { "Note".into() } else { clean.into() }
}

fn in_words(path: &Path) -> String {
    let name = |part: Option<&std::ffi::OsStr>| part.map(|p| p.to_string_lossy().into_owned());
    let file = name(path.file_name()).unwrap_or_default();
    match name(path.parent().and_then(Path::file_name)) {
        Some(folder) => format!("{folder}/{file}"),
        None => file,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names() {
        assert_eq!(safe("Shopping: milk/eggs?"), "Shopping  milk eggs");
        assert_eq!(safe(" ... "), "Note");
        assert_eq!(in_words(Path::new("/home/me/Documents/Note.md")), "Documents/Note.md");
    }
}
