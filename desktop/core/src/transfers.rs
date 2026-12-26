//! Files on their way to and from phones, in pieces between the other messages. Each has a task of its own.

use std::{
    collections::HashMap,
    io,
    path::{Path, PathBuf},
    sync::{atomic::{AtomicU32, Ordering}, Arc, Mutex},
    time::{Duration, Instant},
};

use serde::Serialize;
use serde_json::{json, Value};
use tokio::{
    fs::{self, File},
    io::{AsyncRead, AsyncReadExt, AsyncWriteExt},
    sync::{mpsc, watch, Semaphore},
    time::timeout,
};

use crate::{channel::FILE_PIECE, desk::lock};

/// Sent but not yet known to have been written down at the other end. Enough to keep a fast network busy.
const UNSEEN: u64 = 2 * 1024 * 1024;
/// How often to say how much has been written down.
const SAY_EVERY: u64 = 256 * 1024;
/// With no word from the phone for this long, a transfer is given up.
const PATIENCE: Duration = Duration::from_secs(60);
/// For the phone to say it'll have a picture. A Leaf from before them never answers.
const PICTURE_PATIENCE: Duration = Duration::from_secs(10);
/// How often the window hears how far along one is.
const TELL_EVERY: Duration = Duration::from_millis(200);
/// The phone takes up to 8. The rest wait here.
const AT_ONCE: usize = 3;

/// Something for a phone.
pub(crate) enum Out {
    Message(Value),
    Piece(u32, Vec<u8>),
}

/// To a connected phone. Weak, so that unpairing can end the connection while files are still going.
type Line = mpsc::WeakUnboundedSender<Out>;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum TransferState {
    Waiting,
    Moving,
    Done,
    Failed,
    /// By the person at this computer.
    Stopped,
}

/// How a file is going.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Transfer {
    pub id: u32,
    pub phone: String,
    pub name: String,
    pub size: u64,
    pub bytes: u64,
    pub to_phone: bool,
    pub state: TransferState,
    /// Why it failed.
    pub message: Option<String>,
    /// How long it was on its way, once it's there. For the diary.
    #[serde(skip)]
    pub took: Option<Duration>,
}

enum Step {
    Put { name: String, size: u64 },
    Go,
    Got(u64),
    Piece(Vec<u8>),
    Done,
    Saved,
    /// The phone stopped it, or has gone.
    Stop(String),
    Cancel,
}

enum Work {
    Get { what: Value, folder: PathBuf },
    Send { path: PathBuf, to: Option<String> },
    /// For the phone's clipboard.
    Picture { png: Arc<Vec<u8>> },
}

/// How a picture went, once that's known.
pub type Went = watch::Receiver<Option<Result<(), String>>>;

enum End {
    Failed(String),
    Stopped,
}

impl From<io::Error> for End {
    fn from(e: io::Error) -> Self {
        End::Failed(match e.kind() {
            io::ErrorKind::StorageFull => "There isn’t enough space on this computer".into(),
            io::ErrorKind::PermissionDenied => "This computer didn’t allow it".into(),
            _ => format!("This computer had trouble with that file: {e}"),
        })
    }
}

struct Active {
    phone: String,
    steps: mpsc::UnboundedSender<Step>,
}

#[derive(Clone)]
pub(crate) struct Transfers(Arc<Inner>);

struct Inner {
    runtime: tokio::runtime::Handle,
    next: AtomicU32,
    active: Mutex<HashMap<u32, Active>>,
    /// Where each finished download went.
    saved: Mutex<HashMap<u32, PathBuf>>,
    slots: Semaphore,
    tell: Box<dyn Fn(Transfer) + Send + Sync>,
}

/// One file, from its own task's side.
struct Job {
    all: Transfers,
    about: Transfer,
    steps: mpsc::UnboundedReceiver<Step>,
    line: Line,
    told: Instant,
    moving: Instant,
    /// Nobody watches it go: it isn't a file.
    quiet: bool,
}

impl Transfers {
    /// Must be called on a tokio runtime.
    pub fn new(tell: impl Fn(Transfer) + Send + Sync + 'static) -> Self {
        Self(Arc::new(Inner {
            runtime: tokio::runtime::Handle::current(),
            next: AtomicU32::new(1),
            active: Mutex::default(),
            saved: Mutex::default(),
            slots: Semaphore::new(AT_ONCE),
            tell: Box::new(tell),
        }))
    }

    /// Brings a file here. `what` says which, in the phone's own terms.
    pub fn get(&self, phone: &str, line: Line, what: Value, folder: PathBuf) -> u32 {
        self.start(phone, line, String::new(), Work::Get { what, folder })
    }

    /// Sends a file to a folder on the phone, or without one to where it keeps downloads.
    pub fn send(&self, phone: &str, line: Line, path: PathBuf, to: Option<String>) {
        let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        self.start(phone, line, name, Work::Send { path, to });
    }

    /// Puts a picture on the phone's clipboard. It isn't one of the files on their way, so only who asked hears how it goes. Gives
    /// its number too, to stop it with.
    pub fn picture(&self, phone: &str, line: Line, png: Arc<Vec<u8>>) -> (u32, Went) {
        let (tell, went) = watch::channel(None);
        let id = self.begin(phone, line, String::new(), Work::Picture { png }, Some(tell));
        (id, went)
    }

    fn start(&self, phone: &str, line: Line, name: String, work: Work) -> u32 {
        self.begin(phone, line, name, work, None)
    }

    fn begin(&self, phone: &str, line: Line, name: String, work: Work, only: Option<watch::Sender<Option<Result<(), String>>>>) -> u32 {
        let id = self.0.next.fetch_add(1, Ordering::Relaxed);
        let (steps, received) = mpsc::unbounded_channel();
        lock(&self.0.active).insert(id, Active { phone: phone.into(), steps });
        let about = Transfer { id, phone: phone.into(), name, size: 0, bytes: 0, to_phone: !matches!(work, Work::Get { .. }), state: TransferState::Waiting, message: None, took: None };
        let mut job = Job { all: self.clone(), about, steps: received, line, told: Instant::now(), moving: Instant::now(), quiet: only.is_some() };
        job.tell();
        self.0.runtime.spawn(async move {
            let ended = job.run(work).await;
            lock(&job.all.0.active).remove(&id);
            (job.about.state, job.about.message) = match ended {
                Ok(()) => (TransferState::Done, None),
                Err(End::Failed(why)) => (TransferState::Failed, Some(why)),
                Err(End::Stopped) => (TransferState::Stopped, None),
            };
            job.tell();
            if let Some(only) = only {
                let why = job.about.message.take().unwrap_or_else(|| "That was stopped".into());
                only.send_replace(Some(if job.about.state == TransferState::Done { Ok(()) } else { Err(why) }));
            }
        });
        id
    }

    pub fn stop(&self, id: u32) {
        self.step(id, None, Step::Cancel);
    }

    pub fn saved(&self, id: u32) -> Option<PathBuf> {
        lock(&self.0.saved).get(&id).cloned()
    }

    /// Files are on their way to or from this phone.
    pub fn any(&self, phone: &str) -> bool {
        lock(&self.0.active).values().any(|a| a.phone == phone)
    }

    /// That phone isn't connected any more.
    pub fn gone(&self, phone: &str) {
        for active in lock(&self.0.active).values().filter(|a| a.phone == phone) {
            let _ = active.steps.send(Step::Stop("Your phone went away".into()));
        }
    }

    /// `phone`: who says so. A phone can only speak about its own files.
    fn step(&self, id: u32, phone: Option<&str>, step: Step) {
        if let Some(active) = lock(&self.0.active).get(&id) {
            if phone.is_none_or(|p| p == active.phone) {
                let _ = active.steps.send(step);
            }
        }
    }

    pub fn piece(&self, phone: &str, id: u32, bytes: Vec<u8>) {
        self.step(id, Some(phone), Step::Piece(bytes));
    }

    /// False when the message isn't about a file.
    pub fn heard(&self, phone: &str, message: &Value) -> bool {
        let step = match message["t"].as_str() {
            Some("put") => Step::Put { name: message["name"].as_str().unwrap_or_default().into(), size: message["size"].as_u64().unwrap_or_default() },
            Some("go") => Step::Go,
            Some("got") => Step::Got(message["bytes"].as_u64().unwrap_or_default()),
            Some("done") => Step::Done,
            Some("saved") => Step::Saved,
            Some("stop") => Step::Stop(message["message"].as_str().unwrap_or("Your phone stopped it").into()),
            _ => return false,
        };
        if let Some(id) = message["id"].as_u64().and_then(|id| u32::try_from(id).ok()) {
            self.step(id, Some(phone), step);
        }
        true
    }
}

impl Job {
    async fn run(&mut self, work: Work) -> Result<(), End> {
        let all = self.all.clone();
        // A picture doesn't wait for big files: you're about to paste it.
        let _slot = loop {
            if self.quiet {
                break None;
            }
            tokio::select! {
                Ok(slot) = all.0.slots.acquire() => break Some(slot),
                step = self.steps.recv() => ended(step)?,
            }
        };
        let done = match &work {
            Work::Get { what, folder } => self.download(what, folder).await,
            Work::Send { path, to } => self.upload(path, to.as_deref()).await,
            Work::Picture { png } => self.deliver(json!({ "t": "picture" }), png.as_slice(), png.len() as u64).await,
        };
        if done.is_err() {
            // It may be the one that said so. Then it takes no notice.
            let _ = self.say(json!({ "t": "stop" }));
        }
        done
    }

    fn tell(&mut self) {
        self.told = Instant::now();
        if self.quiet {
            return;
        }
        (self.all.0.tell)(self.about.clone());
    }

    fn moved(&mut self, bytes: u64) {
        self.about.bytes = bytes;
        if self.told.elapsed() >= TELL_EVERY {
            self.tell();
        }
    }

    fn out(&self, out: Out) -> Result<(), End> {
        self.line.upgrade().and_then(|line| line.send(out).ok()).ok_or_else(|| End::Failed("Your phone isn’t connected".into()))
    }

    fn say(&self, mut message: Value) -> Result<(), End> {
        message["id"] = self.about.id.into();
        self.out(Out::Message(message))
    }

    /// What comes next, unless that's the end of it.
    async fn next(&mut self) -> Result<Step, End> {
        match timeout(PATIENCE, self.steps.recv()).await {
            Err(_) => Err(End::Failed("Your phone stopped answering".into())),
            Ok(Some(Step::Stop(why))) => Err(End::Failed(why)),
            Ok(Some(Step::Cancel) | None) => Err(End::Stopped),
            Ok(Some(step)) => Ok(step),
        }
    }

    async fn download(&mut self, what: &Value, folder: &Path) -> Result<(), End> {
        let mut ask = what.clone();
        ask["t"] = "get".into();
        self.say(ask)?;
        let Step::Put { name, size } = self.next().await? else { return Err(muddled()) };
        self.about.name = tidy(&name);
        self.about.size = size;
        self.about.state = TransferState::Moving;
        self.moving = Instant::now();
        self.tell();

        fs::create_dir_all(folder).await?;
        sweep(folder).await;
        // Dropped before it's all there, for whatever reason, the half of it goes too.
        let part = Part(folder.join(format!("{HALF}{:016x}.part", random()?)));
        let mut file = File::create_new(&part.0).await?;
        let mut said = 0;
        loop {
            match self.next().await? {
                Step::Piece(bytes) => {
                    let now = self.about.bytes + bytes.len() as u64;
                    if now > size {
                        return Err(muddled());
                    }
                    file.write_all(&bytes).await?;
                    self.moved(now);
                    if now - said >= SAY_EVERY {
                        said = now;
                        self.say(json!({ "t": "got", "bytes": now }))?;
                    }
                }
                Step::Done if self.about.bytes == size => break,
                _ => return Err(muddled()),
            }
        }
        self.about.took = Some(self.moving.elapsed());
        file.sync_all().await?;
        drop(file);
        let path = reserve(folder, &self.about.name).await?;
        if let Err(e) = fs::rename(&part.0, &path).await {
            let _ = fs::remove_file(&path).await;
            return Err(e.into());
        }
        lock(&self.all.0.saved).insert(self.about.id, path);
        // The phone no longer minds either way.
        let _ = self.say(json!({ "t": "saved" }));
        Ok(())
    }

    async fn upload(&mut self, path: &Path, to: Option<&str>) -> Result<(), End> {
        // Looked at before it's opened: opening some things that aren't files waits forever.
        let about = fs::metadata(path).await?;
        if !about.is_file() {
            return Err(End::Failed("Only files can be sent, not folders".into()));
        }
        let file = File::open(path).await?;
        let mut put = json!({ "t": "put", "name": self.about.name });
        if let Some(to) = to {
            put["folder"] = to.into();
        }
        self.deliver(put, file, about.len()).await
    }

    /// `put`: what the phone is told is coming, without its size.
    async fn deliver(&mut self, mut put: Value, mut file: impl AsyncRead + Unpin, size: u64) -> Result<(), End> {
        self.about.size = size;
        put["size"] = size.into();
        self.say(put)?;
        let go = if self.quiet {
            let old = End::Failed("Your phone didn’t answer. It may need a newer Leaf to take pictures".into());
            timeout(PICTURE_PATIENCE, self.next()).await.map_err(|_| old)??
        } else {
            self.next().await?
        };
        let Step::Go = go else { return Err(muddled()) };
        self.about.state = TransferState::Moving;
        self.moving = Instant::now();
        self.tell();

        let (mut sent, mut seen) = (0, 0);
        while sent < size {
            // Hears a stop between pieces, and waits when enough is on its way.
            while let Some(step) = if sent - seen >= UNSEEN { Some(self.next().await?) } else { self.steps.try_recv().ok() } {
                match step {
                    Step::Got(bytes) => seen = bytes.min(sent).max(seen),
                    other => return Err(ended(Some(other)).err().unwrap_or_else(muddled)),
                }
            }
            let mut piece = vec![0; FILE_PIECE.min(usize::try_from(size - sent).unwrap_or(FILE_PIECE))];
            let length = file.read(&mut piece).await?;
            if length == 0 {
                return Err(End::Failed("That file changed while it was being sent".into()));
            }
            piece.truncate(length);
            self.out(Out::Piece(self.about.id, piece))?;
            sent += length as u64;
            // What the phone has, not what's still on its way.
            self.moved(seen);
        }
        self.say(json!({ "t": "done" }))?;
        loop {
            match self.next().await? {
                Step::Got(bytes) => self.moved(bytes.min(size)),
                Step::Saved => break,
                _ => return Err(muddled()),
            }
        }
        self.about.took = Some(self.moving.elapsed());
        self.about.bytes = size;
        Ok(())
    }
}

/// For when nothing but a stop is expected.
fn ended(step: Option<Step>) -> Result<(), End> {
    match step {
        Some(Step::Stop(why)) => Err(End::Failed(why)),
        Some(Step::Cancel) | None => Err(End::Stopped),
        Some(_) => Ok(()),
    }
}

fn muddled() -> End {
    End::Failed("That didn’t arrive in one piece. Try again".into())
}

const HALF: &str = ".leafdesk-";
const DAY: Duration = Duration::from_secs(24 * 60 * 60);

/// Clears halves left behind if LeafDesk was ended in the middle of one.
async fn sweep(folder: &Path) {
    let Ok(mut files) = fs::read_dir(folder).await else { return };
    while let Ok(Some(file)) = files.next_entry().await {
        let name = file.file_name();
        let name = name.to_string_lossy();
        if !name.starts_with(HALF) || !name.ends_with(".part") {
            continue;
        }
        let old = file.metadata().await.and_then(|m| m.modified()).is_ok_and(|at| at.elapsed().is_ok_and(|age| age > DAY));
        if old {
            let _ = fs::remove_file(file.path()).await;
        }
    }
}

/// Half a file, deleted when this goes. Once it has been renamed there's nothing left to delete.
struct Part(PathBuf);

impl Drop for Part {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn random() -> io::Result<u64> {
    getrandom::u64().map_err(io::Error::other)
}

/// Takes a name nothing has yet, so nothing is ever replaced.
async fn reserve(folder: &Path, name: &str) -> io::Result<PathBuf> {
    let (stem, end) = split(name);
    let mut n = 0;
    loop {
        let path = folder.join(if n == 0 { name.to_string() } else { format!("{stem} ({n}){end}") });
        match File::create_new(&path).await {
            Ok(_) => return Ok(path),
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => n += 1,
            Err(e) => return Err(e),
        }
    }
}

/// `photo` and `.jpg`.
fn split(name: &str) -> (&str, &str) {
    name.rfind('.').filter(|&dot| dot > 0 && name.len() - dot <= 12).map_or((name, ""), |dot| name.split_at(dot))
}

/// Names that Windows keeps for itself, with any ending.
const TAKEN: [&str; 4] = ["CON", "PRN", "AUX", "NUL"];

/// A name from the phone, made safe on any system: no folders in it, not hidden, and not too long.
fn tidy(name: &str) -> String {
    let plain: String = name.chars().filter(|c| !c.is_control() && !r#"/\:*?"<>|"#.contains(*c)).collect();
    let plain = plain.trim_start_matches(['.', ' ']).trim_end_matches(['.', ' ']);
    if plain.is_empty() {
        return "File".into();
    }
    let (stem, end) = split(plain);
    let short: String = stem.chars().take(60).collect();
    let first = short.split('.').next().unwrap_or_default().trim().to_uppercase();
    let numbered = first.strip_prefix("COM").or(first.strip_prefix("LPT")).is_some_and(|n| n.chars().count() == 1 && n.chars().all(char::is_numeric));
    let guard = if numbered || TAKEN.contains(&first.as_str()) { "_" } else { "" };
    format!("{guard}{short}{end}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn a_picture_goes_without_a_word() {
        let transfers = Transfers::new(|_| panic!("it isn't a file"));
        let (line, mut phone) = mpsc::unbounded_channel();
        let png = Arc::new(vec![7; FILE_PIECE + 5]);
        let (id, mut went) = transfers.picture("phone", line.downgrade(), png);
        let Some(Out::Message(put)) = phone.recv().await else { panic!("nothing was said") };
        assert_eq!(put, json!({ "t": "picture", "id": id, "size": FILE_PIECE + 5 }));
        assert!(transfers.heard("phone", &json!({ "t": "go", "id": id })));
        let mut bytes = 0;
        loop {
            match phone.recv().await {
                Some(Out::Piece(_, piece)) => bytes += piece.len(),
                Some(Out::Message(said)) => break assert_eq!(said["t"], "done"),
                None => panic!("it ended"),
            }
        }
        assert_eq!(bytes, FILE_PIECE + 5);
        assert!(went.borrow().is_none());
        transfers.heard("phone", &json!({ "t": "saved", "id": id }));
        went.changed().await.unwrap();
        assert_eq!(*went.borrow(), Some(Ok(())));
    }

    #[tokio::test]
    async fn a_picture_says_why_not() {
        let transfers = Transfers::new(|_| {});
        let (line, mut phone) = mpsc::unbounded_channel();
        let (id, mut went) = transfers.picture("phone", line.downgrade(), Arc::new(vec![1]));
        phone.recv().await;
        transfers.heard("phone", &json!({ "t": "stop", "id": id, "message": "Not allowed" }));
        went.changed().await.unwrap();
        assert_eq!(*went.borrow(), Some(Err("Not allowed".into())));
    }

    #[test]
    fn names_are_made_safe() {
        assert_eq!(tidy("IMG 01.jpg"), "IMG 01.jpg");
        assert_eq!(tidy("../../.bashrc"), "bashrc");
        assert_eq!(tidy("C:\\Windows\\a.exe"), "CWindowsa.exe");
        assert_eq!(tidy("con.txt"), "_con.txt");
        assert_eq!(tidy("COM1"), "_COM1");
        assert_eq!(tidy("comb.txt"), "comb.txt");
        assert_eq!(tidy(" .. "), "File");
        assert_eq!(tidy("a\u{0}b\n"), "ab");
        assert_eq!(tidy(&format!("{}.jpg", "ü".repeat(300))), format!("{}.jpg", "ü".repeat(60)));
    }
}
