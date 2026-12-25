//! Notifications of the computer's own, with a picture, buttons, and somewhere to type a reply, on Linux, macOS and Windows.
//!
//! Each system has a file here with the same three functions: `new`, `show` and `withdraw`. What was pressed comes back as a [`Heard`].
//! It only works while LeafDesk runs, as it needs the phone anyway.

use std::{path::PathBuf, sync::Arc};

#[cfg(target_os = "linux")]
#[path = "linux.rs"]
mod system;
#[cfg(target_os = "macos")]
#[path = "macos.rs"]
mod system;
#[cfg(windows)]
#[path = "windows.rs"]
mod system;
#[cfg(any(windows, test))]
mod toast;

/// Which app they're from.
pub struct App {
    pub name: String,
    /// The bundle's identifier. On Windows, it's what the installed shortcut goes by, and without one nothing's shown.
    pub id: String,
}

pub struct Notice {
    /// One with the same key takes its place.
    pub key: String,
    /// The app on the phone it's from.
    pub app: String,
    pub title: String,
    pub body: String,
    /// Someone's picture or an app's icon: a PNG or JPEG file.
    pub picture: Option<PathBuf>,
    /// It's a person, so it's shown round where that can be chosen.
    pub person: bool,
    /// What to say in the empty reply box. None: it can't be replied to.
    pub reply: Option<String>,
    pub actions: Vec<Action>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Action {
    pub index: i64,
    pub title: String,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Heard {
    /// It was clicked.
    Open,
    /// Its Reply button was pressed, on a system with nowhere to type in a notification.
    WantsReply,
    Reply(String),
    Action(i64),
}

/// Given the notice's key.
type Listener = Arc<dyn Fn(&str, Heard) + Send + Sync>;

/// More buttons than this don't fit on any of them.
const MOST_ACTIONS: usize = 3;

pub struct Notices(system::Notices);

impl Notices {
    pub fn new(app: App, heard: impl Fn(&str, Heard) + Send + Sync + 'static) -> Self {
        Self(system::Notices::new(app, Arc::new(heard)))
    }

    pub async fn show(&self, mut notice: Notice) -> Result<(), String> {
        notice.actions.truncate(MOST_ACTIONS);
        self.0.show(notice).await
    }

    /// Takes it away, if it's still there: it was dealt with on the phone.
    pub async fn withdraw(&self, key: &str) {
        self.0.withdraw(key).await;
    }
}

/// What systems call it: a phone's own keys can be longer than they allow.
#[cfg(any(windows, target_os = "macos", test))]
fn tag(key: &str) -> String {
    use sha2::{Digest, Sha256};
    hex::encode(&Sha256::digest(key.as_bytes())[..16])
}

/// What a button says it is, for systems that only give back a name.
const OPEN: &str = "default";
const REPLY: &str = "reply";

fn name_of(action: &Action) -> String {
    format!("action:{}", action.index)
}

fn pressed(name: &str, text: Option<String>) -> Option<Heard> {
    match (name, text) {
        (OPEN, _) => Some(Heard::Open),
        (REPLY, Some(text)) if !text.trim().is_empty() => Some(Heard::Reply(text)),
        (REPLY, _) => Some(Heard::WantsReply),
        _ => name.strip_prefix("action:")?.parse().ok().map(Heard::Action),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hears_what_was_pressed() {
        assert_eq!(pressed(OPEN, None), Some(Heard::Open));
        assert_eq!(pressed(REPLY, Some("Yep".into())), Some(Heard::Reply("Yep".into())));
        assert_eq!(pressed(REPLY, Some("  ".into())), Some(Heard::WantsReply));
        assert_eq!(pressed(&name_of(&Action { index: 4, title: "Mute".into() }), None), Some(Heard::Action(4)));
        assert_eq!(pressed("action:x", None), None);
        assert_eq!(pressed("something", None), None);
    }

    #[test]
    fn tags_are_short_and_differ() {
        assert_eq!(tag("0|com.whatsapp|1").len(), 32);
        assert_ne!(tag("a"), tag("b"));
    }
}
