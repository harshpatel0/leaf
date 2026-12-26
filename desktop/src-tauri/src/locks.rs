//! What opens only for you, by Windows Hello. You choose which. It's kept here, not in the window: something locked isn't asked of the phone.
//! It stops someone at your computer, not a program that runs as you.

use std::{
    collections::{BTreeMap, BTreeSet},
    sync::{Mutex, MutexGuard},
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::secrets;

pub const NAME: &str = "locks";
/// Without being used. Closing the window locks everything too.
const OPEN_FOR: Duration = Duration::from_secs(10 * 60);

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Area {
    /// LeafDesk itself.
    App,
    Photos,
    Files,
    Screen,
    /// The phone's apps in windows of their own. Each window asks for itself (features/screen.rs), so this one is only ever on or off.
    Apps,
}

impl Area {
    /// For Windows Hello to show.
    pub fn why(self) -> &'static str {
        match self {
            Area::App => "Open LeafDesk",
            Area::Photos => "See your phone’s photos",
            Area::Files => "See your phone’s files",
            Area::Screen => "Use your phone’s screen",
            Area::Apps => "Open your phone’s apps",
        }
    }

    /// What a question for the phone is about (`DeskQuestions` in src/desk/format.ts).
    pub fn of_question(question: &Value) -> Option<Self> {
        match question["what"].as_str()? {
            "photos" | "albums" | "addToAlbum" | "deletePhotos" | "copies" => Some(Area::Photos),
            "folder" | "recent" | "change" => Some(Area::Files),
            "picture" | "part" => Some(Self::of_file(question)),
            _ => None,
        }
    }

    /// Of a `DeskFileRef`.
    pub fn of_file(what: &Value) -> Self {
        // One that has both is whatever's locked tighter: by its path, any photo can be had.
        if what.get("path").is_some() { Area::Files } else { Area::Photos }
    }
}

/// `Locks` in ui/link/host.ts.
#[derive(Clone, PartialEq, Serialize)]
pub struct State {
    pub on: BTreeSet<Area>,
    /// On, and closed right now.
    pub shut: BTreeSet<Area>,
}

#[derive(Default)]
struct Inner {
    loaded: bool,
    on: BTreeSet<Area>,
    open: BTreeMap<Area, Instant>,
}

impl Inner {
    fn is_shut(&self, area: Area, now: Instant) -> bool {
        let open = self.open.get(&area).is_some_and(|used| area == Area::App || now.duration_since(*used) < OPEN_FOR);
        self.on.contains(&area) && !open
    }
}

#[derive(Default)]
pub struct Locks(Mutex<Inner>);

impl Locks {
    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// If what's saved can't be read, that's an error and not "nothing is locked".
    pub fn load(&self) -> Result<(), String> {
        let on = match secrets::get(NAME)? {
            Some(saved) => serde_json::from_slice(&saved).map_err(|e| e.to_string())?,
            None => BTreeSet::new(),
        };
        let mut inner = self.lock();
        (inner.on, inner.loaded) = (on, true);
        Ok(())
    }

    pub fn is_loaded(&self) -> bool {
        self.lock().loaded
    }

    /// Only after `is_you`. One that's just been switched on stays open for now.
    pub fn switch(&self, area: Area, on: bool) -> Result<(), String> {
        let mut inner = self.lock();
        let mut next = inner.on.clone();
        if on { next.insert(area) } else { next.remove(&area) };
        secrets::set(NAME, &serde_json::to_vec(&next).map_err(|e| e.to_string())?)?;
        inner.on = next;
        inner.open.insert(area, Instant::now());
        Ok(())
    }

    /// Only after `is_you`.
    pub fn open(&self, area: Area) {
        self.lock().open.insert(area, Instant::now());
    }

    pub fn shut_all(&self) {
        self.lock().open.clear();
    }

    pub fn is_on(&self, area: Area) -> bool {
        self.lock().on.contains(&area)
    }

    pub fn is_shut(&self, area: Area) -> bool {
        self.lock().is_shut(area, Instant::now())
    }

    /// Before doing anything with it. Using it keeps it open.
    pub fn check(&self, area: Area) -> Result<(), String> {
        let (mut inner, now) = (self.lock(), Instant::now());
        if inner.is_shut(area, now) {
            return Err("That’s locked. Unlock it with Windows Hello first".into());
        }
        if let Some(used) = inner.open.get_mut(&area) {
            *used = now;
        }
        Ok(())
    }

    pub fn state(&self) -> State {
        let (inner, now) = (self.lock(), Instant::now());
        State { on: inner.on.clone(), shut: inner.on.iter().copied().filter(|area| inner.is_shut(*area, now)).collect() }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn locked(areas: &[Area]) -> Locks {
        Locks(Mutex::new(Inner { loaded: true, on: areas.iter().copied().collect(), open: BTreeMap::new() }))
    }

    #[test]
    fn only_what_is_locked_is_refused() {
        let locks = locked(&[Area::Photos]);
        assert!(locks.check(Area::Photos).is_err());
        assert!(locks.check(Area::Files).is_ok());
        locks.open(Area::Photos);
        assert!(locks.check(Area::Photos).is_ok());
        locks.shut_all();
        assert!(locks.check(Area::Photos).is_err());
    }

    #[test]
    fn shuts_by_itself_when_unused() {
        let locks = locked(&[Area::Files, Area::App]);
        let now = Instant::now();
        locks.lock().open.extend([(Area::Files, now), (Area::App, now)]);
        let later = now + OPEN_FOR;
        assert!(!locks.lock().is_shut(Area::Files, later - Duration::from_secs(1)));
        assert!(locks.lock().is_shut(Area::Files, later));
        // LeafDesk itself only does when its window closes.
        assert!(!locks.lock().is_shut(Area::App, later));
    }

    #[test]
    fn knows_what_a_question_is_about() {
        let of = |question| Area::of_question(&question);
        assert_eq!(of(json!({ "what": "picture", "photo": "1", "size": 9 })), Some(Area::Photos));
        assert_eq!(of(json!({ "what": "picture", "path": "DCIM/a.jpg", "size": 9 })), Some(Area::Files));
        assert_eq!(of(json!({ "what": "part", "photo": "1", "path": "x" })), Some(Area::Files));
        assert_eq!(of(json!({ "what": "recent" })), Some(Area::Files));
        assert_eq!(of(json!({ "what": "card" })), None);
        assert_eq!(of(json!({})), None);
    }
}
