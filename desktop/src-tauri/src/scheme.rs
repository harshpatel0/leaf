//! Pictures and videos for the window, at addresses of LeafDesk's own (`leaf://localhost/…`, made in ui/link/pictures.ts). A
//! video is played while it's still on the phone: the player asks for a part at a time, and so does this.

use std::{sync::Arc, time::Duration};

use base64::{prelude::BASE64_STANDARD, Engine};
use leafdesk_core::{Desk, KeptPicture};
use serde_json::{json, Value};
use tauri::{
    http::{header, Request, Response, StatusCode},
    AppHandle, Manager,
};

use crate::{
    features::web::{Picture, Web},
    locks::{Area, Locks},
    running::{running, Running, Started},
    service_keys::ServiceKeys,
};

pub const NAME: &str = "leaf";
/// Of a video at a time. The phone gives no more than this either (DeskShare.kt).
const PART: u64 = 1024 * 1024;
/// Over Bluetooth: a cover, someone's face.
const SMALL_PICTURE: u32 = 256;
/// Held by the one that's coming over Bluetooth.
static SLOWLY: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
/// Between two of those, for everything else.
const APART: Duration = Duration::from_millis(60);

type Reply = Response<Vec<u8>>;

fn nothing(status: StatusCode) -> Reply {
    let mut reply = Response::new(Vec::new());
    *reply.status_mut() = status;
    reply
}

/// What's after the `?`.
fn asked(request: &Request<Vec<u8>>, name: &str) -> Option<String> {
    let query = request.uri().query()?;
    url::form_urlencoded::parse(query.as_bytes()).find(|(n, _)| n == name).map(|(_, value)| value.into_owned())
}

fn is_slow(desk: &Desk, phone: &str) -> bool {
    desk.phones().iter().any(|p| p.id == phone && p.connected && !p.fast)
}

/// Asks for a picture over Bluetooth, once it's the only one and WiFi Direct isn't being opened.
async fn slowly(desk: &Desk, phone: &str, uri: &str) -> Option<Picture> {
    while desk.is_opening_direct(phone) {
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
    let mut question = json!({ "what": "image", "uri": uri });
    // Something faster may have come along.
    if is_slow(desk, phone) {
        question["size"] = SMALL_PICTURE.into();
    }
    let picture = given(desk.ask(phone, question).await.ok());
    tokio::time::sleep(APART).await;
    picture
}

fn show(picture: Picture) -> Reply {
    Response::builder()
        .header(header::CONTENT_TYPE, picture.kind)
        .header(header::CACHE_CONTROL, "private, max-age=43200")
        .header("x-content-type-options", "nosniff")
        .body(picture.bytes.to_vec())
        .unwrap_or_else(|_| nothing(StatusCode::BAD_GATEWAY))
}

pub async fn answer(app: AppHandle, request: Request<Vec<u8>>) -> Reply {
    let found = match request.uri().path() {
        "/web" => from_web(&app, &request).await,
        "/phone" => from_phone(&app, &request).await,
        "/video" => video(&app, &request).await,
        _ => None,
    };
    found.unwrap_or_else(|| nothing(StatusCode::NOT_FOUND))
}

async fn from_web(app: &AppHandle, request: &Request<Vec<u8>>) -> Option<Reply> {
    let url = asked(request, "url")?;
    app.state::<Web>().picture(&url, &app.state::<Arc<ServiceKeys>>()).await.map(show)
}

async fn ask(app: &AppHandle, phone: &str, question: Value) -> Option<Value> {
    let desk = running(&app.state::<Started>()).ok()?.desk.clone();
    desk.ask(phone, question).await.ok()
}

/// A picture Leaf made on the phone, such as an app's icon or a song's cover. The phone decides which it gives.
async fn from_phone(app: &AppHandle, request: &Request<Vec<u8>>) -> Option<Reply> {
    let (phone, uri) = (asked(request, "phone")?, asked(request, "uri")?);
    match asked(request, "icon").as_deref() {
        Some(which) => icon(app, &phone, &uri, which == "kept").await.map(show),
        None => phone_picture(app, &phone, &uri).await.map(show),
    }
}

/// An app's icon, which is kept on this computer: there are hundreds, and they hardly ever change. One that's here is shown at once.
/// `only_kept`: it's Bluetooth, which has better things to do.
async fn icon(app: &AppHandle, phone: &str, uri: &str, only_kept: bool) -> Option<Picture> {
    let started = app.state::<Started>();
    let Running { desk, cache, .. } = running(&started).ok()?;
    let has = || cache.picture(phone, uri);
    let shown = |kept: KeptPicture| Picture { kind: kept.kind, bytes: Arc::new(kept.bytes) };
    if only_kept {
        return has().map(shown);
    }
    // LeafDesk used to fetch small ones over Bluetooth.
    if let Some(kept) = has().filter(|kept| !kept.small) {
        return Some(shown(kept));
    }
    let Some(picture) = given(desk.ask(phone, json!({ "what": "image", "uri": uri })).await.ok()) else { return has().map(shown) };
    // Unpaired a moment ago: nothing of it may be left behind.
    if desk.phones().iter().any(|p| p.id == phone) {
        let _ = cache.put_picture(phone, uri, &KeptPicture { kind: picture.kind.clone(), small: false, bytes: picture.bytes.to_vec() });
    }
    Some(picture)
}

/// The same, in whichever way suits the connection.
pub async fn app_icon(app: &AppHandle, phone: &str, uri: &str) -> Option<Picture> {
    let slow = is_slow(&running(&app.state::<Started>()).ok()?.desk, phone);
    icon(app, phone, uri, slow).await
}

fn given(said: Option<Value>) -> Option<Picture> {
    let said = said?;
    let kind = said["type"].as_str().filter(|kind| kind.starts_with("image/"))?.to_string();
    Some(Picture { kind, bytes: Arc::new(BASE64_STANDARD.decode(said["data"].as_str()?).ok()?) })
}

pub async fn phone_picture(app: &AppHandle, phone: &str, uri: &str) -> Option<Picture> {
    let name = format!("{phone} {uri}");
    let web = app.state::<Web>();
    if let Some(kept) = web.kept(&name) {
        return Some(kept);
    }
    let desk = running(&app.state::<Started>()).ok()?.desk.clone();
    if is_slow(&desk, phone) {
        let name = format!("{name} small");
        let _turn = SLOWLY.lock().await;
        if let Some(kept) = web.kept(&name) {
            return Some(kept);
        }
        let picture = slowly(&desk, phone, uri).await?;
        web.keep(&name, picture.clone());
        return Some(picture);
    }
    let picture = given(ask(app, phone, json!({ "what": "image", "uri": uri })).await)?;
    web.keep(&name, picture.clone());
    Some(picture)
}

/// `bytes=100-` or `bytes=100-200`, as players ask. Anything else is from the start.
fn range(header: Option<&str>) -> (u64, u64) {
    let (from, to) = header.and_then(|h| h.strip_prefix("bytes=")).and_then(|h| h.split_once('-')).unwrap_or_default();
    let from = from.parse().unwrap_or(0);
    let length = to.parse::<u64>().ok().and_then(|to| to.checked_add(1)?.checked_sub(from)).unwrap_or(PART);
    (from, length.clamp(1, PART))
}

async fn video(app: &AppHandle, request: &Request<Vec<u8>>) -> Option<Reply> {
    let phone = asked(request, "phone")?;
    let (from, length) = range(request.headers().get(header::RANGE).and_then(|h| h.to_str().ok()));
    let mut question = json!({ "what": "part", "from": from, "length": length });
    match asked(request, "photo") {
        Some(photo) => question["photo"] = photo.into(),
        None => question["path"] = asked(request, "path")?.into(),
    }
    app.state::<Locks>().check(Area::of_file(&question)).ok()?;
    let given = ask(app, &phone, question).await?;
    let size = given["size"].as_u64()?;
    let bytes = BASE64_STANDARD.decode(given["data"].as_str()?).ok()?;
    // Only what a player plays: a web page from the phone must never open as part of LeafDesk.
    let kind = given["type"].as_str().filter(|kind| kind.starts_with("video/") || kind.starts_with("audio/"))?;
    if bytes.is_empty() {
        return Response::builder().status(StatusCode::RANGE_NOT_SATISFIABLE).header(header::CONTENT_RANGE, format!("bytes */{size}")).body(Vec::new()).ok();
    }
    Response::builder()
        .status(StatusCode::PARTIAL_CONTENT)
        .header(header::CONTENT_TYPE, kind)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_RANGE, format!("bytes {from}-{}/{size}", from + bytes.len() as u64 - 1))
        .header(header::CACHE_CONTROL, "no-store")
        .body(bytes)
        .ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_what_players_ask() {
        assert_eq!(range(None), (0, PART));
        assert_eq!(range(Some("bytes=500-")), (500, PART));
        assert_eq!(range(Some("bytes=500-599")), (500, 100));
        assert_eq!(range(Some("bytes=0-999999999")), (0, PART));
        assert_eq!(range(Some("bytes=9-2")), (9, PART));
        assert_eq!(range(Some("bytes=0-18446744073709551615")).0, 0);
        assert_eq!(range(Some("nonsense")), (0, PART));
    }
}
