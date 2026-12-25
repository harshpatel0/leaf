//! Stands in for adb's server, a phone behind it and scrcpy's server on that, as far as LeafDesk talks to them.

use std::{
    sync::{Arc, Mutex},
    time::Duration,
};

use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    time::sleep,
};

#[derive(Default)]
pub struct Phone {
    pub pin: Option<&'static str>,
    pub awake: bool,
    pub locked: bool,
    /// The place to type is up.
    pub asking: bool,
    /// Opens at the last number, without Enter.
    pub eager: bool,
    /// Its power button doesn't lock it at once.
    pub slow: bool,
    pub typed: String,
    pub tries: u32,
    /// Paired for wireless debugging.
    pub paired: bool,
    /// The name in the code LeafDesk shows, once "scanned".
    pub scanned: Option<String>,
    pub commands: Vec<String>,
    pub pushed: Vec<u8>,
    /// Sockets to the server so far: the picture, the sound, then what you do.
    pub sockets: u32,
    pub heard: Vec<u8>,
    /// What the server says instead of working.
    pub trouble: Option<&'static str>,
    /// scrcpy's pieces, each with its head.
    pub pieces: Vec<Vec<u8>>,
    pub sound: bool,
    /// What the server has still to say in its log.
    pub log: String,
}

pub type Shared = Arc<Mutex<Phone>>;

pub async fn start(phone: Phone, port: u16) -> (Shared, u16) {
    let listener = TcpListener::bind(("127.0.0.1", port)).await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let phone = Arc::new(Mutex::new(phone));
    let shared = phone.clone();
    tokio::spawn(async move {
        while let Ok((stream, _)) = listener.accept().await {
            tokio::spawn(serve(stream, shared.clone()));
        }
    });
    (phone, port)
}

async fn ask(stream: &mut TcpStream) -> Option<String> {
    let mut length = [0; 4];
    stream.read_exact(&mut length).await.ok()?;
    let mut asked = vec![0; usize::from_str_radix(std::str::from_utf8(&length).ok()?, 16).ok()?];
    stream.read_exact(&mut asked).await.ok()?;
    String::from_utf8(asked).ok()
}

async fn say(stream: &mut TcpStream, said: &str) {
    let _ = stream.write_all(format!("OKAY{:04x}{said}", said.len()).as_bytes()).await;
}

async fn serve(mut stream: TcpStream, phone: Shared) -> Option<()> {
    let asked = ask(&mut stream).await?;
    if !asked.starts_with("host:transport:") {
        let answer = host(&asked, &mut phone.lock().unwrap());
        match answer {
            Ok(said) => say(&mut stream, &said).await,
            Err(why) => stream.write_all(format!("FAIL{:04x}{why}", why.len()).as_bytes()).await.ok()?,
        }
        return None;
    }
    stream.write_all(b"OKAY").await.ok()?;
    let service = ask(&mut stream).await?;
    if service.starts_with("localabstract:") {
        return socket(stream, phone).await;
    }
    stream.write_all(b"OKAY").await.ok()?;
    if service == "sync:" {
        return take(stream, phone).await;
    }
    let command = service.strip_prefix("shell:")?.to_string();
    let trouble = {
        let mut phone = phone.lock().unwrap();
        phone.commands.push(command.clone());
        phone.trouble
    };
    if command.contains("app_process") {
        stream.write_all(b"[server] INFO: Device: [Sample] Pixel 8\n").await.ok()?;
        if let Some(trouble) = trouble {
            return stream.write_all(format!("[server] ERROR: {trouble}\n").as_bytes()).await.ok();
        }
        // For as long as it's wanted.
        let mut end = [0];
        loop {
            tokio::select! {
                _ = stream.read(&mut end) => return None,
                () = sleep(Duration::from_millis(20)) => {}
            }
            let log = std::mem::take(&mut phone.lock().unwrap().log);
            stream.write_all(log.as_bytes()).await.ok()?;
        }
    }
    let said = shell(&command, &mut phone.lock().unwrap());
    stream.write_all(said.as_bytes()).await.ok()
}

fn host(asked: &str, phone: &mut Phone) -> Result<String, String> {
    if asked == "host:devices-l" {
        let wireless = "adb-SERIAL1-abc._adb-tls-connect._tcp device product:shiba model:Pixel_8 device:shiba transport_id:2\n";
        return Ok(if phone.paired { wireless.into() } else { String::new() });
    }
    if asked == "host:mdns:services" {
        let waiting = phone.scanned.as_deref().unwrap_or("adb-SERIAL1-xyz");
        return Ok(format!("adb-SERIAL1-abc\t_adb-tls-connect._tcp\t192.168.1.20:41000\n{waiting}\t_adb-tls-pairing._tcp\t192.168.1.20:42000\n"));
    }
    if let Some(how) = asked.strip_prefix("host:pair:") {
        let (code, address) = how.split_once(':').unwrap();
        assert_eq!(address, "192.168.1.20:42000");
        phone.paired = code == "123456" || code.len() == 10;
        return Ok(if phone.paired { "Successfully paired to 192.168.1.20:42000 [guid=adb-SERIAL1-abc]".into() } else { "Failed: Wrong password".into() });
    }
    Err(format!("unknown host service '{asked}'"))
}

fn shell(command: &str, phone: &mut Phone) -> String {
    if command.starts_with("getprop ro.serialno") {
        return "SERIAL1\nSam’s Pixel\n".into();
    }
    if command.starts_with("dumpsys power") {
        let (wake, on) = (if phone.awake { "Awake" } else { "Dozing" }, u8::from(phone.locked && phone.pin.is_some()));
        return format!("  mWakefulness={wake}\n      showing={}\n    User \"Sam\" (id=0, flags=0x4c13) (current): trustState=UNTRUSTED, trustManaged=0, deviceLocked={on}, strongAuthRequired=0x0\n", phone.locked);
    }
    if command == "wm size" {
        return "Physical size: 1080x2400\n".into();
    }
    if command == "input keyevent 224" {
        phone.awake = true;
    }
    if command == "input keyevent 26" {
        phone.awake = !phone.awake;
        phone.locked |= !phone.awake && !phone.slow;
    }
    if command.starts_with("input swipe") {
        if phone.pin.is_some() { phone.asking = true } else { phone.locked = false }
    }
    String::new()
}

async fn take(mut stream: TcpStream, phone: Shared) -> Option<()> {
    loop {
        let (mut name, mut length) = ([0; 4], [0; 4]);
        stream.read_exact(&mut name).await.ok()?;
        stream.read_exact(&mut length).await.ok()?;
        if &name == b"DONE" {
            return stream.write_all(b"OKAY\0\0\0\0").await.ok();
        }
        let mut part = vec![0; u32::from_le_bytes(length) as usize];
        stream.read_exact(&mut part).await.ok()?;
        if &name == b"DATA" {
            phone.lock().unwrap().pushed.extend(part);
        }
    }
}

async fn socket(mut stream: TcpStream, phone: Shared) -> Option<()> {
    let (number, sound, pieces) = {
        let mut phone = phone.lock().unwrap();
        phone.sockets += 1;
        (phone.sockets, phone.sound, phone.pieces.clone())
    };
    // Not there yet, the first time.
    if number == 1 {
        return stream.write_all(b"FAIL0006closed").await.ok();
    }
    stream.write_all(b"OKAY").await.ok()?;
    let control = if sound { 4 } else { 3 };
    if number == 2 {
        let mut name = [0; 64];
        name[..7].copy_from_slice(b"Pixel 8");
        stream.write_all(&[&[0][..], &name, b"h264"].concat()).await.ok()?;
        for piece in pieces {
            stream.write_all(&piece).await.ok()?;
            sleep(Duration::from_millis(15)).await;
        }
        let _ = stream.read(&mut [0]).await;
    } else if number < control {
        stream.write_all(&[&b"\0raw"[..], &7u64.to_be_bytes(), &4u32.to_be_bytes(), &[1, 2, 3, 4]].concat()).await.ok()?;
        let _ = stream.read(&mut [0]).await;
    } else {
        listen(stream, phone).await;
    }
    None
}

/// Only text and Enter mean anything to its lock screen.
async fn listen(mut stream: TcpStream, phone: Shared) {
    let mut part = [0; 4096];
    while let Ok(length @ 1..) = stream.read(&mut part).await {
        let mut phone = phone.lock().unwrap();
        let mut said = &part[..length];
        phone.heard.extend(said);
        while let Some(kind) = said.first() {
            let size = match kind {
                0 => {
                    if said[1..6] == [0, 0, 0, 0, 66] && phone.asking {
                        enter(&mut phone);
                    }
                    14
                }
                1 => {
                    let size = 5 + u32::from_be_bytes(said[1..5].try_into().unwrap()) as usize;
                    if phone.asking {
                        phone.typed = String::from_utf8(said[5..size].to_vec()).unwrap();
                        if phone.eager && phone.pin == Some(phone.typed.as_str()) {
                            enter(&mut phone);
                        }
                    }
                    size
                }
                2 => 32,
                3 => 21,
                4 | 10 => 2,
                16 => {
                    let size = 2 + usize::from(said[1]);
                    phone.log.push_str(&open_app(std::str::from_utf8(&said[2..size]).unwrap()));
                    size
                }
                21 => 5,
                _ => 1,
            };
            said = &said[size..];
        }
    }
}

/// As scrcpy's server says it.
fn open_app(name: &str) -> String {
    const CLOCKS: &str = "\n * Clock                          com.android.clock\n - Clockwork puzzles with a very long name\n                                  com.example.puzzles";
    match name {
        "?Clo" | "?clock" => format!("[server] WARN: No unique app found for name \"{}\":{CLOCKS}\n", &name[1..]),
        "?Camera" | "com.android.clock" => format!("[server] INFO: Starting app \"{name}\" [some.app] on display 7...\n"),
        _ => format!("[server] WARN: No app found for name \"{}\"\n", name.trim_start_matches('?')),
    }
}

fn enter(phone: &mut Phone) {
    phone.tries += 1;
    if phone.pin == Some(std::mem::take(&mut phone.typed).as_str()) {
        (phone.locked, phone.asking) = (false, false);
    }
}
