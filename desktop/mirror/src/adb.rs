//! Talks to adb's own server on this computer, by its protocol (adb's docs/dev/SERVICES.md). If one's already running, for Android Studio
//! say, it's shared: two would fight over the phone. Otherwise the adb that comes with LeafDesk is started. Connections to the
//! phone go through it, so nothing else on this computer is opened to listen.

use std::{
    collections::HashMap,
    path::PathBuf,
    process::Stdio,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::Duration,
};

use serde::Serialize;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpStream,
    process::Command,
    time::timeout,
};

use crate::Outcome;

const PORT: u16 = 5037;
const QUICK: Duration = Duration::from_secs(8);
/// The phone does this one while you wait.
const PAIRING: Duration = Duration::from_secs(40);

const LOST: &str = "The connection to your phone was lost";

#[derive(Clone)]
pub struct Adb {
    program: PathBuf,
    port: u16,
    /// By us, so it's ours to stop.
    started: Arc<AtomicBool>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum State {
    Ready,
    /// The phone is asking you whether to allow this computer.
    Asking,
    Away,
}

/// A phone adb knows of (`ScreenPhone` in ui/link/host.ts).
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Found {
    /// What adb calls it. Another each time over WiFi.
    pub serial: String,
    /// What it's always called.
    pub hardware: String,
    pub name: String,
    pub wireless: bool,
    pub state: State,
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Service {
    pub name: String,
    pub kind: String,
    pub address: String,
}

fn told(e: std::io::Error) -> String {
    format!("{LOST} ({e})")
}

async fn say(stream: &mut TcpStream, service: &str) -> Outcome<()> {
    stream.write_all(format!("{:04x}{service}", service.len()).as_bytes()).await.map_err(told)?;
    let mut status = [0; 4];
    stream.read_exact(&mut status).await.map_err(told)?;
    if &status == b"OKAY" { Ok(()) } else { Err(hear(stream).await.unwrap_or_else(|_| LOST.into())) }
}

async fn hear(stream: &mut TcpStream) -> Outcome<String> {
    let mut length = [0; 4];
    stream.read_exact(&mut length).await.map_err(told)?;
    let length = std::str::from_utf8(&length).ok().and_then(|hex| usize::from_str_radix(hex, 16).ok()).ok_or(LOST)?;
    let mut said = vec![0; length];
    stream.read_exact(&mut said).await.map_err(told)?;
    Ok(String::from_utf8_lossy(&said).into_owned())
}

fn is_wireless(serial: &str) -> bool {
    serial.contains(':') || serial.contains("._adb-tls-connect")
}

/// `host:devices-l`: a line each, its serial, how it is, then `key:value`s.
fn read_devices(said: &str) -> Vec<(String, State, Option<String>)> {
    let line = |line: &str| {
        let (serial, rest) = line.split_once(char::is_whitespace)?;
        let rest = rest.trim_start();
        let state = match rest.split_whitespace().next()? {
            "device" => State::Ready,
            "unauthorized" | "authorizing" => State::Asking,
            // Not Android as you'd use it.
            "recovery" | "sideload" | "bootloader" | "rescue" => return None,
            _ => State::Away,
        };
        let model = rest.split_whitespace().find_map(|word| word.strip_prefix("model:")).map(|m| m.replace('_', " "));
        Some((serial.to_string(), state, model))
    };
    said.lines().filter_map(line).collect()
}

/// `host:mdns:services`: a line each, with tabs between.
fn read_services(said: &str) -> Vec<Service> {
    let line = |line: &str| {
        let mut parts = line.split('\t').map(str::trim);
        let (name, kind, address) = (parts.next()?, parts.next()?, parts.next()?);
        address.contains(':').then(|| Service { name: name.into(), kind: kind.trim_end_matches('.').into(), address: address.into() })
    };
    said.lines().filter_map(line).collect()
}

impl Adb {
    pub fn new(program: PathBuf) -> Self {
        // As adb itself does.
        let port = std::env::var("ANDROID_ADB_SERVER_PORT").ok().and_then(|port| port.parse().ok()).unwrap_or(PORT);
        Self::at(program, port)
    }

    pub fn at(program: PathBuf, port: u16) -> Self {
        Self { program, port, started: Arc::default() }
    }

    async fn call(&self) -> Outcome<TcpStream> {
        let reach = || TcpStream::connect(("127.0.0.1", self.port));
        if let Ok(stream) = reach().await {
            let _ = stream.set_nodelay(true);
            return Ok(stream);
        }
        let mut start = Command::new(&self.program);
        start.args(["-P", &self.port.to_string(), "start-server"]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
        // No black window.
        #[cfg(windows)]
        start.creation_flags(0x0800_0000);
        let done = timeout(Duration::from_secs(20), start.status()).await;
        if !matches!(done, Ok(Ok(status)) if status.success()) {
            return Err("LeafDesk couldn’t start adb, which it reaches your phone’s screen with".into());
        }
        self.started.store(true, Ordering::Relaxed);
        let stream = reach().await.map_err(told)?;
        let _ = stream.set_nodelay(true);
        Ok(stream)
    }

    /// Asks adb's server itself something.
    async fn ask(&self, service: &str, within: Duration) -> Outcome<String> {
        timeout(within, async {
            let mut stream = self.call().await?;
            say(&mut stream, service).await?;
            hear(&mut stream).await
        })
        .await
        .map_err(|_| "adb didn’t answer".to_string())?
    }

    /// Opens something on a phone: what comes after is between it and the caller.
    pub async fn open(&self, serial: &str, service: &str) -> Outcome<TcpStream> {
        timeout(QUICK, async {
            let mut stream = self.call().await?;
            say(&mut stream, &format!("host:transport:{serial}")).await?;
            say(&mut stream, service).await?;
            Ok(stream)
        })
        .await
        .map_err(|_| "Your phone didn’t answer".to_string())?
    }

    /// Runs a command on a phone and gives what it says. Never put a secret in one: others on the phone could see it.
    pub(crate) async fn run(&self, serial: &str, command: &str) -> Outcome<String> {
        let mut stream = self.open(serial, &format!("shell:{command}")).await?;
        let mut said = Vec::new();
        timeout(QUICK, stream.read_to_end(&mut said)).await.map_err(|_| "Your phone didn’t answer")?.map_err(told)?;
        Ok(String::from_utf8_lossy(&said).into_owned())
    }

    /// Puts a file on a phone (adb's docs/dev/SYNC.md).
    pub(crate) async fn push(&self, serial: &str, bytes: &[u8], path: &str) -> Outcome<()> {
        let mut stream = self.open(serial, "sync:").await?;
        let piece = |name: &[u8; 4], length: usize| [&name[..], &(length as u32).to_le_bytes()].concat();
        let send = async {
            let to = format!("{path},{}", 0o100644);
            stream.write_all(&[piece(b"SEND", to.len()), to.into_bytes()].concat()).await?;
            for part in bytes.chunks(64 * 1024) {
                stream.write_all(&piece(b"DATA", part.len())).await?;
                stream.write_all(part).await?;
            }
            // In place of a length, when it was changed.
            stream.write_all(&piece(b"DONE", 0)).await?;
            let mut answer = [0; 8];
            stream.read_exact(&mut answer).await?;
            std::io::Result::Ok(answer.starts_with(b"OKAY"))
        };
        match timeout(Duration::from_secs(30), send).await {
            Ok(Ok(true)) => Ok(()),
            Ok(Err(e)) => Err(told(e)),
            _ => Err("Your phone wouldn’t take scrcpy’s server".into()),
        }
    }

    /// Every phone adb has, each once: by cable rather than WiFi, if it's both.
    pub async fn phones(&self) -> Outcome<Vec<Found>> {
        let mut found: HashMap<String, Found> = HashMap::new();
        for (serial, state, model) in read_devices(&self.ask("host:devices-l", QUICK).await?) {
            let mut phone = Found { hardware: serial.clone(), name: model.unwrap_or_else(|| "Your phone".into()), wireless: is_wireless(&serial), state, serial };
            if state == State::Ready {
                // Just gone? It's left out, and looked for again next time.
                let Ok(said) = self.run(&phone.serial, "getprop ro.serialno; settings get global device_name").await else { continue };
                let mut lines = said.lines().map(str::trim);
                if let Some(hardware) = lines.next().filter(|line| !line.is_empty()) {
                    phone.hardware = hardware.into();
                }
                if let Some(name) = lines.next().filter(|line| !line.is_empty() && *line != "null") {
                    phone.name = name.into();
                }
            }
            let better = found.get(&phone.hardware).is_none_or(|had| (had.state != State::Ready, had.wireless) > (state != State::Ready, phone.wireless));
            if better {
                found.insert(phone.hardware.clone(), phone);
            }
        }
        let mut phones: Vec<Found> = found.into_values().collect();
        phones.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.hardware.cmp(&b.hardware)));
        Ok(phones)
    }

    /// What adb calls each phone that's on a cable, and whether it can be used.
    pub async fn on_cable(&self) -> Outcome<Vec<(String, State)>> {
        let said = self.ask("host:devices-l", QUICK).await?;
        Ok(read_devices(&said).into_iter().filter(|(serial, ..)| !is_wireless(serial)).map(|(serial, state, _)| (serial, state)).collect())
    }

    /// Phones with wireless debugging on, and those waiting to be paired.
    pub(crate) async fn services(&self) -> Outcome<Vec<Service>> {
        Ok(read_services(&self.ask("host:mdns:services", QUICK).await?))
    }

    pub(crate) async fn pair(&self, address: &str, code: &str) -> Outcome<()> {
        let said = self.ask(&format!("host:pair:{code}:{address}"), PAIRING).await?;
        if said.starts_with("Successfully") { Ok(()) } else { Err("That didn’t pair. Check the code, which changes each time, and that the phone still shows it".into()) }
    }

    /// To a phone whose wireless debugging answers at this address. adb says how it went in words either way.
    pub async fn connect(&self, address: &str) -> Outcome<()> {
        let said = self.ask(&format!("host:connect:{address}"), QUICK).await?;
        if said.contains("connected to") { Ok(()) } else { Err(said) }
    }

    /// As LeafDesk closes. An adb that was there before is left alone.
    pub async fn stop(&self) {
        if self.started.swap(false, Ordering::Relaxed) {
            if let Ok(mut stream) = TcpStream::connect(("127.0.0.1", self.port)).await {
                let _ = timeout(Duration::from_secs(2), say(&mut stream, "host:kill")).await;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_what_adb_lists() {
        let said = "37281FDJH000AB         device usb:1-2 product:shiba model:Pixel_8 device:shiba transport_id:1\n\
                    adb-37281-x1Yz2A._adb-tls-connect._tcp device product:shiba model:Pixel_8 transport_id:2\n\
                    192.168.1.20:5555\tunauthorized transport_id:3\nABC no permissions (user in plugdev group); see [http://x]\nXYZ recovery\n";
        let found = read_devices(said);
        assert_eq!(found[0], ("37281FDJH000AB".into(), State::Ready, Some("Pixel 8".into())));
        assert_eq!(found.iter().map(|(_, state, _)| *state).collect::<Vec<_>>(), [State::Ready, State::Ready, State::Asking, State::Away]);
        assert_eq!(found.iter().map(|(serial, ..)| is_wireless(serial)).collect::<Vec<_>>(), [false, true, true, false]);
        assert!(read_devices("").is_empty());
    }

    #[test]
    fn reads_what_is_on_the_network() {
        let found = read_services("adb-37281-x1Yz2A\t_adb-tls-connect._tcp\t192.168.1.20:41234\nleafdesk-ab12\t_adb-tls-pairing._tcp.\t192.168.1.20:39999\nnonsense\n");
        assert_eq!(found.len(), 2);
        assert_eq!(found[1], Service { name: "leafdesk-ab12".into(), kind: "_adb-tls-pairing._tcp".into(), address: "192.168.1.20:39999".into() });
    }
}
