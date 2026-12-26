//! What's playing on this computer, for the Media card here and on the phone. `leafdesk-media` does the reading.

use std::{
    collections::HashMap,
    io::Cursor,
    sync::{
        mpsc::{channel, Receiver, RecvTimeoutError, Sender},
        Arc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};

use base64::{engine::general_purpose::STANDARD, Engine};
use image::{codecs::jpeg::JpegEncoder, ImageReader, Limits};
use leafdesk_media::{Command, Players, Playing, State};
use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Manager};

use crate::running::say;

/// Apps don't say when something changes in a way that's the same everywhere, so it's looked at this often.
const PLAYING: Duration = Duration::from_secs(1);
const QUIET: Duration = Duration::from_secs(2);
/// After one of its buttons: apps take a moment.
const AFTER: Duration = Duration::from_millis(300);
/// Where it's up to only counts as news when it isn't where it would be by now.
const DRIFT_MS: f64 = 1500.0;
/// A cover's longer side. It's also what the phone gets.
const COVER: u32 = 300;
const QUALITY: u8 = 75;

/// `DeskPlayer` in src/desk/format.ts, though with the cover itself.
#[derive(Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Player {
    key: String,
    app: String,
    title: String,
    artist: Option<String>,
    album: Option<String>,
    state: &'static str,
    position_ms: u64,
    duration_ms: Option<u64>,
    speed: f64,
    can_previous: bool,
    can_next: bool,
    can_seek: bool,
    /// A `data:` address.
    art: Option<Arc<str>>,
}

enum Ask {
    Watch(bool),
    Do(String, Command),
}

/// The thread that looks. Windows' own way in belongs to the thread that asked for it.
pub struct Media(Mutex<Sender<Ask>>);

pub fn set_up(app: &AppHandle) {
    let (asks, asked) = channel();
    let to = app.clone();
    thread::spawn(move || look(&asked, |players| say(&to, json!({ "event": "media", "players": players }))));
    app.manage(Media(Mutex::new(asks)));
}

fn look(asked: &Receiver<Ask>, tell: impl Fn(&[Player])) {
    let mut players: Option<Players> = None;
    let mut covers = Covers::default();
    let mut watching = false;
    // Asked again: all of it, as a window that has only just opened has nothing.
    let mut asked_again = false;
    let mut told: Vec<Player> = Vec::new();
    let mut at = Instant::now();
    let mut wait = QUIET;
    loop {
        // Nothing to do until it's wanted.
        let ask = if watching { asked.recv_timeout(wait) } else { asked.recv().map_err(|_| RecvTimeoutError::Disconnected) };
        match ask {
            Err(RecvTimeoutError::Disconnected) => return,
            Err(RecvTimeoutError::Timeout) => {}
            Ok(Ask::Watch(on)) => {
                watching = on;
                if !on {
                    // Whoever asked knows there's nothing any more.
                    told.clear();
                    covers = Covers::default();
                    players = None;
                    continue;
                }
                asked_again = true;
            }
            Ok(Ask::Do(key, command)) => {
                if let Some(Err(why)) = players.as_mut().map(|p| p.act(&key, command)) {
                    eprintln!("media: {why}");
                }
                wait = AFTER;
                continue;
            }
        }
        if players.is_none() {
            players = Players::new("leafdesk").ok();
        }
        let now = match players.as_mut().map(Players::list) {
            Some(Ok(list)) => covers.dress(list),
            // It may be back the next time, with a way in of its own.
            _ => {
                players = None;
                Vec::new()
            }
        };
        wait = if now.iter().any(|p| p.state != "paused") { PLAYING } else { QUIET };
        if asked_again || is_news(&told, &now, at.elapsed()) {
            tell(&now);
            asked_again = false;
            told = now;
            at = Instant::now();
        }
    }
}

/// Whether anything's different from what was told this long ago, other than time having passed.
fn is_news(told: &[Player], now: &[Player], ago: Duration) -> bool {
    told.len() != now.len()
        || told.iter().zip(now).any(|(before, now)| {
            let since = if before.state == "playing" { ago.as_millis() as f64 * before.speed } else { 0.0 };
            let expected = before.position_ms as f64 + since;
            // At its end it can only wait.
            let expected = before.duration_ms.map_or(expected, |all| expected.min(all as f64));
            (now.position_ms as f64 - expected).abs() > DRIFT_MS || Player { position_ms: now.position_ms, ..before.clone() } != *now
        })
}

/// Covers made small, by which player: each only once.
#[derive(Default)]
struct Covers(HashMap<String, (Arc<Vec<u8>>, Option<Arc<str>>)>);

impl Covers {
    fn dress(&mut self, list: Vec<Playing>) -> Vec<Player> {
        self.0.retain(|key, _| list.iter().any(|p| p.key == *key));
        list.into_iter().map(|p| self.dress_one(p)).collect()
    }

    fn dress_one(&mut self, p: Playing) -> Player {
        let art = p.art.and_then(|art| match self.0.get(&p.key) {
            Some((of, small)) if Arc::ptr_eq(of, &art) => small.clone(),
            _ => {
                let small = small(&art);
                self.0.insert(p.key.clone(), (art, small.clone()));
                small
            }
        });
        Player {
            key: p.key,
            app: p.app,
            title: p.title,
            artist: p.artist,
            album: p.album,
            state: match p.state {
                State::Playing => "playing",
                State::Paused => "paused",
                State::Buffering => "buffering",
            },
            position_ms: p.position_ms,
            duration_ms: p.duration_ms,
            speed: p.speed,
            can_previous: p.can_previous,
            can_next: p.can_next,
            can_seek: p.can_seek,
            art,
        }
    }
}

fn small(art: &[u8]) -> Option<Arc<str>> {
    let mut reader = ImageReader::new(Cursor::new(art)).with_guessed_format().ok()?;
    // It's from any app at all.
    let mut limits = Limits::default();
    limits.max_image_width = Some(8000);
    limits.max_image_height = Some(8000);
    limits.max_alloc = Some(256 * 1024 * 1024);
    reader.limits(limits);
    let picture = reader.decode().ok()?;
    let picture = if picture.width().max(picture.height()) > COVER { picture.thumbnail(COVER, COVER) } else { picture };
    let mut jpeg = Vec::new();
    picture.to_rgb8().write_with_encoder(JpegEncoder::new_with_quality(&mut jpeg, QUALITY)).ok()?;
    Some(format!("data:image/jpeg;base64,{}", STANDARD.encode(jpeg)).into())
}

fn ask(media: &Media, what: Ask) -> Result<(), String> {
    media.0.lock().unwrap_or_else(|e| e.into_inner()).send(what).map_err(|_| "LeafDesk can’t see what’s playing here".into())
}

/// Whether to say what's playing on this computer, as `media` events: now, and whenever that changes.
#[tauri::command]
pub fn watch_media(media: tauri::State<Media>, on: bool) -> Result<(), String> {
    ask(&media, Ask::Watch(on))
}

/// One of a player's buttons. `to`: where to, in milliseconds, for `seek`.
#[tauri::command]
pub fn media_do(media: tauri::State<Media>, key: String, command: String, to: Option<f64>) -> Result<(), String> {
    let command = match command.as_str() {
        "play" => Command::Play,
        "pause" => Command::Pause,
        "toggle" => Command::Toggle,
        "next" => Command::Next,
        "previous" => Command::Previous,
        "seek" => Command::Seek(to.filter(|ms| ms.is_finite() && *ms >= 0.0).ok_or("Where to?")? as u64),
        _ => return Err("LeafDesk can’t do that".into()),
    };
    ask(&media, Ask::Do(key, command))
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{DynamicImage, ImageFormat};

    fn player(position_ms: u64, state: &'static str) -> Player {
        Player {
            key: "a".into(),
            app: "Player".into(),
            title: "Song".into(),
            artist: None,
            album: None,
            state,
            position_ms,
            duration_ms: Some(60_000),
            speed: 1.0,
            can_previous: true,
            can_next: true,
            can_seek: true,
            art: None,
        }
    }

    #[test]
    fn time_passing_is_not_news() {
        let ago = Duration::from_secs(10);
        assert!(!is_news(&[player(5000, "playing")], &[player(15_200, "playing")], ago));
        assert!(!is_news(&[player(59_000, "playing")], &[player(60_000, "playing")], ago));
        assert!(!is_news(&[player(5000, "paused")], &[player(5000, "paused")], ago));
    }

    #[test]
    fn seeking_pausing_and_leaving_are() {
        let ago = Duration::from_secs(10);
        assert!(is_news(&[player(5000, "playing")], &[player(40_000, "playing")], ago));
        assert!(is_news(&[player(5000, "playing")], &[player(15_000, "paused")], ago));
        assert!(is_news(&[player(5000, "playing")], &[], ago));
    }

    #[test]
    fn covers_are_made_small() {
        let mut png = Cursor::new(Vec::new());
        DynamicImage::new_rgba8(900, 600).write_to(&mut png, ImageFormat::Png).unwrap();
        let address = small(png.get_ref()).unwrap();
        let jpeg = STANDARD.decode(address.strip_prefix("data:image/jpeg;base64,").unwrap()).unwrap();
        let picture = image::load_from_memory(&jpeg).unwrap();
        assert_eq!((picture.width(), picture.height()), (300, 200));
        assert!(small(b"not a picture").is_none());
    }
}
