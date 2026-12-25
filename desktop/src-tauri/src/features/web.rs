//! What Leaf's own cards ask the internet: headlines, scores, forecasts, posters. The window can't ask by itself (its content policy
//! keeps it to itself, and those services don't allow web pages), so `fetch` in ui/web.ts comes here. Nothing on this
//! computer or the network it's on can be reached this way, wherever a card's data or a redirect points.

use std::{
    collections::HashMap,
    error::Error,
    net::{IpAddr, Ipv4Addr, SocketAddr},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use base64::{prelude::BASE64_STANDARD, Engine};
use reqwest::{
    dns::{Addrs, Name, Resolve, Resolving},
    header::{HeaderMap, HeaderName, HeaderValue, ACCEPT, CONTENT_TYPE, LOCATION, USER_AGENT},
    redirect::Policy,
    Client, Method, Url,
};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};

use crate::service_keys::{Place, ServiceKeys};

const WAIT: Duration = Duration::from_secs(25);
const HOPS: usize = 6;
const MOST: usize = 8 * 1024 * 1024;
/// Services such as OpenStreetMap want to know what's asking. It says nothing about who.
const NAME: &str = concat!("LeafDesk/", env!("CARGO_PKG_VERSION"));

/// Pictures already fetched, so scrolling past one again doesn't ask for it again.
const KEEP_BYTES: usize = 64 * 1024 * 1024;
const KEEP_FOR: Duration = Duration::from_secs(12 * 3600);

/// Headers a card has no business setting.
const NEVER: &[&str] = &["host", "cookie", "origin", "referer", "connection", "content-length", "transfer-encoding", "accept-encoding", "proxy-authorization"];

#[derive(Deserialize)]
pub struct Question {
    url: String,
    method: String,
    headers: Vec<(String, String)>,
    body: Option<String>,
}

/// `WebAnswer` in ui/link/host.ts.
#[derive(Serialize)]
pub struct Answer {
    status: u16,
    /// Where it came from in the end.
    url: String,
    headers: Vec<(String, String)>,
    /// In base64.
    body: String,
}

struct Got {
    status: u16,
    url: String,
    headers: HeaderMap,
    bytes: Vec<u8>,
}

#[derive(Clone)]
pub struct Picture {
    pub kind: String,
    pub bytes: Arc<Vec<u8>>,
}

pub struct Web {
    client: Client,
    pictures: Mutex<HashMap<String, (Instant, Picture)>>,
}

fn is_public_v4(ip: Ipv4Addr) -> bool {
    let [a, b, ..] = ip.octets();
    !(ip.is_private() || ip.is_loopback() || ip.is_link_local() || ip.is_multicast() || ip.is_broadcast() || ip.is_documentation())
        && a != 0
        && a < 240
        // Shared by carriers, and by Tailscale.
        && !(a == 100 && (64..128).contains(&b))
}

fn is_public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => is_public_v4(ip),
        IpAddr::V6(ip) => match ip.to_ipv4() {
            Some(inside) => is_public_v4(inside),
            None => !(ip.is_multicast() || ip.is_unique_local() || ip.is_unicast_link_local()),
        },
    }
}

/// Finds only what's out on the internet. Done as each name is looked up, so a name can't mean one thing when it's checked and
/// another when it's used.
struct PublicOnly;

impl Resolve for PublicOnly {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let found: Vec<SocketAddr> = tokio::net::lookup_host((name.as_str(), 0)).await?.filter(|a| is_public(a.ip())).collect();
            if found.is_empty() {
                return Err("not on the internet".into());
            }
            Ok(Box::new(found.into_iter()) as Addrs)
        })
    }
}

/// An address with a number for a name is never looked up, so it's checked here.
fn allowed(url: &Url) -> bool {
    matches!(url.scheme(), "https" | "http")
        && match url.host() {
            Some(url::Host::Ipv4(ip)) => is_public(ip.into()),
            Some(url::Host::Ipv6(ip)) => is_public(ip.into()),
            Some(url::Host::Domain(name)) => !name.trim_end_matches('.').ends_with("localhost"),
            None => false,
        }
}

pub fn set_up(app: &AppHandle) -> Result<(), Box<dyn Error>> {
    app.manage(Web::new()?);
    Ok(())
}

fn headers_for(question: &Question, host: &str, at_home: bool, keys: &ServiceKeys) -> HeaderMap {
    let mut headers = HeaderMap::from_iter([(USER_AGENT, HeaderValue::from_static(NAME)), (ACCEPT, HeaderValue::from_static("*/*"))]);
    for (name, value) in &question.headers {
        let (Ok(name), Ok(value)) = (HeaderName::try_from(name.as_str()), HeaderValue::try_from(keys.fill(value, host, Place::Header))) else { continue };
        // Sent on to another site, only what's no secret goes along.
        let plain = name == ACCEPT || name == USER_AGENT || name.as_str() == "accept-language";
        if !NEVER.contains(&name.as_str()) && (at_home || plain) {
            headers.insert(name, value);
        }
    }
    headers
}

impl Web {
    fn new() -> reqwest::Result<Self> {
        let client = Client::builder().redirect(Policy::none()).referer(false).timeout(WAIT).dns_resolver(Arc::new(PublicOnly)).build()?;
        Ok(Web { client, pictures: Mutex::default() })
    }

    async fn ask(&self, question: &Question, keys: &ServiceKeys) -> Result<Got, String> {
        let unreached = |e: reqwest::Error| if e.is_timeout() { "It took too long to answer".to_string() } else { "Couldn’t reach it".to_string() };
        let mut url = Url::parse(&question.url).map_err(|_| "That isn’t an address")?;
        let mut method = match question.method.as_str() {
            "GET" => Method::GET,
            "POST" => Method::POST,
            _ => return Err("LeafDesk can’t ask that way".into()),
        };
        let first = url.host_str().unwrap_or_default().to_string();
        for _ in 0..HOPS {
            if !allowed(&url) {
                return Err("That address isn’t on the internet".into());
            }
            let host = url.host_str().unwrap_or_default().to_string();
            // Never over a connection others can read.
            let trusted = if url.scheme() == "https" { host.as_str() } else { "" };
            let filled = Url::parse(&keys.fill(url.as_str(), trusted, Place::Address)).map_err(|_| "That isn’t an address")?;
            let mut request = self.client.request(method.clone(), filled).headers(headers_for(question, trusted, host == first, keys));
            if let (Some(body), true) = (&question.body, method == Method::POST) {
                request = request.body(keys.fill(body, trusted, Place::Json));
            }
            let mut response = request.send().await.map_err(unreached)?;
            let status = response.status().as_u16();
            let next = response.headers().get(LOCATION).and_then(|to| to.to_str().ok()).filter(|_| matches!(status, 301 | 302 | 303 | 307 | 308));
            if let Some(next) = next {
                url = url.join(&keys.hide(next, &host)).map_err(|_| "It pointed somewhere that isn’t an address")?;
                if status <= 303 {
                    method = Method::GET;
                } else if method == Method::POST && url.host_str() != Some(&host) {
                    return Err("It pointed somewhere else".into());
                }
                continue;
            }
            let headers = response.headers().clone();
            let mut bytes = Vec::new();
            while let Some(piece) = response.chunk().await.map_err(unreached)? {
                if bytes.len() + piece.len() > MOST {
                    return Err("There’s too much of it".into());
                }
                bytes.extend_from_slice(&piece);
            }
            return Ok(Got { status, url: url.into(), headers, bytes });
        }
        Err("It kept pointing somewhere else".into())
    }

    /// A picture from the internet. None when there isn't one there.
    pub async fn picture(&self, url: &str, keys: &ServiceKeys) -> Option<Picture> {
        if let Some(kept) = self.kept(url) {
            return Some(kept);
        }
        let question = Question { url: url.into(), method: "GET".into(), headers: vec![("accept".into(), "image/*".into())], body: None };
        let got = self.ask(&question, keys).await.ok()?;
        let kind = got.headers.get(CONTENT_TYPE)?.to_str().ok()?.to_ascii_lowercase();
        if got.status != 200 || !kind.starts_with("image/") {
            return None;
        }
        let picture = Picture { kind, bytes: Arc::new(got.bytes) };
        self.keep(url, picture.clone());
        Some(picture)
    }

    pub fn kept(&self, name: &str) -> Option<Picture> {
        let pictures = self.pictures.lock().unwrap_or_else(|e| e.into_inner());
        pictures.get(name).filter(|(at, _)| at.elapsed() < KEEP_FOR).map(|(_, picture)| picture.clone())
    }

    pub fn keep(&self, name: &str, picture: Picture) {
        let mut pictures = self.pictures.lock().unwrap_or_else(|e| e.into_inner());
        pictures.insert(name.into(), (Instant::now(), picture));
        let mut total: usize = pictures.values().map(|(_, p)| p.bytes.len()).sum();
        while total > KEEP_BYTES {
            let Some(oldest) = pictures.iter().min_by_key(|(_, (at, _))| *at).map(|(name, _)| name.clone()) else { break };
            total -= pictures.remove(&oldest).map_or(0, |(_, p)| p.bytes.len());
        }
    }
}

#[tauri::command]
pub async fn web(web: State<'_, Web>, keys: State<'_, Arc<ServiceKeys>>, question: Question) -> Result<Answer, String> {
    let got = web.ask(&question, &keys).await?;
    let headers = got.headers.iter().filter(|(name, _)| name.as_str() != "set-cookie").filter_map(|(name, value)| Some((name.to_string(), value.to_str().ok()?.to_string()))).collect();
    Ok(Answer { status: got.status, url: got.url, headers, body: BASE64_STANDARD.encode(&got.bytes) })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stays_out_of_the_home_network() {
        for url in [
            "http://127.0.0.1/",
            "http://192.168.1.1/",
            "http://10.0.0.1/",
            "http://100.72.1.1/",
            "http://169.254.169.254/latest",
            "http://[::1]/",
            "http://[::ffff:192.168.1.1]/",
            "http://[fd00::1]/",
            "http://2130706433/",
            "http://localhost/",
            "http://a.localhost./",
            "file:///etc/passwd",
        ] {
            assert!(!allowed(&Url::parse(url).unwrap()), "{url}");
        }
        assert!(allowed(&Url::parse("https://api.open-meteo.com/v1/forecast").unwrap()));
        assert!(allowed(&Url::parse("https://1.1.1.1/").unwrap()));
    }

    #[test]
    fn names_for_the_home_network_are_not_found() {
        let found = tauri::async_runtime::block_on(PublicOnly.resolve("localhost".parse().unwrap()));
        assert!(found.is_err());
    }

    #[test]
    fn only_harmless_headers_go_on_to_another_site() {
        let keys = ServiceKeys::with("p", "tmdb", "key");
        let question = Question {
            url: String::new(),
            method: "GET".into(),
            headers: vec![("Authorization".into(), "Bearer leafdesk-key-tmdb-p".into()), ("Accept".into(), "text/html".into()), ("Cookie".into(), "a".into())],
            body: None,
        };
        let home = headers_for(&question, "api.themoviedb.org", true, &keys);
        assert_eq!(home["authorization"], "Bearer key");
        assert!(!home.contains_key("cookie"));
        let away = headers_for(&question, "elsewhere.example", false, &keys);
        assert!(!away.contains_key("authorization") && away["accept"] == "text/html");
    }

    /// Asks the real ones, so only by hand: `cargo test -p leafdesk -- --ignored --nocapture`. Once each is plenty.
    #[test]
    #[ignore]
    fn services_answer_leafdesk() {
        let web = Web::new().unwrap();
        for url in [
            "https://www.theverge.com/rss/index.xml",
            "https://feeds.bbci.co.uk/news/rss.xml",
            "https://query1.finance.yahoo.com/v8/finance/chart/AAPL?range=1d&interval=5m",
            "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard",
            "https://api.frankfurter.dev/v1/latest?base=AUD",
            "https://naas.isalman.dev/no",
        ] {
            let question = Question { url: url.into(), method: "GET".into(), headers: vec![], body: None };
            match tauri::async_runtime::block_on(web.ask(&question, &ServiceKeys::default())) {
                Ok(got) => println!("{} {} bytes {url}", got.status, got.bytes.len()),
                Err(e) => println!("{e}: {url}"),
            }
        }
    }
}
