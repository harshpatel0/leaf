//! Asking a server for its cards, and fetching a pack's sites for it. The window itself can't reach the network. What may
//! be asked for is decided in the window, by Leaf's own rules (address.ts, packFormat.ts).

use std::{collections::HashMap, time::Duration};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use reqwest::{header, redirect::Policy, Method};
use serde::Serialize;

const WAIT: Duration = Duration::from_secs(10);

/// `Answered` in ui/host.ts.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Answered {
    pub status: u16,
    pub location: Option<String>,
    pub retry_after: Option<String>,
    pub content_type: Option<String>,
    /// In base64. None: it's bigger than was asked for.
    pub body: Option<String>,
}

/// A redirect is never followed, so nothing reaches a server you didn't name.
pub fn client() -> Result<reqwest::Client, reqwest::Error> {
    reqwest::Client::builder().redirect(Policy::none()).timeout(WAIT).user_agent("Leaf-Runtime").build()
}

pub async fn ask(client: &reqwest::Client, url: &str, method: &str, headers: &HashMap<String, String>, body: Option<String>, most: usize) -> Result<Answered, String> {
    let method = Method::from_bytes(method.as_bytes()).map_err(|_| "That isn’t a way to ask.")?;
    let mut request = client.request(method, url);
    for (name, value) in headers {
        request = request.header(name, value);
    }
    if let Some(body) = body {
        request = request.body(body);
    }
    let failed = |e: reqwest::Error| if e.is_timeout() { "The server took too long to answer." } else { "Couldn’t reach the server." }.to_string();
    let mut response = request.send().await.map_err(failed)?;
    let header = |name| response.headers().get(name).and_then(|value| value.to_str().ok()).map(str::to_string);
    let (location, retry_after, content_type) = (header(header::LOCATION), header(header::RETRY_AFTER), header(header::CONTENT_TYPE));
    let status = response.status().as_u16();
    let mut read = Vec::new();
    let mut fits = response.content_length().is_none_or(|length| length <= most as u64);
    while fits {
        let Some(piece) = response.chunk().await.map_err(failed)? else { break };
        read.extend_from_slice(&piece);
        fits = read.len() <= most;
    }
    Ok(Answered { status, location, retry_after, content_type, body: fits.then(|| STANDARD.encode(&read)) })
}
