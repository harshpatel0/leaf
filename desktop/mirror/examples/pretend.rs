//! A pretend phone behind a pretend adb, to try LeafDesk's screen window without one: `cargo run -p leafdesk-mirror --example pretend 15037`,
//! then LeafDesk with ANDROID_ADB_SERVER_PORT=15037. Its PIN is 2580. The picture's only a size and a setup, unless a file of H.264 is given too.

#[path = "../tests/pretend/mod.rs"]
mod pretend;

fn piece(flags: u64, data: &[u8]) -> Vec<u8> {
    [&flags.to_be_bytes()[..], &(data.len() as u32).to_be_bytes(), data].concat()
}

#[tokio::main]
async fn main() {
    let mut given = std::env::args().skip(1);
    let port = given.next().and_then(|port| port.parse().ok()).expect("a port");
    let size = [&0x8000_0000u32.to_be_bytes()[..], &720u32.to_be_bytes(), &1600u32.to_be_bytes()].concat();
    let setup = piece(1 << 62, &[0, 0, 0, 1, 0x67, 0x42, 0xc0, 0x29, 1, 2, 3, 4]);
    let mut pieces = vec![size, setup];
    if let Some(file) = given.next() {
        pieces.push(piece(1 << 61, &std::fs::read(file).expect("a file of H.264")));
    }
    let (phone, _) = pretend::start(pretend::Phone { paired: true, awake: true, locked: true, pin: Some("2580"), pieces, ..Default::default() }, port).await;
    let mut told = 0;
    loop {
        tokio::time::sleep(std::time::Duration::from_millis(300)).await;
        let phone = phone.lock().unwrap();
        if phone.commands.len() + phone.heard.len() != told {
            told = phone.commands.len() + phone.heard.len();
            println!("sockets {}, commands {:?}, heard {:?}", phone.sockets, phone.commands.last(), phone.heard);
        }
    }
}
