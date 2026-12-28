//! The newest Leaf, from its releases on GitHub. It comes signed, and only one signed with the key in LeafDesk's tauri.conf.json is used:
//! Android checks who made an update, but not who made the first Leaf on a phone.

use std::{sync::Arc, time::Duration};

use leafdesk_mirror::Outcome;
use minisign_verify::{PublicKey, Signature};
use reqwest::{Client, Response};
use serde::{Deserialize, Serialize};
use tokio::sync::Mutex;

/// The same as NEWEST_LEAF in src/consts/links.ts. tools/release/links.test.ts checks.
const NEWEST: &str = "https://github.com/harshpatel0/leaf/releases/latest/download/leaf.json";
const FROM: &str = "https://github.com/harshpatel0/leaf/releases/download/";
const MOST: u64 = 1 << 30;
const MOST_SAID: u64 = 64 * 1024;
const WAIT: Duration = Duration::from_secs(20);
/// Without any more of it arriving.
const STUCK: Duration = Duration::from_secs(30);

/// leaf.json, which tools/release/release.ts makes.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
pub struct Newest {
    pub version: String,
    size: u64,
    #[serde(skip_serializing)]
    url: String,
    #[serde(skip_serializing)]
    signature: String,
}

impl Newest {
    fn right(&self, from: &str) -> bool {
        let numbers = self.version.split('.').collect::<Vec<_>>();
        numbers.len() == 3
            && numbers.iter().all(|n| !n.is_empty() && n.len() <= 4 && n.bytes().all(|b| b.is_ascii_digit()))
            && (1..=MOST).contains(&self.size)
            && self.url.starts_with(from)
            && !self.url.contains("..")
    }
}

pub struct Leaf {
    client: Client,
    key: PublicKey,
    /// The address of leaf.json, and how the APK's has to start.
    at: String,
    from: String,
    /// Kept, so another phone doesn't need it downloaded again.
    got: Mutex<Option<(Newest, Arc<Vec<u8>>)>>,
}

/// Tauri puts minisign's own text in base64 again.
fn unpack(packed: &str) -> Option<String> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    String::from_utf8(STANDARD.decode(packed.trim()).ok()?).ok()
}

fn trusted() -> Option<PublicKey> {
    let conf: serde_json::Value = serde_json::from_str(include_str!("../../../src-tauri/tauri.conf.json")).ok()?;
    PublicKey::decode(&unpack(conf["plugins"]["updater"]["pubkey"].as_str()?)?).ok()
}

fn signed(key: &PublicKey, apk: &[u8], signature: &str) -> bool {
    unpack(signature).and_then(|text| Signature::decode(&text).ok()).is_some_and(|signature| key.verify(apk, &signature, false).is_ok())
}

/// Where to look. A build for working on this can look elsewhere: LEAF_NEWEST is the address of a leaf.json.
fn places() -> (String, String) {
    #[cfg(debug_assertions)]
    if let Ok(newest) = std::env::var("LEAF_NEWEST") {
        let from = newest.trim_end_matches("leaf.json").to_string();
        return (newest, from);
    }
    leafdesk_updates::own_folder().map_or_else(|| (NEWEST.into(), FROM.into()), own_place)
}

/// The same as `ownPlace` in src/updates/release.ts.
fn own_place(folder: &str) -> (String, String) {
    let from = folder.strip_suffix("/latest/download").map_or_else(|| format!("{folder}/"), |repo| format!("{repo}/download/"));
    (format!("{folder}/leaf.json"), from)
}

/// All of it, unless it's more than `most`. `came` hears how many bytes there are so far.
async fn read(mut answer: Response, most: u64, came: impl Fn(u64)) -> Option<Vec<u8>> {
    let mut all = Vec::new();
    while let Some(piece) = tokio::time::timeout(STUCK, answer.chunk()).await.ok()?.ok()? {
        if (all.len() + piece.len()) as u64 > most {
            return None;
        }
        all.extend_from_slice(&piece);
        came(all.len() as u64);
    }
    Some(all)
}

impl Leaf {
    pub fn new() -> Result<Self, Box<dyn std::error::Error>> {
        let (at, from) = places();
        Self::with(trusted().ok_or("There's no key in LeafDesk's tauri.conf.json")?, at, from)
    }

    fn with(key: PublicKey, at: String, from: String) -> Result<Self, Box<dyn std::error::Error>> {
        let client = Client::builder().connect_timeout(WAIT).user_agent("Leaf Installer").build()?;
        Ok(Self { client, key, at, from, got: Mutex::default() })
    }

    pub async fn newest(&self) -> Outcome<Newest> {
        let answer = self.client.get(&self.at).timeout(WAIT).send().await.map_err(|_| "Couldn’t reach GitHub to get Leaf. Check this computer’s internet")?;
        if !answer.status().is_success() {
            return Err("There’s no Leaf to get right now. Try again later".into());
        }
        let said = read(answer, MOST_SAID, |_| {}).await;
        said.and_then(|said| serde_json::from_slice::<Newest>(&said).ok())
            .filter(|newest| newest.right(&self.from))
            .ok_or_else(|| "GitHub’s answer about the newest Leaf didn’t make sense. Try again later".into())
    }

    /// The APK, downloaded if it hasn't been. `came` hears how much of it has, out of 1.
    pub async fn apk(&self, came: impl Fn(f64)) -> Outcome<Arc<Vec<u8>>> {
        let newest = self.newest().await?;
        let mut got = self.got.lock().await;
        if let Some((_, apk)) = got.as_ref().filter(|(had, _)| *had == newest) {
            return Ok(apk.clone());
        }
        let stopped = || "Leaf didn’t finish downloading. Check this computer’s internet, and try again";
        let answer = self.client.get(&newest.url).send().await.and_then(Response::error_for_status).map_err(|_| stopped())?;
        let apk = read(answer, newest.size, |bytes| came(bytes as f64 / newest.size as f64)).await.ok_or_else(stopped)?;
        if apk.len() as u64 != newest.size {
            return Err(stopped().into());
        }
        if !signed(&self.key, &apk, &newest.signature) {
            return Err("What downloaded isn’t signed by Leaf’s maker, so it wasn’t installed. Please report this on Leaf’s GitHub page".into());
        }
        let apk = Arc::new(apk);
        *got = Some((newest, apk.clone()));
        Ok(apk)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn newest(version: &str, size: u64, url: &str) -> Newest {
        Newest { version: version.into(), size, url: url.into(), signature: String::new() }
    }

    #[test]
    fn finds_leaf_in_someone_elses_folder() {
        let (at, from) = own_place("https://github.com/you/leaf/releases/latest/download");
        assert_eq!(at, "https://github.com/you/leaf/releases/latest/download/leaf.json");
        assert_eq!(from, "https://github.com/you/leaf/releases/download/");
        assert_eq!(own_place("https://example.com/leaf").1, "https://example.com/leaf/");
    }

    #[test]
    fn only_takes_leaf_from_its_own_releases() {
        let url = format!("{FROM}v2.0.1/Leaf.apk");
        assert!(newest("2.0.1", 90_000_000, &url).right(FROM));
        assert!(!newest("2.0.1", 90_000_000, "https://example.com/Leaf.apk").right(FROM));
        assert!(!newest("2.0.1", 90_000_000, &format!("{FROM}../../../else/Leaf.apk")).right(FROM));
        assert!(!newest("2.0.1", 0, &url).right(FROM));
        assert!(!newest("2.0.1", MOST + 1, &url).right(FROM));
        assert!(!newest("2.0", 1, &url).right(FROM));
        assert!(!newest("2.0.1-beta", 1, &url).right(FROM));
    }

    // Made with `tauri signer generate` for this test, and used for nothing else. What's signed is APK.
    const KEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDZGMzQ2OTc0QjBGQTFFQUQKUldTdEh2cXdkR2swYjdyS2JTMFVGMmRDd2VaN052QWNaQnJQWTJjcmIzaWtjNytWRk1ZaVZ6NnMK";
    const SIGNATURE: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVTdEh2cXdkR2swYjNZWURzOGhHV1FVOUZRdFNZMUpKcWY3MmxSOEJvbVpXUXROOXdmclF6VC9YVCs2MVlkaHhtQzV5QWlDa3FaZUsvQlFjZy9ZRXhyQk1pdFJFS1l6QlFzPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk4MzEwNjUxCWZpbGU6TGVhZi5hcGsKeEdMS0xFdEFad3N4cHpNQ0tvNHFIbGdtd0JkNExBMzlmNEdMSmdVK1RaV2pPTzdDeVcxbFJYNlBDY2pydzRnMzM3Z1RiRzB6aUpkaHBYRjV0UklFREE9PQo=";
    const APK: &[u8] = b"this is Leaf";

    /// A GitHub of our own that gives `apk` for any APK, and says it's as big as APK.
    fn github(apk: &'static [u8]) -> Leaf {
        use std::io::{Read, Write};
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let from = format!("http://{}/", server.local_addr().unwrap());
        let said = format!(r#"{{"version":"2.0.1","minAndroid":24,"size":{},"url":"{from}Leaf.apk","signature":"{SIGNATURE}"}}"#, APK.len());
        std::thread::spawn(move || {
            for stream in server.incoming() {
                let mut stream = stream.unwrap();
                let mut asked = [0; 2048];
                let read = stream.read(&mut asked).unwrap();
                let body = if asked[..read].starts_with(b"GET /leaf.json") { said.as_bytes() } else { apk };
                stream.write_all(format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len()).as_bytes()).unwrap();
                stream.write_all(body).unwrap();
            }
        });
        let key = PublicKey::decode(&unpack(KEY).unwrap()).unwrap();
        Leaf::with(key, format!("{from}leaf.json"), from).unwrap()
    }

    #[tokio::test]
    async fn gets_the_newest_and_keeps_it() {
        let leaf = github(APK);
        assert_eq!(leaf.newest().await.unwrap().version, "2.0.1");
        let last = std::cell::Cell::new(0.0);
        let first = leaf.apk(|part| last.set(part)).await.unwrap();
        assert_eq!((&first[..], last.get()), (APK, 1.0));
        // Not downloaded again for the next phone.
        assert!(Arc::ptr_eq(&first, &leaf.apk(|_| panic!("it was")).await.unwrap()));
    }

    #[tokio::test]
    async fn turns_down_one_that_was_changed() {
        assert!(github(b"this is Loaf").apk(|_| {}).await.unwrap_err().contains("isn’t signed"));
        assert!(github(b"this is Leaf, and more").apk(|_| {}).await.unwrap_err().contains("finish downloading"));
        assert!(github(b"this").apk(|_| {}).await.unwrap_err().contains("finish downloading"));
    }

    #[test]
    fn has_a_key_and_wants_a_signature() {
        let key = trusted().unwrap();
        for wrong in ["", "nonsense", "bm9uc2Vuc2U="] {
            assert!(!signed(&key, b"apk", wrong));
        }
    }
}
