//! What Windows shows in its own media controls.

use std::{
    collections::HashMap,
    sync::Arc,
    time::{SystemTime, UNIX_EPOCH},
};

use windows::{
    core::{Result, HSTRING},
    Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionMediaProperties as Properties, GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    },
    Storage::Streams::DataReader,
    Win32::{
        System::Com::{CoInitializeEx, CoTaskMemFree, COINIT_MULTITHREADED},
        UI::Shell::{IShellItem, SHCreateItemFromParsingName, SIGDN_NORMALDISPLAY},
    },
};

use crate::{some, Command, Playing, State, BIGGEST};

/// Windows counts time in tenths of a microsecond.
const TICKS_A_MS: i64 = 10_000;
/// From 1601, where Windows starts, to 1970.
const TO_1970_MS: i64 = 11_644_473_600_000;
/// Players often say what's playing a moment before they have its cover, so it's looked for this many times.
const LOOKS: u32 = 5;
const A_DAY_MS: i64 = 24 * 60 * 60 * 1000;

struct Cover {
    /// Which song.
    of: (String, String),
    art: Option<Arc<Vec<u8>>>,
    looks: u32,
}

pub struct Players {
    manager: Manager,
    covers: HashMap<String, Cover>,
    names: HashMap<String, String>,
}

/// By what the Start menu calls it. Some go by something nobody would know, such as Firefox's 308046B0AF4A39CB.
fn name_of(id: &str) -> String {
    let shown = || -> Result<String> {
        // Its name is Windows' to free.
        unsafe {
            let item: IShellItem = SHCreateItemFromParsingName(&HSTRING::from(format!("shell:AppsFolder\\{id}")), None)?;
            let name = item.GetDisplayName(SIGDN_NORMALDISPLAY)?;
            let text = name.to_string();
            CoTaskMemFree(Some(name.0 as *const _));
            Ok(text.unwrap_or_default())
        }
    };
    shown().ok().and_then(some).unwrap_or_else(|| plain_name(id))
}

/// `C:\Apps\vlc.exe` is Vlc.
fn plain_name(id: &str) -> String {
    let file = id.rsplit(['\\', '/']).next().unwrap_or(id);
    let name = file.strip_suffix(".exe").or_else(|| file.strip_suffix(".EXE")).unwrap_or(file);
    let mut letters = name.chars();
    letters.next().map_or_else(|| id.to_owned(), |first| first.to_uppercase().chain(letters).collect())
}

fn picture(about: &Properties) -> Result<Vec<u8>> {
    let stream = about.Thumbnail()?.OpenReadAsync()?.join()?;
    let size = stream.Size()?.min(BIGGEST) as u32;
    let reader = DataReader::CreateDataReader(&stream)?;
    let mut bytes = vec![0; reader.LoadAsync(size)?.join()? as usize];
    reader.ReadBytes(&mut bytes)?;
    Ok(bytes)
}

impl Players {
    pub fn new() -> std::result::Result<Self, String> {
        // It may have been set up already, which is just as good.
        let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        let manager = Manager::RequestAsync().and_then(|asked| asked.join()).map_err(|e| e.message())?;
        Ok(Self { manager, covers: HashMap::new(), names: HashMap::new() })
    }

    /// Each with its key. An app can have more than one.
    fn sessions(&self) -> Result<Vec<(String, String, Session)>> {
        let mut seen: HashMap<String, usize> = HashMap::new();
        let mut all = Vec::new();
        for session in self.manager.GetSessions()? {
            let Ok(id) = session.SourceAppUserModelId().map(|id| id.to_string()) else { continue };
            let nth = seen.entry(id.clone()).or_default();
            all.push((format!("{id}#{nth}"), id, session));
            *nth += 1;
        }
        Ok(all)
    }

    pub fn list(&mut self, own: &dyn Fn(&str) -> bool) -> std::result::Result<Vec<Playing>, String> {
        let sessions = self.sessions().map_err(|e| e.message())?;
        self.covers.retain(|key, _| sessions.iter().any(|(there, ..)| there == key));
        let mut all = Vec::new();
        for (key, id, session) in sessions {
            let app = self.names.entry(id.clone()).or_insert_with(|| name_of(&id)).clone();
            if own(&id) || own(&app) {
                continue;
            }
            // One that has just gone is only left out.
            if let Ok(Some(playing)) = self.look(key, app, &session) {
                all.push(playing);
            }
        }
        Ok(all)
    }

    fn look(&mut self, key: String, app: String, session: &Session) -> Result<Option<Playing>> {
        let info = session.GetPlaybackInfo()?;
        let state = match info.PlaybackStatus()? {
            Status::Playing => State::Playing,
            Status::Paused => State::Paused,
            Status::Changing => State::Buffering,
            _ => return Ok(None),
        };
        let about = session.TryGetMediaPropertiesAsync()?.join()?;
        let (title, artist) = (about.Title()?.to_string(), about.Artist()?.to_string());
        let of = (title.clone(), artist.clone());
        let cover = self.covers.entry(key.clone()).or_insert_with(|| Cover { of: of.clone(), art: None, looks: 0 });
        if cover.of != of {
            *cover = Cover { of, art: None, looks: 0 };
        }
        if cover.looks < LOOKS {
            cover.looks += 1;
            if let Some(found) = picture(&about).ok().filter(|bytes| !bytes.is_empty()) {
                if cover.art.as_deref() != Some(&found) {
                    cover.art = Some(Arc::new(found));
                }
            }
        }
        let speed = info.PlaybackRate().and_then(|rate| rate.Value()).ok().filter(|rate| *rate > 0.0).unwrap_or(1.0);
        let controls = info.Controls()?;
        let time = session.GetTimelineProperties()?;
        let (start, end) = (time.StartTime()?.Duration / TICKS_A_MS, time.EndTime()?.Duration / TICKS_A_MS);
        let said = time.Position()?.Duration / TICKS_A_MS - start;
        // It's only said now and then, and when.
        let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
        let age = now - (time.LastUpdatedTime()?.UniversalTime / TICKS_A_MS - TO_1970_MS);
        let since = if state == State::Playing && (0..A_DAY_MS).contains(&age) { (age as f64 * speed) as i64 } else { 0 };
        let duration = u64::try_from(end - start).ok().filter(|ms| *ms > 0);
        let position = u64::try_from(said + since).unwrap_or(0);
        Ok(Some(Playing {
            key,
            app,
            title,
            artist: some(artist),
            album: some(about.AlbumTitle()?.to_string()),
            state,
            position_ms: duration.map_or(position, |all| position.min(all)),
            duration_ms: duration,
            speed,
            can_previous: controls.IsPreviousEnabled()?,
            can_next: controls.IsNextEnabled()?,
            can_seek: controls.IsPlaybackPositionEnabled()?,
            art: cover.art.clone(),
        }))
    }

    pub fn act(&mut self, key: &str, command: Command) -> std::result::Result<(), String> {
        let sessions = self.sessions().map_err(|e| e.message())?;
        let (.., session) = sessions.iter().find(|(there, ..)| there == key).ok_or("It isn’t open any more")?;
        let press = || match command {
            Command::Play => session.TryPlayAsync(),
            Command::Pause => session.TryPauseAsync(),
            Command::Toggle => session.TryTogglePlayPauseAsync(),
            Command::Next => session.TrySkipNextAsync(),
            Command::Previous => session.TrySkipPreviousAsync(),
            Command::Seek(ms) => {
                let start = session.GetTimelineProperties()?.StartTime()?.Duration;
                session.TryChangePlaybackPositionAsync(start + i64::try_from(ms).unwrap_or(0).saturating_mul(TICKS_A_MS))
            }
        };
        match press().and_then(|asked| asked.join()) {
            Ok(true) => Ok(()),
            Ok(false) => Err("That app didn’t do it".into()),
            Err(e) => Err(e.message()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_what_the_start_menu_does_not() {
        assert_eq!(plain_name(r"C:\Apps\vlc.exe"), "Vlc");
        assert_eq!(plain_name("Chrome"), "Chrome");
    }
}
