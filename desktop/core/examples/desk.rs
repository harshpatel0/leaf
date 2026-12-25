//! LeafDesk without a window or a keychain, to try a phone against. Prints a pairing link and what the phone says; lines
//! typed in go to every connected phone. The key is kept in the folder given, so never use this with a real phone's data.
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
    let (desk, mut events) = Desk::start(identity, &folder, "Example PC".into())?;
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
                    Ok(message) => for phone in desk.phones() { desk.send(&phone.id, message.clone()); },
                    Err(e) => println!("not JSON: {e}"),
                },
                None => typing = false,
            },
        }
    }
}
