//! What's playing on this computer, in any app that tells the system, and working its controls: what Windows shows in its own media
//! controls, and MPRIS on Linux. macOS has no way for apps to ask.
//!
//! Each system has a file here with the same three functions: `new`, `list` and `act`. They wait for answers, so call them from a thread
//! of their own.

use std::sync::Arc;

#[cfg(target_os = "linux")]
#[path = "linux.rs"]
mod system;
#[cfg(windows)]
#[path = "windows.rs"]
mod system;
#[cfg(not(any(target_os = "linux", windows)))]
#[path = "other.rs"]
mod system;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum State {
    Playing,
    Paused,
    /// Between two songs, or waiting for one.
    Buffering,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Playing {
    /// The same for as long as that player is there.
    pub key: String,
    /// What people call it.
    pub app: String,
    pub title: String,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub state: State,
    /// Now.
    pub position_ms: u64,
    pub duration_ms: Option<u64>,
    pub speed: f64,
    pub can_previous: bool,
    pub can_next: bool,
    pub can_seek: bool,
    /// The cover, as the player gave it: a PNG, a JPEG or something else.
    pub art: Option<Arc<Vec<u8>>>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Command {
    Play,
    Pause,
    Toggle,
    Next,
    Previous,
    /// To this many milliseconds.
    Seek(u64),
}

/// No cover is this big.
const BIGGEST: u64 = 10 * 1024 * 1024;
/// More than anyone has open.
const MOST: usize = 8;

pub struct Players {
    system: system::Players,
    /// In the name of a player that's left out: LeafDesk itself, which plays the phone's videos.
    but: String,
}

impl Players {
    pub fn new(but: &str) -> Result<Self, String> {
        Ok(Self { system: system::Players::new()?, but: but.to_lowercase() })
    }

    pub fn list(&mut self) -> Result<Vec<Playing>, String> {
        let but = &self.but;
        let mut all = self.system.list(&|name| name.to_lowercase().contains(but))?;
        // Something that's open and has nothing in it.
        all.retain(|one| !one.title.trim().is_empty());
        all.truncate(MOST);
        Ok(all)
    }

    /// Fails when it's gone, or won't.
    pub fn act(&mut self, key: &str, command: Command) -> Result<(), String> {
        self.system.act(key, command)
    }
}

fn some(text: String) -> Option<String> {
    let text = text.trim();
    (!text.is_empty()).then(|| text.to_owned())
}
