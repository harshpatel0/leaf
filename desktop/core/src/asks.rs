use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
};

use serde_json::Value;
use tokio::sync::oneshot;

use crate::desk::lock;

/// How the ids of questions asked from this side start. The window makes its own, which its replies go to.
const OURS: &str = "core-";

struct Waiting {
    phone: String,
    answer: oneshot::Sender<Result<Value, String>>,
}

/// Questions this side has asked a phone itself, and not the window: pieces of a video being watched, pictures.
#[derive(Default)]
pub struct Asks {
    next: AtomicU64,
    waiting: Mutex<HashMap<String, Waiting>>,
}

impl Asks {
    /// The id to ask with, and where the answer will come.
    pub fn begin(&self, phone: &str) -> (String, oneshot::Receiver<Result<Value, String>>) {
        let id = format!("{OURS}{}", self.next.fetch_add(1, Ordering::Relaxed));
        let (answer, answered) = oneshot::channel();
        lock(&self.waiting).insert(id.clone(), Waiting { phone: phone.into(), answer });
        (id, answered)
    }

    pub fn forget(&self, id: &str) {
        lock(&self.waiting).remove(id);
    }

    /// False when the message is somebody else's.
    pub fn heard(&self, phone: &str, message: &mut Value) -> bool {
        if message["t"] != "reply" || !message["id"].as_str().is_some_and(|id| id.starts_with(OURS)) {
            return false;
        }
        let mut waiting = lock(&self.waiting);
        let id = message["id"].as_str().unwrap_or_default();
        // Only the phone that was asked may answer. One too late is nobody's.
        if waiting.get(id).is_some_and(|w| w.phone == phone) {
            if let Some(w) = waiting.remove(id) {
                let said = if message["ok"] == true { Ok(message["value"].take()) } else { Err(message["message"].as_str().unwrap_or("Your phone couldn’t do that").into()) };
                let _ = w.answer.send(said);
            }
        }
        true
    }

    /// Something is still waiting for this phone's answer.
    pub fn any(&self, phone: &str) -> bool {
        lock(&self.waiting).values().any(|w| w.phone == phone)
    }

    /// The phone has gone: whoever is waiting hears so at once.
    pub fn gone(&self, phone: &str) {
        lock(&self.waiting).retain(|_, w| w.phone != phone);
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn only_the_phone_that_was_asked_answers() {
        let asks = Asks::default();
        let (id, mut answered) = asks.begin("a");
        assert!(asks.heard("b", &mut json!({ "t": "reply", "id": id, "ok": true, "value": 1 })));
        assert!(answered.try_recv().is_err());
        assert!(asks.heard("a", &mut json!({ "t": "reply", "id": id, "ok": true, "value": 2 })));
        assert_eq!(answered.try_recv().unwrap(), Ok(json!(2)));
        // The window's own.
        assert!(!asks.heard("a", &mut json!({ "t": "reply", "id": "x", "ok": true, "value": 2 })));
    }

    #[test]
    fn gone_ends_the_wait() {
        let asks = Asks::default();
        let (_, mut answered) = asks.begin("a");
        asks.gone("b");
        assert_eq!(answered.try_recv(), Err(oneshot::error::TryRecvError::Empty));
        asks.gone("a");
        assert_eq!(answered.try_recv(), Err(oneshot::error::TryRecvError::Closed));
    }
}
