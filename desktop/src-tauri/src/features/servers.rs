//! Asking the servers of cards from outside Leaf. The window can't: its content policy keeps it to itself, those servers don't
//! allow web pages, and a page can't see where a redirect was going. What to ask, and whether it may, is decided in
//! shims/carry.ts, by the rules Leaf has.

use std::{error::Error, time::Duration};

use base64::{prelude::BASE64_STANDARD, Engine};
use reqwest::{
    header::{HeaderName, ACCEPT, CONTENT_TYPE, LOCATION, RETRY_AFTER},
    redirect::Policy,
    Client,
};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;

/// As long as Leaf waits (src/external/carry.ts).
const WAIT: Duration = Duration::from_secs(10);

/// `ServerAnswer` in ui/link/host.ts.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Answer {
    status: u16,
    location: Option<String>,
    retry_after: Option<String>,
    r#type: Option<String>,
    /// None: there was too much of it.
    body: Option<String>,
}

pub fn set_up(app: &AppHandle) -> Result<(), Box<dyn Error>> {
    app.manage(client(WAIT)?);
    Ok(())
}

/// Keeps nothing between requests, and says nothing about this computer.
fn client(wait: Duration) -> reqwest::Result<Client> {
    Client::builder().redirect(Policy::none()).referer(false).timeout(wait).build()
}

async fn ask(client: &Client, url: &str, accept: &str, body: Option<String>, most: usize) -> reqwest::Result<Answer> {
    let picture = body.is_none();
    let request = match body {
        Some(json) => client.post(url).header(CONTENT_TYPE, "application/json").body(json),
        None => client.get(url),
    };
    let mut response = request.header(ACCEPT, accept).send().await?;
    let header = |name: HeaderName| response.headers().get(name).and_then(|value| value.to_str().ok()).map(str::to_owned);
    let mut answer = Answer {
        status: response.status().as_u16(),
        location: header(LOCATION),
        retry_after: header(RETRY_AFTER),
        r#type: header(CONTENT_TYPE),
        body: None,
    };
    let mut bytes = Vec::new();
    // Hung up on as soon as it's too much.
    while let Some(piece) = response.chunk().await? {
        if bytes.len() + piece.len() > most {
            return Ok(answer);
        }
        bytes.extend_from_slice(&piece);
    }
    answer.body = Some(if picture { BASE64_STANDARD.encode(&bytes) } else { String::from_utf8_lossy(&bytes).into_owned() });
    Ok(answer)
}

/// Fails only when the server couldn't be reached, or stopped answering.
#[tauri::command]
pub async fn ask_server(client: State<'_, Client>, url: String, accept: String, body: Option<String>, most: usize) -> Result<Answer, String> {
    ask(&client, &url, &accept, body, most).await.map_err(|e| if e.is_timeout() { "The server took too long to answer." } else { "Couldn’t reach the server." }.into())
}

/// Opens a web page in the browser. Nothing but web pages: other links can start programs.
#[tauri::command]
pub fn open_link(app: AppHandle, url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("That isn’t a web page".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use std::{
        io::{Read, Write},
        net::TcpListener,
        thread,
    };

    use super::*;

    /// A server that hears one request, answers with `answer`, and gives back what it heard.
    fn server(answer: &'static str) -> (String, thread::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/cards/water", listener.local_addr().unwrap());
        let heard = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut buffer = [0; 4096];
            let n = stream.read(&mut buffer).unwrap();
            stream.write_all(answer.as_bytes()).unwrap();
            String::from_utf8_lossy(&buffer[..n]).to_lowercase()
        });
        (url, heard)
    }

    fn get(url: &str, body: Option<&str>, most: usize) -> reqwest::Result<Answer> {
        let client = client(Duration::from_millis(500)).unwrap();
        tauri::async_runtime::block_on(ask(&client, url, "application/xml", body.map(str::to_owned), most))
    }

    #[test]
    fn asks_and_says_nothing_else() {
        let (url, heard) = server("HTTP/1.1 200 OK\r\nContent-Length: 7\r\nConnection: close\r\n\r\n<card/>");
        assert_eq!(get(&url, Some("{}"), 100).unwrap().body.unwrap(), "<card/>");
        let heard = heard.join().unwrap();
        assert!(heard.starts_with("post /cards/water http/1.1") && heard.contains("content-type: application/json"));
        for name in ["user-agent", "cookie", "referer", "origin"] {
            assert!(!heard.contains(&format!("\r\n{name}:")), "{heard}");
        }
    }

    #[test]
    fn stops_at_the_limit() {
        let (url, _) = server("HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n<card>far too long</card>");
        assert!(get(&url, Some("{}"), 10).unwrap().body.is_none());
    }

    #[test]
    fn follows_nothing() {
        let (url, _) = server("HTTP/1.1 302 Found\r\nLocation: http://127.0.0.1:1/other\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        let answer = get(&url, None, 10).unwrap();
        assert_eq!((answer.status, answer.location.as_deref()), (302, Some("http://127.0.0.1:1/other")));
    }

    #[test]
    fn gives_up() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/", listener.local_addr().unwrap());
        assert!(get(&url, None, 10).err().unwrap().is_timeout());
    }
}
