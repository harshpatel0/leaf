//! Keys for outside services (Leaf's Settings → Connections), as the phone gives them. They're kept in the system's keychain and
//! nowhere else, and the window never sees one: it gets a stand-in for each, which only becomes the key in a request to
//! that service itself (features/web.rs).

use std::{
    collections::{BTreeMap, HashMap},
    sync::{Mutex, MutexGuard},
};

use serde_json::{json, Value};

/// Each service, and the only places its key may go. A new one is a line here, and in src/desk/features/serviceKeys.ts.
const SERVICES: &[(&str, &[&str])] = &[
    ("tomtom", &["api.tomtom.com"]),
    ("google-maps", &["routes.googleapis.com", "places.googleapis.com"]),
    ("tmdb", &["api.themoviedb.org"]),
    ("youtube", &["www.googleapis.com"]),
    ("genius", &["api.genius.com"]),
    ("tavily", &["api.tavily.com"]),
];
const LONGEST: usize = 1000;

type Keys = BTreeMap<String, String>;

/// Every phone's keys, by its id.
#[derive(Default)]
pub struct ServiceKeys(Mutex<HashMap<String, Keys>>);

fn entry(phone: &str) -> keyring::Result<keyring::Entry> {
    keyring::Entry::new("LeafDesk", &format!("keys from {phone}"))
}

fn save(phone: &str, keys: &Keys) -> keyring::Result<()> {
    let entry = entry(phone)?;
    if keys.is_empty() {
        return match entry.delete_credential() {
            Err(keyring::Error::NoEntry) => Ok(()),
            done => done,
        };
    }
    entry.set_secret(&serde_json::to_vec(keys).unwrap_or_default())
}

/// What the window gets instead of a key. Some of Leaf's code tells a service's two kinds of key apart by their look (long, with
/// dots), so that's the same. Nothing in it changes inside an address.
fn stand_in(service: &str, phone: &str, key: &str) -> String {
    let long = key.len() > 40 && key.contains('.');
    format!("leafdesk-key-{service}-{phone}{}", if long { ".kept-in-the-keychain" } else { "" })
}

/// Where in a request a key goes, since each needs it written its own way.
#[derive(Clone, Copy)]
pub enum Place {
    Address,
    Header,
    Json,
}

fn written(key: &str, place: Place) -> String {
    match place {
        Place::Header => key.into(),
        Place::Json => json!(key).to_string().trim_matches('"').into(),
        Place::Address => key.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-._~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect(),
    }
}

impl ServiceKeys {
    fn lock(&self) -> MutexGuard<'_, HashMap<String, Keys>> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Takes a phone's keys out of the keychain. Without them, its cards only lack what needs a key.
    pub fn load(&self, phone: &str) {
        if let Some(keys) = entry(phone).and_then(|e| e.get_secret()).ok().and_then(|saved| serde_json::from_slice(&saved).ok()) {
            self.lock().insert(phone.into(), keys);
        }
    }

    /// Everything a phone gave goes.
    pub fn forget(&self, phone: &str) {
        self.lock().remove(phone);
        let _ = save(phone, &Keys::new());
    }

    /// Looks at each message before the window does. Takes the keys out of the one that has them, and forgets them once
    /// this computer may no longer have them. Can take as long as the keychain does.
    pub fn heard(&self, phone: &str, message: &mut Value) {
        match message["t"].as_str() {
            Some("hello") if !message["may"].as_array().is_some_and(|may| may.contains(&json!("keys"))) => {
                if self.lock().contains_key(phone) {
                    self.forget(phone);
                }
            }
            Some("keys") => {
                let given = message["keys"].take();
                let keys: Keys = SERVICES
                    .iter()
                    .filter_map(|(service, _)| Some((service.to_string(), given[*service].as_str()?.trim().to_string())))
                    .filter(|(_, key)| !key.is_empty() && key.len() <= LONGEST && key.is_ascii())
                    .collect();
                message["keys"] = keys.iter().map(|(service, key)| (service.clone(), json!(stand_in(service, phone, key)))).collect::<serde_json::Map<_, _>>().into();
                if self.lock().get(phone) == Some(&keys) {
                    return;
                }
                // Not saved? They still work until LeafDesk closes, and the phone sends them again next time.
                let _ = save(phone, &keys);
                self.lock().insert(phone.into(), keys);
            }
            _ => {}
        }
    }

    /// Puts keys where their stand-ins are, in something that's going to `host` and nowhere else.
    pub fn fill(&self, text: &str, host: &str, place: Place) -> String {
        self.swap(text, host, |stand_in, key, text| text.replace(stand_in, &written(key, place)))
    }

    /// The other way: an address the service gave back may have the key in it.
    pub fn hide(&self, address: &str, host: &str) -> String {
        self.swap(address, host, |stand_in, key, text| text.replace(&written(key, Place::Address), stand_in))
    }

    fn swap(&self, text: &str, host: &str, change: impl Fn(&str, &str, &str) -> String) -> String {
        let mut text = text.to_string();
        for (service, _) in SERVICES.iter().filter(|(_, hosts)| hosts.contains(&host)) {
            for (phone, keys) in self.lock().iter() {
                if let Some(key) = keys.get(*service) {
                    text = change(&stand_in(service, phone, key), key, &text);
                }
            }
        }
        text
    }
}

#[cfg(test)]
impl ServiceKeys {
    pub fn with(phone: &str, service: &str, key: &str) -> Self {
        let keys = Self::default();
        keys.lock().insert(phone.into(), Keys::from([(service.into(), key.into())]));
        keys
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_key_only_goes_to_its_own_service() {
        let keys = ServiceKeys::with("ab12", "tomtom", "s/cret");
        let asked = format!("https://x/?key={}", stand_in("tomtom", "ab12", "s/cret"));
        assert_eq!(keys.fill(&asked, "api.tomtom.com", Place::Address), "https://x/?key=s%2Fcret");
        assert_eq!(keys.hide("https://x/?key=s%2Fcret", "api.tomtom.com"), asked);
        for host in ["api.tomtom.com.evil.example", "tomtom.com", "api.themoviedb.org"] {
            assert_eq!(keys.fill(&asked, host, Place::Address), asked);
        }
    }

    #[test]
    fn stand_ins_look_like_what_they_stand_for() {
        let long = format!("{}.{}", "a".repeat(30), "b".repeat(30));
        let like_a_token = |s: &str| s.len() > 40 && s.contains('.');
        assert!(like_a_token(&stand_in("tmdb", "0011223344556677", &long)));
        assert!(!like_a_token(&stand_in("tmdb", "0011223344556677", "0123456789abcdef")));
    }
}
