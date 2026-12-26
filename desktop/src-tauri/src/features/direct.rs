//! When WiFi Direct is open. It's hard on the phone's battery, so something has to need it: a page of photos, a file on its way, the
//! phone's screen. Each says so for as long as that is, and it closes a little after the last. The opening and closing is leafdesk-core's.

use std::{
    collections::{HashMap, HashSet},
    sync::{Mutex, MutexGuard},
    time::{Duration, Instant},
};

use leafdesk_core::{DeskEvent, DirectState, Way};
use tauri::{AppHandle, Manager, State, WebviewWindow};
use tokio::{sync::Notify, time::timeout};

use crate::running::{running, Started};

/// After the last thing that needed it. Going back to photos soon after shouldn't take as long again.
const LINGER: Duration = Duration::from_secs(20);
/// When it didn't work, and it's to be on all the time.
const TRY_AGAIN: Duration = Duration::from_secs(120);
const LOOK_EVERY: Duration = Duration::from_secs(2);
/// In place of Bluetooth, because you said so: `always` in the settings, `session` in the phone's menu.
const STANDING: [&str; 2] = ["always", "session"];

struct Needs {
    what: HashSet<String>,
    /// Since when nothing has.
    idle: Instant,
    failed: Option<Instant>,
    /// You went back to Bluetooth, so `always` waits until the phone connects again.
    back: bool,
}

impl Needs {
    fn new() -> Self {
        Self { what: HashSet::new(), idle: Instant::now(), failed: None, back: false }
    }

    fn set(&mut self, what: String, on: bool) {
        if on {
            // A page that has only come back, as after losing the phone, hasn't asked: that would lose it again and again.
            let asked = !what.ends_with(" page") || self.failed.is_none_or(|at| at.elapsed() > TRY_AGAIN);
            self.back &= !STANDING.contains(&what.as_str());
            self.what.insert(what);
            // You asked, so it's tried now.
            if asked {
                self.failed = None;
            }
        } else if self.what.remove(&what) && !self.is_needed() {
            self.idle = Instant::now();
        }
    }

    /// What asked for it has to ask again: a page that's still open shouldn't go on trying by itself.
    fn fail(&mut self) {
        self.what.retain(|what| STANDING.contains(&what.as_str()));
        (self.failed, self.idle) = (Some(Instant::now()), Instant::now());
    }

    fn go_back(&mut self) {
        self.what.remove(STANDING[1]);
        self.back = true;
        self.fail();
    }

    fn is_needed(&self) -> bool {
        self.what.iter().any(|what| !self.back || what != STANDING[0])
    }

    /// None: leave it as it is.
    fn wish(&self, way: Option<Way>, busy: bool) -> Option<bool> {
        match way {
            Some(Way::Bluetooth) => (self.is_needed() && self.failed.is_none_or(|at| at.elapsed() > TRY_AGAIN)).then_some(true),
            Some(Way::Direct) => (!self.is_needed() && !busy && self.idle.elapsed() > LINGER).then_some(false),
            _ => None,
        }
    }
}

#[derive(Default)]
pub struct Direct {
    needs: Mutex<HashMap<String, Needs>>,
    changed: Notify,
}

impl Direct {
    fn all(&self) -> MutexGuard<'_, HashMap<String, Needs>> {
        self.needs.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn need(&self, phone: &str, what: &str, on: bool) {
        self.all().entry(phone.into()).or_insert_with(Needs::new).set(what.into(), on);
        self.changed.notify_one();
    }

    /// From leafdesk-core, on its way to the windows.
    pub fn heard(&self, event: &DeskEvent) {
        match event {
            DeskEvent::Direct { phone, state: DirectState::Off, why: Some(_) } => {
                if let Some(needs) = self.all().get_mut(phone) {
                    needs.fail();
                }
            }
            // The pages that need it ask again once it's back.
            DeskEvent::Disconnected { phone } => {
                if let Some(needs) = self.all().get_mut(phone) {
                    needs.what.retain(|what| what == STANDING[0]);
                    needs.back = false;
                }
            }
            DeskEvent::Unpaired { phone } => {
                self.all().remove(phone);
            }
            _ => {}
        }
        self.changed.notify_one();
    }
}

pub fn set_up(app: &AppHandle) {
    app.manage(Direct::default());
    tauri::async_runtime::spawn(look(app.clone()));
}

async fn look(app: AppHandle) {
    let direct = app.state::<Direct>();
    loop {
        let _ = timeout(LOOK_EVERY, direct.changed.notified()).await;
        let started = app.state::<Started>();
        let Ok(running) = running(&started) else { continue };
        for phone in running.desk.phones() {
            let wish = {
                let busy = running.desk.is_moving(&phone.id);
                direct.all().get(&phone.id).and_then(|needs| needs.wish(phone.way, busy))
            };
            match wish {
                Some(true) if phone.direct => running.desk.use_direct(&phone.id, true),
                Some(false) => running.desk.use_direct(&phone.id, false),
                _ => {}
            }
        }
    }
}

/// `what` in this window needs it, or no longer does.
#[tauri::command]
pub fn need_direct(direct: State<Direct>, window: WebviewWindow, phone: &str, what: &str, on: bool) {
    // The windows may each have such a page open.
    let what = if STANDING.contains(&what) { what.to_string() } else { format!("{} {what}", window.label()) };
    direct.need(phone, &what, on);
}

/// Now, whatever still needs it.
#[tauri::command]
pub fn close_direct(started: State<Started>, direct: State<Direct>, phone: &str) -> Result<(), String> {
    if let Some(needs) = direct.all().get_mut(phone) {
        needs.go_back();
    }
    running(&started)?.desk.use_direct(phone, false);
    Ok(())
}

/// Why this computer can't do it. None: it can.
#[tauri::command]
pub async fn direct_unable(started: State<'_, Started>) -> Result<Option<String>, String> {
    let desk = running(&started)?.desk.clone();
    tauri::async_runtime::spawn_blocking(move || desk.direct_unable()).await.map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ago(time: Duration) -> Instant {
        Instant::now().checked_sub(time + Duration::from_secs(1)).unwrap()
    }

    #[test]
    fn opens_only_for_something() {
        let mut needs = Needs::new();
        assert_eq!(needs.wish(Some(Way::Bluetooth), false), None);
        needs.set("main photos".into(), true);
        assert_eq!(needs.wish(Some(Way::Bluetooth), false), Some(true));
        // There's something better, or nothing at all.
        assert_eq!(needs.wish(Some(Way::Wifi), false), None);
        assert_eq!(needs.wish(None, false), None);
    }

    #[test]
    fn closes_a_little_after_the_last() {
        let mut needs = Needs::new();
        needs.set("main photos".into(), true);
        needs.set("screen".into(), true);
        needs.set("main photos".into(), false);
        needs.idle = ago(LINGER);
        assert_eq!(needs.wish(Some(Way::Direct), false), None);
        needs.set("screen".into(), false);
        assert_eq!(needs.wish(Some(Way::Direct), false), None);
        needs.idle = ago(LINGER);
        // A file is still on its way.
        assert_eq!(needs.wish(Some(Way::Direct), true), None);
        assert_eq!(needs.wish(Some(Way::Direct), false), Some(false));
    }

    #[test]
    fn does_not_keep_trying() {
        let mut needs = Needs::new();
        needs.set("main photos".into(), true);
        needs.set("always".into(), true);
        needs.fail();
        assert_eq!(needs.what, HashSet::from(["always".to_string()]));
        assert_eq!(needs.wish(Some(Way::Bluetooth), false), None);
        needs.failed = Some(ago(TRY_AGAIN));
        assert_eq!(needs.wish(Some(Way::Bluetooth), false), Some(true));
    }

    #[test]
    fn a_page_that_comes_back_does_not_try_again() {
        let mut needs = Needs::new();
        needs.set("main page".into(), true);
        needs.fail();
        needs.set("main page".into(), true);
        assert_eq!(needs.wish(Some(Way::Bluetooth), false), None);
        // You pressed the button, which says so first.
        needs.set("main this".into(), true);
        assert_eq!(needs.wish(Some(Way::Bluetooth), false), Some(true));
    }

    #[test]
    fn goes_back_to_bluetooth() {
        let mut needs = Needs::new();
        needs.set("always".into(), true);
        needs.go_back();
        needs.failed = Some(ago(TRY_AGAIN));
        assert_eq!(needs.wish(Some(Way::Bluetooth), false), None);
        // Photos still open it, and only for as long as they need it.
        needs.set("main photos".into(), true);
        assert_eq!(needs.wish(Some(Way::Bluetooth), false), Some(true));
        needs.set("main photos".into(), false);
        needs.idle = ago(LINGER);
        assert_eq!(needs.wish(Some(Way::Direct), false), Some(false));
        needs.set("session".into(), true);
        assert_eq!(needs.wish(Some(Way::Bluetooth), false), Some(true));
    }
}
