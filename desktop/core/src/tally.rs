use std::collections::HashMap;

use serde_json::Value;

/// How many kinds the diary gets.
const MOST: usize = 5;

/// What takes up a slow connection, by kind of message, for the diary. Only what LeafDesk itself calls things: nothing of what they say.
#[derive(Default)]
pub(crate) struct Tally {
    /// Questions on their way, and what each is about.
    asked: HashMap<String, String>,
    /// Bytes, and how many messages.
    came: HashMap<String, (u64, u32)>,
}

impl Tally {
    pub fn asked(&mut self, message: &Value) {
        if let ("ask", Some(id), Some(what)) = (message["t"].as_str().unwrap_or_default(), message["id"].as_str(), message["what"].as_str()) {
            self.asked.insert(id.into(), if what == "call" { message["name"].as_str().unwrap_or(what) } else { what }.into());
        }
    }

    /// `bytes`: as it came, packed.
    pub fn heard(&mut self, message: &Value, bytes: u64) {
        let kind = match message["t"].as_str() {
            Some("reply") => message["id"].as_str().and_then(|id| self.asked.remove(id)).unwrap_or_else(|| "answers".into()),
            // The phone's own word, so not just anything.
            Some(kind) if kind.len() < 20 && kind.chars().all(|c| c.is_ascii_alphanumeric()) => kind.into(),
            _ => "something else".into(),
        };
        let so_far = self.came.entry(kind).or_default();
        *so_far = (so_far.0 + bytes, so_far.1 + 1);
    }

    /// The biggest first.
    pub fn most(&self) -> String {
        let mut all: Vec<_> = self.came.iter().collect();
        all.sort_by(|a, b| b.1.cmp(a.1).then(a.0.cmp(b.0)));
        all.iter().take(MOST).map(|(kind, (bytes, count))| format!("{kind} {:.1} KB in {count}", *bytes as f64 / 1000.0)).collect::<Vec<_>>().join(", ")
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn says_what_took_the_most() {
        let mut tally = Tally::default();
        tally.asked(&json!({ "t": "ask", "id": "1", "what": "call", "name": "apps.list", "args": [] }));
        tally.asked(&json!({ "t": "ask", "id": "2", "what": "glance" }));
        tally.heard(&json!({ "t": "reply", "id": "1" }), 5000);
        tally.heard(&json!({ "t": "reply", "id": "2" }), 700);
        tally.heard(&json!({ "t": "cards" }), 2000);
        tally.heard(&json!({ "t": "cards" }), 1500);
        tally.heard(&json!({ "t": "Someone’s name" }), 100);
        assert_eq!(tally.most(), "apps.list 5.0 KB in 1, cards 3.5 KB in 2, glance 0.7 KB in 1, something else 0.1 KB in 1");
    }
}
