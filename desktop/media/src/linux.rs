//! MPRIS: each player has a name on the session bus.

use std::{collections::HashMap, fs, io::Read, sync::Arc, time::Duration};

use percent_encoding::percent_decode_str;
use zbus::{
    blocking::{connection::Builder, Connection},
    zvariant::{ObjectPath, OwnedValue},
};

use crate::{some, Command, Playing, State, BIGGEST};

const NAMES: &str = "org.mpris.MediaPlayer2.";
const PATH: &str = "/org/mpris/MediaPlayer2";
const ROOT: &str = "org.mpris.MediaPlayer2";
const PLAYER: &str = "org.mpris.MediaPlayer2.Player";
/// One that's stuck shouldn't hold up the rest for long.
const ANSWER_WITHIN: Duration = Duration::from_secs(2);

type Properties = HashMap<String, OwnedValue>;

pub struct Players {
    bus: Connection,
    /// Each player's cover, by its address, so it's read once.
    covers: HashMap<String, (String, Option<Arc<Vec<u8>>>)>,
}

fn text(all: &Properties, name: &str) -> Option<String> {
    all.get(name).and_then(|v| v.downcast_ref::<String>().ok()).and_then(some)
}

fn flag(all: &Properties, name: &str) -> bool {
    all.get(name).and_then(|v| v.downcast_ref::<bool>().ok()).unwrap_or(false)
}

/// Players don't agree on which kind of number.
fn number(all: &Properties, name: &str) -> Option<u64> {
    let value = all.get(name)?;
    let signed = value.downcast_ref::<i64>().ok().and_then(|n| u64::try_from(n).ok());
    signed.or_else(|| value.downcast_ref::<u64>().ok()).or_else(|| value.downcast_ref::<f64>().ok().map(|n| n as u64))
}

fn metadata(player: &Properties) -> Properties {
    player.get("Metadata").and_then(|v| v.try_clone().ok()).and_then(|v| Properties::try_from(v).ok()).unwrap_or_default()
}

/// Only a file that's already here.
fn read(address: &str) -> Option<Arc<Vec<u8>>> {
    let path = percent_decode_str(address.strip_prefix("file://")?).decode_utf8().ok()?;
    let mut bytes = Vec::new();
    fs::File::open(path.as_ref()).ok()?.take(BIGGEST).read_to_end(&mut bytes).ok()?;
    Some(Arc::new(bytes))
}

impl Players {
    pub fn new() -> Result<Self, String> {
        let bus = Builder::session().and_then(|b| b.method_timeout(ANSWER_WITHIN).build()).map_err(|e| e.to_string())?;
        Ok(Self { bus, covers: HashMap::new() })
    }

    fn all(&self, name: &str, of: &str) -> zbus::Result<Properties> {
        self.bus.call_method(Some(name), PATH, Some("org.freedesktop.DBus.Properties"), "GetAll", &(of,))?.body().deserialize()
    }

    pub fn list(&mut self, own: &dyn Fn(&str) -> bool) -> Result<Vec<Playing>, String> {
        let names: Vec<String> = self
            .bus
            .call_method(Some("org.freedesktop.DBus"), "/org/freedesktop/DBus", Some("org.freedesktop.DBus"), "ListNames", &())
            .and_then(|said| said.body().deserialize())
            .map_err(|e| e.to_string())?;
        // One that hands on what the others say.
        let players: Vec<String> = names.into_iter().filter(|name| name.starts_with(NAMES) && !name.ends_with(".playerctld")).collect();
        self.covers.retain(|name, _| players.contains(name));
        // One that has just gone, or is stuck, is only left out.
        Ok(players.into_iter().filter_map(|name| self.look(name, own)).collect())
    }

    fn look(&mut self, name: String, own: &dyn Fn(&str) -> bool) -> Option<Playing> {
        let app = self.all(&name, ROOT).ok().and_then(|root| text(&root, "Identity")).unwrap_or_else(|| name[NAMES.len()..].to_owned());
        if own(&app) || own(&name) {
            return None;
        }
        let player = self.all(&name, PLAYER).ok()?;
        let state = match text(&player, "PlaybackStatus")?.as_str() {
            "Playing" => State::Playing,
            "Paused" => State::Paused,
            _ => return None,
        };
        let about = metadata(&player);
        let artists = about.get("xesam:artist").and_then(|v| v.try_clone().ok()).and_then(|v| Vec::<String>::try_from(v).ok()).unwrap_or_default();
        let art = text(&about, "mpris:artUrl").and_then(|address| {
            let kept = self.covers.get(&name).filter(|(of, _)| *of == address).map(|(_, art)| art.clone());
            kept.unwrap_or_else(|| {
                let art = read(&address);
                self.covers.insert(name.clone(), (address, art.clone()));
                art
            })
        });
        Some(Playing {
            app,
            title: text(&about, "xesam:title").unwrap_or_default(),
            artist: some(artists.join(", ")),
            album: text(&about, "xesam:album"),
            state,
            position_ms: number(&player, "Position").unwrap_or(0) / 1000,
            duration_ms: number(&about, "mpris:length").map(|n| n / 1000).filter(|ms| *ms > 0),
            speed: player.get("Rate").and_then(|v| v.downcast_ref::<f64>().ok()).filter(|rate| *rate > 0.0).unwrap_or(1.0),
            can_previous: flag(&player, "CanGoPrevious"),
            can_next: flag(&player, "CanGoNext"),
            can_seek: flag(&player, "CanSeek"),
            art,
            key: name,
        })
    }

    pub fn act(&mut self, key: &str, command: Command) -> Result<(), String> {
        if !key.starts_with(NAMES) {
            return Err("That isn’t a player".into());
        }
        let press = |what: &str| self.bus.call_method(Some(key), PATH, Some(PLAYER), what, &()).map(|_| ());
        let done = match command {
            Command::Play => press("Play"),
            Command::Pause => press("Pause"),
            Command::Toggle => press("PlayPause"),
            Command::Next => press("Next"),
            Command::Previous => press("Previous"),
            Command::Seek(ms) => self.all(key, PLAYER).and_then(|player| {
                // It has to name the song it's for, in case that has changed.
                let song = metadata(&player).remove("mpris:trackid").ok_or(zbus::Error::Failure("nothing to seek in".into()))?;
                let song = song.downcast_ref::<ObjectPath>().map(|p| p.to_string()).or_else(|_| song.downcast_ref::<String>())?;
                let micros = i64::try_from(ms.saturating_mul(1000)).unwrap_or(i64::MAX);
                self.bus.call_method(Some(key), PATH, Some(PLAYER), "SetPosition", &(ObjectPath::try_from(song)?, micros)).map(|_| ())
            }),
        };
        done.map_err(|e| e.to_string())
    }
}
