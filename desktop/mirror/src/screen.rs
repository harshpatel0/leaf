//! Runs scrcpy's server on the phone, and takes its picture and sound from it (scrcpy's doc/develop.md). How they talk changes from version
//! to version, so the server and this file go together: tools.json has which.

use std::{sync::Arc, time::Duration};

use serde::Deserialize;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{
        tcp::{OwnedReadHalf, OwnedWriteHalf},
        TcpStream,
    },
    sync::{watch, Mutex},
    time::{sleep, timeout},
};

use crate::{Adb, Input, Outcome};

const VERSION: &str = "5.2";
const H264: [u8; 4] = *b"h264";
const RAW: [u8; 4] = *b"\0raw";
/// Before each piece.
const HEAD: usize = 12;
const LARGEST: usize = 32 * 1024 * 1024;

pub struct Options {
    /// Longest side of the picture, in pixels. 0 for any, as a desktop needs: its sides would be cut one by one.
    pub size: u16,
    /// Bits a second.
    pub rate: u32,
    /// The phone's sound plays here instead of there. Android 11 or later.
    pub sound: bool,
    /// Not the phone's own screen, but another beside it, where the phone has room for a desktop.
    pub desktop: Option<Desktop>,
}

/// How big it is to start with, in pixels, and how many of them there are to an inch, as Android counts (160: one for each of its own).
#[derive(Clone, Copy, Debug, Deserialize)]
pub struct Desktop {
    pub width: u16,
    pub height: u16,
    pub dpi: u16,
    /// Just for one app, which fills it: nothing of a desktop's own around it, or behind it.
    #[serde(skip)]
    pub bare: bool,
}

impl Desktop {
    /// It follows the window's size, its keyboard stays on it (or away, for one app: you have a real one, and it'd take half the window), and Android 17 needs to be told it's a desktop. The phone doesn't fall asleep meanwhile.
    fn options(self) -> String {
        let Self { width, height, dpi, bare } = self;
        let kind = if bare { "vd_system_decorations=false display_ime_policy=hide" } else { "vd_desktop_mode=true display_ime_policy=local" };
        format!(" new_display={width}x{height}/{dpi} flex_display=true {kind} vd_name=LeafDesk keep_active=true")
    }
}

/// What the window gets: which it is, then scrcpy's own 12-byte head and what's after it (ui/screen/pieces.ts reads them).
const PICTURE: u8 = 0;
const SOUND: u8 = 1;

/// Sends what you do.
#[derive(Clone)]
pub struct Control {
    to: Arc<Mutex<OwnedWriteHalf>>,
    said: Arc<std::sync::Mutex<String>>,
}

impl Control {
    pub async fn send(&self, inputs: &[Input]) -> Outcome<()> {
        let mut bytes = Vec::new();
        inputs.iter().for_each(|input| input.write(&mut bytes));
        let sent = self.to.lock().await.write_all(&bytes).await;
        // A PIN may have been in it.
        bytes.fill(0);
        std::hint::black_box(&bytes);
        sent.map_err(|_| "Your phone’s screen isn’t connected".into())
    }

    /// Opens the app with that name, or the only one that starts with it, on the screen that's shown.
    pub async fn open_app(&self, name: &str) -> Outcome<()> {
        let name = name.trim();
        if name.is_empty() {
            return Err("Type an app’s name".into());
        }
        let before = self.said().len();
        self.send(&[Input::App { name: format!("?{name}") }]).await?;
        // It goes through every app on the phone first. The server only says how it went in its log.
        for _ in 0..80 {
            sleep(Duration::from_millis(100)).await;
            let said = self.said()[before..].to_string();
            if said.contains("Starting app \"") {
                return Ok(());
            }
            if said.contains("No app found for name") {
                return Err(format!("Your phone has no app called “{name}”"));
            }
            if said.contains("No unique app found for name") {
                // The rest of the list may still be on its way.
                sleep(Duration::from_millis(200)).await;
                let apps = listed(&self.said()[before..]);
                let exact = |(called, _): &&(String, String)| called.to_lowercase() == name.to_lowercase();
                if let Some((_, package)) = apps.iter().find(exact) {
                    return self.send(&[Input::App { name: package.clone() }]).await;
                }
                let names: Vec<&str> = apps.iter().map(|(called, _)| called.as_str()).take(6).collect();
                return Err(format!("Which one? {}", names.join(", ")));
            }
        }
        Err("Your phone didn’t say whether it opened".into())
    }

    /// The display it made for a desktop or an app: Android's number for it.
    pub fn display(&self) -> Option<u32> {
        display_in(&self.said())
    }

    fn said(&self) -> String {
        self.said.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }
}

/// From the server's log: `New display: 840x1600/320 (id=12)`.
fn display_in(said: &str) -> Option<u32> {
    let (_, after) = said.split_once("New display: ")?;
    let (_, id) = after.lines().next()?.split_once("(id=")?;
    id.split_once(')')?.0.parse().ok()
}

/// Whether an app has anything open on that display.
pub async fn is_open_on(adb: &Adb, serial: &str, display: u32, package: &str) -> Outcome<bool> {
    Ok(has_task(&adb.run(serial, "cmd activity stack list").await?, display, package))
}

/// `RootTask id=12 bounds=… displayId=3 userId=0`, then a line for each task in it: `taskId=12: com.example/com.example.Main bounds=…`.
fn has_task(listed: &str, display: u32, package: &str) -> bool {
    let mut here = false;
    listed.lines().any(|line| {
        let line = line.trim();
        if let Some(on) = line.split_whitespace().find_map(|word| word.strip_prefix("displayId=")) {
            here = on.parse() == Ok(display);
        }
        let Some((_, task)) = line.strip_prefix("taskId=").and_then(|line| line.split_once(": ")) else { return false };
        here && task.split_once('/').is_some_and(|(of, _)| of == package)
    })
}

/// Names and packages, from the server's list: ` - Clock      com.android.clock`, with `*` for the phone's own. A long name has its package on the next line.
fn listed(said: &str) -> Vec<(String, String)> {
    let mut apps = Vec::new();
    let mut long: Option<&str> = None;
    for line in said.lines() {
        let line = line.trim();
        if let Some(name) = long.take() {
            apps.push((name.to_string(), line.to_string()));
        } else if let Some(app) = line.strip_prefix("* ").or_else(|| line.strip_prefix("- ")) {
            match app.rsplit_once(char::is_whitespace) {
                Some((name, package)) if package.contains('.') => apps.push((name.trim().to_string(), package.to_string())),
                _ => long = Some(app),
            }
        }
    }
    apps
}

/// The phone's screen, for as long as this is kept.
pub struct Screen {
    /// What the phone calls itself.
    pub name: String,
    pub control: Control,
    picture: TcpStream,
    sound: Option<TcpStream>,
    /// Nothing worth hearing, but the server waits on it if it isn't read.
    answers: OwnedReadHalf,
    said: Said,
}

/// What the server says about itself, for when it doesn't work.
struct Said {
    text: Arc<std::sync::Mutex<String>>,
    ended: watch::Receiver<bool>,
}

impl Said {
    fn follow(mut from: TcpStream) -> Self {
        let text = Arc::new(std::sync::Mutex::new(String::new()));
        let (end, ended) = watch::channel(false);
        let kept = text.clone();
        tokio::spawn(async move {
            let mut part = [0; 2048];
            loop {
                tokio::select! {
                    read = from.read(&mut part) => match read {
                        Ok(length @ 1..) => {
                            let mut kept = kept.lock().unwrap_or_else(|e| e.into_inner());
                            if kept.len() < 20_000 {
                                kept.push_str(&String::from_utf8_lossy(&part[..length]));
                            }
                        }
                        _ => break,
                    },
                    // The screen was let go of.
                    () = end.closed() => return,
                }
            }
            let _ = end.send(true);
        });
        Self { text, ended }
    }

    /// Its own words for what went wrong, if it had any.
    fn why(&self) -> String {
        let text = self.text.lock().unwrap_or_else(|e| e.into_inner());
        let error = text.lines().find_map(|line| line.split_once("ERROR: ").map(|(_, why)| why.trim()));
        match error {
            Some(why) => format!("Your phone couldn’t share its screen: {why}"),
            None => "Your phone couldn’t share its screen".into(),
        }
    }
}

async fn exactly<const N: usize>(stream: &mut (impl AsyncReadExt + Unpin)) -> std::io::Result<[u8; N]> {
    let mut bytes = [0; N];
    stream.read_exact(&mut bytes).await?;
    Ok(bytes)
}

impl Screen {
    /// `server`: scrcpy's, as it comes.
    pub async fn open(adb: &Adb, serial: &str, server: &[u8], options: &Options) -> Outcome<Self> {
        let mut id = [0; 4];
        getrandom::fill(&mut id).map_err(|e| e.to_string())?;
        let id = format!("{:08x}", u32::from_be_bytes(id) >> 1);
        let place = format!("/data/local/tmp/leafdesk-{id}.jar");
        adb.push(serial, server, &place).await?;
        if options.desktop.is_some() {
            // Asleep, it would show nothing.
            adb.run(serial, "input keyevent 224").await?;
        }
        let Options { size, rate, sound, desktop } = options;
        let desktop = desktop.map(Desktop::options).unwrap_or_default();
        // It deletes itself from the phone once it's no longer needed.
        let command = format!(
            "shell:CLASSPATH={place} app_process / com.genymobile.scrcpy.Server {VERSION} scid={id} log_level=info tunnel_forward=true \
             video_codec=h264 max_size={size} video_bit_rate={rate} max_fps=60 audio={sound} audio_codec=raw clipboard_autosync=false{desktop}"
        );
        let said = Said::follow(adb.open(serial, &command).await?);
        let socket = format!("localabstract:scrcpy_{id}");
        // It hears the picture first, then the sound, then what you do.
        let start = async {
            let mut picture = Self::first(adb, serial, &socket, &said).await?;
            let sound = if *sound { Some(adb.open(serial, &socket).await?) } else { None };
            let control = adb.open(serial, &socket).await?;
            let name: [u8; 64] = exactly(&mut picture).await.map_err(|_| said.why())?;
            let codec: [u8; 4] = exactly(&mut picture).await.map_err(|_| said.why())?;
            if codec != H264 {
                return Err(said.why());
            }
            Ok((picture, sound, control, name))
        };
        let (picture, sound, control, name) = timeout(Duration::from_secs(20), start).await.map_err(|_| said.why())??;
        let (answers, control) = control.into_split();
        let name = String::from_utf8_lossy(&name).trim_end_matches('\0').to_string();
        Ok(Self { name, control: Control { to: Arc::new(Mutex::new(control)), said: said.text.clone() }, picture, sound, answers, said })
    }

    /// It takes a moment before it listens.
    async fn first(adb: &Adb, serial: &str, socket: &str, said: &Said) -> Outcome<TcpStream> {
        for _ in 0..100 {
            if *said.ended.borrow() {
                break;
            }
            if let Ok(mut stream) = adb.open(serial, socket).await {
                // It says one byte, so it's known to be there.
                if exactly::<1>(&mut stream).await.is_ok() {
                    return Ok(stream);
                }
            }
            sleep(Duration::from_millis(100)).await;
        }
        Err(said.why())
    }

    /// Gives every piece to `take`, until the phone stops, which is what it returns. Dropping this stops the phone.
    pub async fn play(self, take: impl Fn(Vec<u8>) -> bool + Clone) -> String {
        let Self { mut picture, sound, mut answers, said, control, .. } = self;
        let hear = {
            let take = take.clone();
            async move {
                if let Some(mut sound) = sound {
                    // Anything else, and this phone won't give its sound. The picture is still good.
                    if exactly(&mut sound).await.is_ok_and(|codec: [u8; 4]| codec == RAW) {
                        while pass(&mut sound, SOUND, &take).await {}
                    }
                }
                std::future::pending::<()>().await
            }
        };
        let ignore = async {
            let mut part = [0; 4096];
            while answers.read(&mut part).await.is_ok_and(|length| length > 0) {}
            std::future::pending::<()>().await
        };
        tokio::select! {
            () = async { while pass(&mut picture, PICTURE, &take).await {} } => {}
            () = hear => {}
            () = ignore => {}
        }
        drop(control);
        // Give it a moment to say why.
        let mut ended = said.ended.clone();
        let _ = timeout(Duration::from_millis(500), ended.wait_for(|ended| *ended)).await;
        said.why()
    }
}

/// False: that was the last.
async fn pass(from: &mut TcpStream, kind: u8, take: &impl Fn(Vec<u8>) -> bool) -> bool {
    let Ok(head) = exactly::<HEAD>(from).await else { return false };
    // Only the picture's new size, with nothing after it.
    let resized = kind == PICTURE && head[0] & 0x80 != 0;
    let length = if resized { 0 } else { u32::from_be_bytes([head[8], head[9], head[10], head[11]]) as usize };
    if length > LARGEST {
        return false;
    }
    let mut piece = vec![0; 1 + HEAD + length];
    piece[0] = kind;
    piece[1..=HEAD].copy_from_slice(&head);
    from.read_exact(&mut piece[1 + HEAD..]).await.is_ok() && take(piece)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_an_app_on_its_display() {
        assert_eq!(display_in("INFO: Device: x\nINFO: New display: 840x1600/320 (id=12)\n"), Some(12));
        assert_eq!(display_in("INFO: Device: x"), None);
        let listed = "RootTask id=9 bounds=[0,0][1080,2400] displayId=0 userId=0\n  taskId=9: com.example.mail/com.example.mail.Main bounds=[0,0]\n\nRootTask id=14 bounds=[0,0][840,1600] displayId=12 userId=0\n configuration={}\n  taskId=14: com.example.clock/com.example.clock.Main bounds=[0,0]";
        assert!(has_task(listed, 12, "com.example.clock"));
        assert!(!has_task(listed, 0, "com.example.clock"));
        assert!(!has_task(listed, 12, "com.example.mail"));
        assert!(!has_task(listed, 12, "com.example"));
    }
}
