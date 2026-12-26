//! Says what's playing on this computer. With a key and `toggle`, `next` or `previous`, does that first.

use leafdesk_media::{Command, Players};

fn main() -> Result<(), String> {
    let mut players = Players::new("leafdesk")?;
    let given: Vec<String> = std::env::args().skip(1).collect();
    if let [key, what] = given.as_slice() {
        let command = match what.as_str() {
            "toggle" => Command::Toggle,
            "next" => Command::Next,
            "previous" => Command::Previous,
            to => Command::Seek(to.parse().map_err(|_| "What?")?),
        };
        players.act(key, command)?;
    }
    for mut one in players.list()? {
        let cover = one.art.take().map(|art| art.len());
        println!("{one:?}, cover of {cover:?} bytes");
    }
    Ok(())
}
