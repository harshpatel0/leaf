use std::{
    fs,
    path::{Path, PathBuf},
    time::Duration,
};

use leafdesk_notices::{Action, App, Heard, Notice, Notices};
use serde::Deserialize;
use serde_json::json;
use tauri::{AppHandle, Manager, State};

use crate::{
    locks::{Area, Locks},
    running::say,
    scheme, window,
};

/// Longer than this for its picture, and it's shown without.
const PICTURE_WAIT: Duration = Duration::from_secs(3);
/// Where Windows' own console has its notifications come from, for a LeafDesk that isn't installed: they need to be from something that is.
#[cfg(windows)]
const POWERSHELL: &str = r"{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe";

/// `Pop` in ui/link/host.ts.
#[derive(Deserialize)]
pub struct Pop {
    phone: String,
    key: String,
    app: String,
    title: String,
    body: String,
    /// An address on the phone, as for `leaf://localhost/phone`.
    picture: Option<String>,
    icon: bool,
    person: bool,
    reply: Option<String>,
    actions: Vec<PopAction>,
}

#[derive(Deserialize)]
struct PopAction {
    index: i64,
    title: String,
}

/// Its pictures: notifications take a file, not bytes. Only from this run.
fn folder(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_cache_dir().ok()?.join("notices"))
}

pub fn set_up(app: &AppHandle) {
    if let Some(folder) = folder(app) {
        let _ = fs::remove_dir_all(folder);
    }
    let config = app.config();
    #[cfg(not(windows))]
    let id = config.identifier.clone();
    #[cfg(windows)]
    let id = if tauri::is_dev() { POWERSHELL.to_string() } else { config.identifier.clone() };
    let from = App { name: config.product_name.clone().unwrap_or_else(|| "LeafDesk".into()), id };
    let heard = app.clone();
    app.manage(Notices::new(from, move |name, what| {
        if let Some((phone, key)) = name.split_once(' ') {
            answered(&heard, phone, key, what);
        }
    }));
}

/// The window passes it on to the phone, which it does for its own buttons too.
fn answered(app: &AppHandle, phone: &str, key: &str, what: Heard) {
    let shut = app.state::<Locks>().is_shut(Area::App);
    let did = match what {
        // Locked since it was shown: it has to be opened first.
        _ if shut => json!({ "do": "open" }),
        Heard::Open => json!({ "do": "open" }),
        Heard::WantsReply => json!({ "do": "write" }),
        Heard::Reply(text) => json!({ "do": "reply", "text": text }),
        Heard::Action(index) => json!({ "do": "action", "index": index }),
    };
    if did["do"] == "open" || did["do"] == "write" {
        let app = app.clone();
        let _ = app.clone().run_on_main_thread(move || window::open(&app));
    }
    say(app, json!({ "event": "popped", "phone": phone, "key": key, "did": did }));
}

async fn picture(app: &AppHandle, phone: &str, uri: &str, icon: bool) -> Option<PathBuf> {
    let come = async { if icon { scheme::app_icon(app, phone, uri).await } else { scheme::phone_picture(app, phone, uri).await } };
    let found = tokio::time::timeout(PICTURE_WAIT, come).await.ok()??;
    let kind = match found.kind.as_str() {
        "image/png" => "png",
        "image/jpeg" => "jpg",
        _ => return None,
    };
    save(&folder(app)?, uri, kind, &found.bytes).ok()
}

fn save(folder: &Path, uri: &str, kind: &str, bytes: &[u8]) -> std::io::Result<PathBuf> {
    use std::hash::{DefaultHasher, Hash, Hasher};
    let mut name = DefaultHasher::new();
    (uri, bytes).hash(&mut name);
    let file = folder.join(format!("{:016x}.{kind}", name.finish()));
    if !file.exists() {
        fs::create_dir_all(folder)?;
        fs::write(&file, bytes)?;
    }
    Ok(file)
}

/// Shows a notification of the phone's as one of this computer's.
#[tauri::command]
pub async fn notify(app: AppHandle, pop: Pop) -> Result<(), String> {
    // While LeafDesk is locked, someone passing by can't answer for you.
    let shut = app.state::<Locks>().is_shut(Area::App);
    let picture = match &pop.picture {
        Some(uri) => picture(&app, &pop.phone, uri, pop.icon).await,
        None => None,
    };
    let notice = Notice {
        key: format!("{} {}", pop.phone, pop.key),
        app: pop.app,
        title: pop.title,
        body: pop.body,
        picture,
        person: pop.person,
        reply: pop.reply.filter(|_| !shut),
        actions: if shut { Vec::new() } else { pop.actions.into_iter().map(|a| Action { index: a.index, title: a.title }).collect() },
    };
    app.state::<Notices>().show(notice).await
}

/// Those are gone from the phone.
#[tauri::command]
pub async fn unnotify(notices: State<'_, Notices>, phone: String, keys: Vec<String>) -> Result<(), String> {
    for key in keys {
        notices.withdraw(&format!("{phone} {key}")).await;
    }
    Ok(())
}
