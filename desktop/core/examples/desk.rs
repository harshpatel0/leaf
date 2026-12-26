//! LeafDesk without a window or a keychain, to try a phone against. Prints a pairing link and what the phone says; lines
//! typed in go to every connected phone, except `{"get": …}` and `{"send": "<path>", "to": "<folder>"}`, which move files,
//! `{"picture": "<path>"}`, which goes on their clipboards, and
//! `{"cable": "<address:port>"}` or `{"pairByCable": …}`, which go through an `adb forward` to Leaf's own sockets. `{"phones": 1}` lists them. The key is kept in the folder given, so never use this with a real phone's data.
//! `cargo run --example desk -- <folder> [phone's address:port]`

use leafdesk_core::{Desk, Identity};
use tokio::io::{AsyncBufReadExt, BufReader};

#[tokio::main]
async fn main() -> std::io::Result<()> {
    let folder = std::path::PathBuf::from(std::env::args().nth(1).expect("which folder?"));
    std::fs::create_dir_all(&folder)?;
    let key = folder.join("example-key");
    let identity = match std::fs::read(&key) {
        Ok(bytes) => Identity::from_bytes(&bytes)?,
        Err(_) => {
            let made = Identity::create()?;
            std::fs::write(&key, made.to_bytes())?;
            made
        }
    };
    let (desk, mut events) = Desk::start(identity, &folder, "Example PC".into(), leafdesk_core::radio())?;
    println!("{}", desk.begin_pairing()?.link);
    if let Some(address) = std::env::args().nth(2) {
        desk.try_address(address.parse().expect("an address like 192.168.1.5:41234"));
    }
    let mut lines = BufReader::new(tokio::io::stdin()).lines();
    let mut typing = true;
    loop {
        tokio::select! {
            Some(event) = events.recv() => println!("{}", serde_json::to_string(&event)?),
            line = lines.next_line(), if typing => match line? {
                Some(line) => match serde_json::from_str::<serde_json::Value>(&line) {
                    Ok(message) if message["cable"].is_string() => for id in desk.wanting() {
                        let stream = tokio::net::TcpStream::connect(message["cable"].as_str().unwrap_or_default()).await?;
                        println!("cable: {:?}", desk.by_cable(stream, &id).await);
                    },
                    Ok(message) if message["pairByCable"].is_string() => {
                        let stream = tokio::net::TcpStream::connect(message["pairByCable"].as_str().unwrap_or_default()).await?;
                        println!("pairing by cable: {:?}", desk.pair_by_cable(stream).await);
                    }
                    Ok(message) if !message["phones"].is_null() => println!("{}", serde_json::to_string(&desk.phones())?),
                    Ok(message) => for phone in desk.phones() {
                        if !message["get"].is_null() {
                            desk.get_file(&phone.id, message["get"].clone(), folder.join("files"));
                        } else if let Some(path) = message["send"].as_str() {
                            desk.send_file(&phone.id, path.into(), message["to"].as_str().map(Into::into));
                        } else if let Some(path) = message["picture"].as_str() {
                            let Some((_, mut went)) = desk.send_picture(&phone.id, std::sync::Arc::new(std::fs::read(path)?)) else { continue };
                            tokio::spawn(async move { println!("picture: {:?}", went.wait_for(Option::is_some).await.map(|how| how.clone())) });
                        } else if let Some(id) = message["stop"].as_u64() {
                            desk.stop_file(id as u32);
                        } else {
                            desk.send(&phone.id, message.clone());
                        }
                    },
                    Err(e) => println!("not JSON: {e}"),
                },
                None => typing = false,
            },
        }
    }
}
