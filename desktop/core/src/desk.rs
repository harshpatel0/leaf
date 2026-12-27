use std::{
    collections::{HashMap, HashSet},
    io,
    net::{IpAddr, SocketAddr},
    path::{Path, PathBuf},
    sync::{atomic::{AtomicU64, Ordering}, Arc, Mutex, MutexGuard},
    time::{Duration, Instant},
};

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use mdns_sd::{ServiceDaemon, ServiceEvent};
use serde::Serialize;
use serde_json::{json, Value};
use tokio::{net::TcpStream, sync::{mpsc, Notify}, time::timeout};

use crate::{
    asks::Asks,
    channel::{bad, Channel, Heard, Mode, Way, Wire},
    stream::Odd,
    tally::Tally,
    diary::Diary,
    direct::{self, Direct, DirectState, Radio},
    nearby::{self, Nearby, NearbyNow},
    phones::{id_of, Identity, Phone, Phones},
    transfers::{Out, Transfer, TransferState, Transfers, Went},
    PROTOCOL_VERSION,
};

const SERVICE: &str = "_leafdesk._tcp.local.";
const PAIRING_LASTS: Duration = Duration::from_secs(5 * 60);
/// How often to look over what's been found again. Finding something new is acted on at once.
const LOOK_EVERY: Duration = Duration::from_secs(3);
/// Before trying a phone that didn't answer to us again at the same place.
const TRY_AGAIN: Duration = Duration::from_secs(20);
const PING_EVERY: Duration = Duration::from_secs(20);
/// Over WiFi Direct, which gets slow without saying so. Quick Share looks as often.
const PING_DIRECT_EVERY: Duration = Duration::from_secs(5);
/// Two pings without a word, and it has gone: turning WiFi off says nothing. The sooner that's noticed, the sooner Bluetooth takes over.
const SILENCE: Duration = Duration::from_secs(35);
/// Over Bluetooth, where one long message can take a while. Hanging up is something Bluetooth does say. Also for sending, either way.
const SLOW_SILENCE: Duration = Duration::from_secs(60);
/// For the way it has moved to, to take over.
const MOVING: Duration = Duration::from_millis(400);
/// With nothing asked or answered for this long, nobody would notice moving to a better way.
const QUIET: Duration = Duration::from_secs(1);
/// For a phone that has just connected to say everything by itself, before it's asked to.
const GREETS_WITHIN: Duration = Duration::from_secs(4);
/// For a phone to answer a question.
const ANSWER_WITHIN: Duration = Duration::from_secs(30);

/// What to show so a phone can pair.
#[derive(Clone, Serialize)]
pub struct Pairing {
    /// As a QR code, in SVG. It holds a secret: show it, never log it.
    pub qr: String,
    #[serde(skip)]
    pub link: String,
    pub seconds: u64,
}

#[derive(Clone, Serialize)]
pub struct PhoneState {
    pub id: String,
    pub name: String,
    pub connected: bool,
    /// Connected over the network, or by cable. Otherwise it's Bluetooth, which only takes small things.
    pub fast: bool,
    /// None when it isn't connected.
    pub way: Option<Way>,
    /// It can join a network this computer makes for it (direct.rs), and may.
    pub direct: bool,
    /// What it last said is in the way of Bluetooth at its end: `switch` (off in Leaf), `off`, `permission` or `failed`.
    pub nearby: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(tag = "event", rename_all = "camelCase")]
pub enum DeskEvent {
    Paired { phone: String, name: String },
    Connected { phone: String, name: String },
    Disconnected { phone: String },
    /// Ended by either side.
    Unpaired { phone: String },
    Message { phone: String, message: Value },
    /// How a file is going.
    File { file: Transfer },
    /// Whether it can do WiFi Direct has changed.
    Able { phone: String },
    /// WiFi Direct is opening, closing and so on. `why`: it's off because it didn't work.
    Direct { phone: String, state: DirectState, why: Option<String> },
    /// What's moving over WiFi Direct right now, in bytes a second. `down`: from the phone.
    DirectSpeed { phone: String, down: u64, up: u64 },
}

struct Code {
    secret: Vec<u8>,
    until: Instant,
}

/// The way to a phone that's connected.
pub(crate) struct Link {
    /// Tells it from another to the same phone, before or after.
    number: u64,
    pub way: Way,
    /// When something was last asked over it, or answered.
    asked: Instant,
    send: mpsc::UnboundedSender<Out>,
}

impl Link {
    pub fn say(&self, message: Value) -> bool {
        self.send.send(Out::Message(message)).is_ok()
    }
}

pub(crate) struct Shared {
    pub identity: Identity,
    name: String,
    pub phones: Mutex<Phones>,
    code: Mutex<Option<Code>>,
    pub links: Mutex<HashMap<String, Link>>,
    made: AtomicU64,
    transfers: Transfers,
    asks: Asks,
    /// Attempts under way, so nothing is tried twice at once.
    trying: Mutex<HashSet<(SocketAddr, String)>>,
    /// Found on the network, by service name.
    found: Mutex<HashMap<String, Vec<SocketAddr>>>,
    /// When each (place, phone) was last tried and didn't work.
    tried: Mutex<HashMap<(SocketAddr, String), Instant>>,
    look: Notify,
    pub nearby: Nearby,
    pub direct: Direct,
    pub diary: Diary,
    pub events: mpsc::UnboundedSender<DeskEvent>,
}

/// Keeps this computer connected to its phones, whenever they're serving. It never listens for connections itself.
#[derive(Clone)]
pub struct Desk {
    pub(crate) shared: Arc<Shared>,
}

/// A panic elsewhere while holding a lock leaves nothing half-written here, so carry on.
pub(crate) fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

impl Shared {
    /// This way would be better than how that phone is connected now, if it is, and nothing would be cut off by moving over.
    fn may_move(&self, id: &str, to: Way) -> bool {
        let now = lock(&self.links).get(id).map(|link| (link.way, link.asked.elapsed() > QUIET));
        match now {
            None => true,
            // Its own network is about to close, and Bluetooth has to be there first.
            Some((Way::Direct, _)) if to == Way::Bluetooth => self.direct.is_leaving(id) && !self.transfers.any(id),
            // Too slow to be worth waiting for.
            Some((Way::Bluetooth, _)) => to > Way::Bluetooth,
            Some((way, quiet)) => way < to && quiet && !self.transfers.any(id) && !self.asks.any(id),
        }
    }

    /// Asked right before the handshake, as the phone lets go of its other connections once that's done: a slower way that was
    /// started first mustn't end a better one that got through meanwhile.
    pub fn still_better(&self, id: &str, way: Way) -> io::Result<()> {
        if self.may_move(id, way) { Ok(()) } else { Err(io::ErrorKind::AlreadyExists.into()) }
    }
}

/// In the "trying" and "tried" lists, for pairing.
const NEW_PHONE: &str = "";

impl Desk {
    /// Must be called on a tokio runtime, and lasts as long as that does.
    pub fn start(identity: Identity, folder: &Path, name: String, radio: Arc<dyn Radio>) -> io::Result<(Self, mpsc::UnboundedReceiver<DeskEvent>)> {
        let (events, received) = mpsc::unbounded_channel();
        let tell = events.clone();
        let diary = Diary::default();
        let notes = diary.clone();
        let transfers = Transfers::new(move |file| {
            // Small ones are over before they get up to speed.
            if let (TransferState::Done, Some(took), true) = (file.state, file.took, file.size >= 1_000_000) {
                let (size, took) = (file.size as f64 / 1e6, took.as_secs_f64().max(0.001));
                notes.note(format!("Files: one {}, {size:.1} MB in {took:.1} s, {:.1} MB/s", if file.to_phone { "went to the phone" } else { "came" }, size / took));
            }
            let _ = tell.send(DeskEvent::File { file });
        });
        let shared = Arc::new(Shared {
            transfers,
            asks: Asks::default(),
            identity,
            name,
            phones: Mutex::new(Phones::open(folder)?),
            code: Mutex::default(),
            links: Mutex::default(),
            trying: Mutex::default(),
            found: Mutex::default(),
            tried: Mutex::default(),
            made: AtomicU64::default(),
            look: Notify::new(),
            nearby: Nearby::default(),
            direct: Direct::new(radio),
            diary,
            events,
        });
        tokio::spawn(browse(shared.clone()));
        tokio::spawn(seek(shared.clone()));
        tokio::spawn(nearby::listen(shared.clone()));
        Ok((Self { shared }, received))
    }

    pub fn phones(&self) -> Vec<PhoneState> {
        let phones = lock(&self.shared.phones).list.clone();
        let links = lock(&self.shared.links);
        phones.into_iter().map(|p| {
            // Bluetooth went while its own network opens: not worth a word unless that doesn't work out either.
            let way = links.get(&p.id).map(|link| link.way).or_else(|| self.shared.direct.is_between(&p.id).then_some(Way::Bluetooth));
            PhoneState { connected: way.is_some(), fast: way.is_some_and(Way::is_fast), way, direct: self.shared.direct.is_able(&p.id), nearby: self.shared.nearby.problem(&p.id), id: p.id, name: p.name }
        }).collect()
    }

    /// Makes a new code. Any earlier one stops working.
    pub fn begin_pairing(&self) -> io::Result<Pairing> {
        let mut secret = vec![0u8; 16];
        getrandom::fill(&mut secret).map_err(io::Error::other)?;
        let link = format!(
            "leaf://desk?v={PROTOCOL_VERSION}&k={}&s={}",
            URL_SAFE_NO_PAD.encode(&self.shared.identity.public),
            URL_SAFE_NO_PAD.encode(&secret)
        );
        let qr = qrcode::QrCode::new(link.as_bytes()).map_err(|e| bad(e.to_string()))?;
        let qr = qr.render::<qrcode::render::svg::Color>().min_dimensions(240, 240).build();
        *lock(&self.shared.code) = Some(Code { secret, until: Instant::now() + PAIRING_LASTS });
        self.look_now();
        Ok(Pairing { qr, link, seconds: PAIRING_LASTS.as_secs() })
    }

    pub fn cancel_pairing(&self) {
        *lock(&self.shared.code) = None;
    }

    /// Try everything again now.
    pub fn look_now(&self) {
        lock(&self.shared.tried).clear();
        self.shared.look.notify_one();
    }

    /// For networks where phones can't be found: the address Leaf shows, typed in.
    pub fn try_address(&self, address: SocketAddr) {
        lock(&self.shared.found).insert("typed".into(), vec![address]);
        self.look_now();
    }

    /// Phones that would be better off on a cable. Moving ends whatever is on its way, so one that's busy isn't yet.
    pub fn wanting(&self) -> Vec<String> {
        lock(&self.shared.phones).list.iter().map(|p| p.id.clone()).filter(|id| self.shared.may_move(id, Way::Cable)).collect()
    }

    /// Whether to listen for phones over Bluetooth, which it does unless told otherwise.
    pub fn use_nearby(&self, on: bool) {
        nearby::set(&self.shared, on);
    }

    pub fn nearby(&self) -> NearbyNow {
        self.shared.nearby.now()
    }

    /// WiFi Direct is being opened with it, which goes better with little on Bluetooth: they share an antenna.
    pub fn is_opening_direct(&self, phone: &str) -> bool {
        self.shared.direct.is_opening(phone)
    }

    /// Opens a network for just the two of them, for photos, files and its screen, or closes it. How that goes comes as events.
    pub fn use_direct(&self, phone: &str, on: bool) {
        direct::set(&self.shared, phone, on);
    }

    /// What happened to the connections lately, for finding out what went wrong.
    pub fn diary(&self) -> String {
        self.shared.diary.text()
    }

    /// Files are on their way to or from it.
    pub fn is_moving(&self, phone: &str) -> bool {
        self.shared.transfers.any(phone)
    }

    /// Why this computer can't do that, in words for a person.
    pub fn direct_unable(&self) -> Option<String> {
        self.shared.direct.unable()
    }

    /// Where the debugging of phones on such a network answers.
    pub fn direct_debugging(&self) -> Vec<SocketAddr> {
        self.shared.direct.places()
    }

    /// A code is being shown, for a phone to scan.
    pub fn is_pairing(&self) -> bool {
        secret(&self.shared).is_some()
    }

    /// Leaf has answered by cable, on the way in for a phone that has just scanned the code.
    pub async fn pair_by_cable(&self, stream: TcpStream) -> io::Result<()> {
        let (channel, phone) = pair(&self.shared, Wire::cable(stream)).await?;
        let shared = self.shared.clone();
        tokio::spawn(async move { talk(channel, phone, &shared).await });
        Ok(())
    }

    /// Something has answered by cable. If it's that phone, they're connected from here on.
    pub async fn by_cable(&self, stream: TcpStream, id: &str) -> io::Result<()> {
        let phone = known(&self.shared, id)?;
        self.shared.still_better(id, Way::Cable)?;
        let channel = Channel::session(Wire::cable(stream), &self.shared.identity.private, &phone.key).await?;
        let shared = self.shared.clone();
        tokio::spawn(async move { talk(channel, phone, &shared).await });
        Ok(())
    }

    /// False when that phone isn't connected.
    pub fn send(&self, phone: &str, message: Value) -> bool {
        lock(&self.shared.links).get_mut(phone).is_some_and(|link| {
            if message["t"] == "ask" {
                link.asked = Instant::now();
            }
            link.send.send(Out::Message(message)).is_ok()
        })
    }

    /// Asks a phone something, as the window can (`DeskQuestions` in src/desk/format.ts): `question` has `what`, and what goes
    /// with it. Fails with words for a person.
    pub async fn ask(&self, phone: &str, mut question: Value) -> Result<Value, String> {
        let (id, answered) = self.shared.asks.begin(phone);
        question["t"] = "ask".into();
        question["id"] = id.as_str().into();
        if !self.send(phone, question) {
            self.shared.asks.forget(&id);
            return Err("Your phone isn’t connected".into());
        }
        match timeout(ANSWER_WITHIN, answered).await {
            Ok(Ok(said)) => said,
            Ok(Err(_)) => Err("Your phone went away".into()),
            Err(_) => {
                self.shared.asks.forget(&id);
                Err("Your phone didn’t answer".into())
            }
        }
    }

    /// Brings a file from a phone into a folder here. `what` says which, in the phone's own terms. How it goes comes as
    /// events. Gives its number; none when that phone isn't connected.
    pub fn get_file(&self, phone: &str, what: Value, folder: PathBuf) -> Option<u32> {
        let line = lock(&self.shared.links).get(phone).map(|link| link.send.downgrade());
        line.map(|line| self.shared.transfers.get(phone, line, what, folder))
    }

    /// Sends a file to a folder on a phone, or without one to where it keeps downloads.
    pub fn send_file(&self, phone: &str, path: PathBuf, to: Option<String>) -> bool {
        let line = lock(&self.shared.links).get(phone).map(|link| link.send.downgrade());
        line.map(|line| self.shared.transfers.send(phone, line, path, to)).is_some()
    }

    /// Puts a picture on a phone's clipboard. Gives its number (for `stop_file`) and how it goes; none when that phone isn't connected.
    pub fn send_picture(&self, phone: &str, png: Arc<Vec<u8>>) -> Option<(u32, Went)> {
        let line = lock(&self.shared.links).get(phone).map(|link| link.send.downgrade());
        line.map(|line| self.shared.transfers.picture(phone, line, png))
    }

    pub fn stop_file(&self, id: u32) {
        self.shared.transfers.stop(id);
    }

    /// Where a file that came from a phone was put.
    pub fn saved_file(&self, id: u32) -> Option<PathBuf> {
        self.shared.transfers.saved(id)
    }

    /// Forgets a phone, telling it if it's there.
    pub fn unpair(&self, phone: &str) -> io::Result<()> {
        lock(&self.shared.phones).remove(phone)?;
        // With its sender gone, the link ends once this has been sent.
        if let Some(link) = lock(&self.shared.links).remove(phone) {
            let _ = link.send.send(Out::Message(json!({ "t": "unpair" })));
        }
        let _ = self.shared.events.send(DeskEvent::Unpaired { phone: phone.to_string() });
        Ok(())
    }
}

async fn browse(shared: Arc<Shared>) {
    // No mDNS here (blocked, or no network yet)? Try again later; typed addresses still work.
    loop {
        if let Ok(daemon) = ServiceDaemon::new() {
            if let Ok(events) = daemon.browse(SERVICE) {
                while let Ok(event) = events.recv_async().await {
                    match event {
                        ServiceEvent::ServiceResolved(service) => {
                            let port = service.port;
                            let places = service.addresses.iter().map(|a| a.to_ip_addr()).filter(IpAddr::is_ipv4).map(|ip| SocketAddr::new(ip, port)).collect();
                            lock(&shared.found).insert(service.fullname.clone(), places);
                            shared.look.notify_one();
                        }
                        ServiceEvent::ServiceRemoved(_, name) => {
                            lock(&shared.found).remove(&name);
                        }
                        _ => {}
                    }
                }
            }
            let _ = daemon.shutdown();
        }
        tokio::time::sleep(Duration::from_secs(30)).await;
    }
}

async fn seek(shared: Arc<Shared>) {
    loop {
        let places: HashSet<SocketAddr> = lock(&shared.found).values().flatten().copied().collect();
        let mut wanted: Vec<String> = {
            let phones = lock(&shared.phones);
            phones.list.iter().map(|p| p.id.clone()).filter(|id| shared.may_move(id, Way::Wifi)).collect()
        };
        if secret(&shared).is_some() {
            wanted.push(NEW_PHONE.into());
        }
        lock(&shared.tried).retain(|_, at| at.elapsed() < TRY_AGAIN);
        for place in places {
            for phone in &wanted {
                let attempt = (place, phone.clone());
                if lock(&shared.tried).contains_key(&attempt) || !lock(&shared.trying).insert(attempt.clone()) {
                    continue;
                }
                let shared = shared.clone();
                tokio::spawn(async move {
                    let made = if attempt.1 == NEW_PHONE { pair_over_wifi(&shared, place).await } else { reconnect(&shared, place, &attempt.1).await };
                    lock(&shared.trying).remove(&attempt);
                    match made {
                        Ok((channel, phone)) => talk(channel, phone, &shared).await,
                        Err(_) => {
                            lock(&shared.tried).insert(attempt, Instant::now());
                        }
                    }
                });
            }
        }
        let _ = timeout(LOOK_EVERY, shared.look.notified()).await;
    }
}

/// The current code's secret, if there is one.
fn secret(shared: &Shared) -> Option<Vec<u8>> {
    let mut code = lock(&shared.code);
    if code.as_ref().is_some_and(|c| c.until <= Instant::now()) {
        *code = None;
    }
    code.as_ref().map(|c| c.secret.clone())
}

/// Uses the code up, if this is its secret: in one step, so it can only ever let one phone in. Compared without
/// stopping at the first difference.
fn use_secret(shared: &Shared, given: &str) -> bool {
    let given = URL_SAFE_NO_PAD.decode(given).unwrap_or_default();
    let mut code = lock(&shared.code);
    let good = code.as_ref().is_some_and(|c| {
        c.until > Instant::now() && c.secret.len() == given.len() && c.secret.iter().zip(&given).fold(0, |d, (a, b)| d | (a ^ b)) == 0
    });
    if good {
        *code = None;
    }
    good
}

fn tidy_name(message: &Value) -> String {
    let name: String = message["name"].as_str().unwrap_or_default().chars().filter(|c| !c.is_control()).take(60).collect();
    if name.trim().is_empty() { "Phone".into() } else { name }
}

async fn pair_over_wifi(shared: &Shared, place: SocketAddr) -> io::Result<(Channel, Phone)> {
    pair(shared, Wire::dial(place, Mode::Pair, Way::Wifi).await?).await
}

async fn pair(shared: &Shared, wire: Wire) -> io::Result<(Channel, Phone)> {
    let answer = json!({ "name": shared.name });
    let check = |said: &Value| said["version"] == PROTOCOL_VERSION && use_secret(shared, said["secret"].as_str().unwrap_or_default());
    let (mut channel, key, said) = Channel::pair(wire, &shared.identity.private, check, &answer).await?;
    // Saved only once the phone has shown it finished too, so neither is left paired with a stranger to it.
    match timeout(Duration::from_secs(8), channel.receive()).await?? {
        Heard::Message(message) if message["t"] == "paired" => {}
        _ => return Err(bad("not paired")),
    }
    let phone = Phone { id: id_of(&key), name: tidy_name(&said), key };
    lock(&shared.phones).put(phone.clone())?;
    let _ = shared.events.send(DeskEvent::Paired { phone: phone.id.clone(), name: phone.name.clone() });
    Ok((channel, phone))
}

pub(crate) fn known(shared: &Shared, id: &str) -> io::Result<Phone> {
    lock(&shared.phones).list.iter().find(|p| p.id == id).cloned().ok_or_else(|| io::ErrorKind::NotFound.into())
}

async fn reconnect(shared: &Shared, place: SocketAddr, id: &str) -> io::Result<(Channel, Phone)> {
    let phone = known(shared, id)?;
    let wire = Wire::dial(place, Mode::Session, Way::Wifi).await?;
    shared.still_better(id, Way::Wifi)?;
    let channel = Channel::session(wire, &shared.identity.private, &phone.key).await?;
    Ok((channel, phone))
}

/// Until either side hangs up.
pub(crate) async fn talk(mut channel: Channel, phone: Phone, shared: &Shared) {
    let (send, mut outgoing) = mpsc::unbounded_channel::<Out>();
    let (number, way) = (shared.made.fetch_add(1, Ordering::Relaxed), channel.way());
    let moved;
    {
        let phones = lock(&shared.phones);
        let mut links = lock(&shared.links);
        // Unpaired while connecting, or already connected another way (a phone can have two addresses). A better way takes over from
        // a worse one, which ends by itself now nobody can send on it.
        let before = links.get(&phone.id);
        if !phones.list.iter().any(|p| p.id == phone.id) || before.is_some_and(|before| before.way >= way && !(before.way == Way::Direct && way == Way::Bluetooth && shared.direct.is_leaving(&phone.id))) {
            return;
        }
        moved = before.is_some();
        if moved {
            shared.asks.gone(&phone.id);
            shared.transfers.gone(&phone.id);
        }
        if way == Way::Direct {
            shared.direct.count(&phone.id, channel.moved());
        }
        links.insert(phone.id.clone(), Link { number, way, asked: Instant::now(), send });
        let _ = shared.events.send(DeskEvent::Connected { phone: phone.id.clone(), name: phone.name.clone() });
    }
    shared.diary.note(format!("{way:?}: connected"));
    let began = Instant::now();

    let silence = if way.is_fast() { SILENCE } else { SLOW_SILENCE };
    let mut ping = tokio::time::interval(if way == Way::Direct { PING_DIRECT_EVERY } else { PING_EVERY });
    // The same since the phone's screen last went on or off.
    let (mut lately, mut lately_pongs) = (Duration::ZERO, 0u32);
    // How long the phone takes to answer a ping: the quickest, all of them together, and how many.
    let (mut pinged, mut quickest, mut waited, mut pongs) = (Instant::now(), Duration::MAX, Duration::ZERO, 0u32);
    let mut tally = Tally::default();
    let count = channel.moved();
    let mut counted = 0;
    // A phone says everything as it connects, and again whenever a window asks. Over Bluetooth that takes a while, so what's on its way
    // already isn't asked for again: each time begins with `hello`. One that only changed ways says nothing by itself.
    let mut coming = !way.is_fast() && !moved;
    let mut ask_again: Option<tokio::time::Instant> = None;
    let why = loop {
        tokio::select! {
            _ = tokio::time::sleep_until(ask_again.unwrap_or_else(tokio::time::Instant::now)), if ask_again.is_some() => {
                ask_again = None;
                if !matches!(timeout(SLOW_SILENCE, channel.send(&json!({ "t": "refresh" }))).await, Ok(Ok(()))) { break "a message didn’t go out" }
            }
            message = outgoing.recv() => match message {
                Some(Out::Message(message)) if coming && message["t"] == "refresh" => {
                    ask_again.get_or_insert_with(|| tokio::time::Instant::now() + GREETS_WITHIN);
                }
                Some(Out::Message(message)) => {
                    if !way.is_fast() {
                        tally.asked(&message);
                        coming |= message["t"] == "refresh";
                    }
                    if !matches!(timeout(SLOW_SILENCE, channel.send(&message)).await, Ok(Ok(()))) { break "a message didn’t go out" }
                }
                Some(Out::Piece(id, bytes)) => if !matches!(timeout(SLOW_SILENCE, channel.send_piece(id, &bytes)).await, Ok(Ok(()))) { break "part of a file didn’t go out" },
                None => break "let go of here",
            },
            _ = ping.tick() => {
                if channel.quiet_for() > silence {
                    break "the phone went quiet";
                }
                pinged = Instant::now();
                if !matches!(timeout(silence, channel.send(&json!({ "t": "ping" }))).await, Ok(Ok(()))) { break "a ping didn’t go out" }
            }
            message = channel.receive() => {
                let message = match message {
                    Ok(message) => message,
                    Err(e) if e.kind() == io::ErrorKind::InvalidData => {
                        shared.diary.note(format!("{way:?}: {e}"));
                        break "what the phone sent got mixed up on the way";
                    }
                    Err(_) => break "the phone hung up, or the line went",
                };
                if matches!(&message, Heard::Message(message) if message["t"] == "reply") {
                    if let Some(link) = lock(&shared.links).get_mut(&phone.id) {
                        link.asked = Instant::now();
                    }
                }
                let mut message = match message {
                    Heard::Message(message) => message,
                    Heard::Piece(id, bytes) => {
                        shared.transfers.piece(&phone.id, id, bytes);
                        continue;
                    }
                    Heard::Missing(gaps) => {
                        if !matches!(timeout(SLOW_SILENCE, channel.send(&json!({ "t": "again", "gaps": gaps }))).await, Ok(Ok(()))) { break "a message didn’t go out" }
                        continue;
                    }
                };
                if !way.is_fast() {
                    let came = count.came.load(Ordering::Relaxed);
                    tally.heard(&message, came - counted);
                    counted = came;
                    if message["t"] == "hello" {
                        (coming, ask_again) = (false, None);
                    }
                }
                if shared.asks.heard(&phone.id, &mut message) {
                    continue;
                }
                match message["t"].as_str() {
                    Some("pong") => {
                        let took = pinged.elapsed();
                        (quickest, waited, pongs) = (quickest.min(took), waited + took, pongs + 1);
                        (lately, lately_pongs) = (lately + took, lately_pongs + 1);
                    }
                    None => shared.diary.note(format!("{way:?}: a message couldn’t be read")),
                    // It's still listened for: this may have changed by the time that matters.
                    Some("nearby") => shared.nearby.heard(&phone.id, &message),
                    Some("direct") => {
                        if way == Way::Direct && lately_pongs > 0 && message["step"].as_str().is_some_and(|step| step.starts_with("the screen")) {
                            shared.diary.note(format!("Direct: up to now the phone answered in {} ms on average", (lately / lately_pongs).as_millis()));
                            (lately, lately_pongs) = (Duration::ZERO, 0);
                        }
                        let could = shared.direct.is_able(&phone.id);
                        shared.direct.heard(&phone.id, &message, &shared.diary);
                        // So the window looks at the phones again.
                        if could != shared.direct.is_able(&phone.id) {
                            let _ = shared.events.send(DeskEvent::Able { phone: phone.id.clone() });
                        }
                    }
                    Some("adb") => shared.direct.heard_adb(&phone.id, &message),
                    _ if shared.transfers.heard(&phone.id, &message) => {}
                    Some("unpair") => {
                        let _ = lock(&shared.phones).remove(&phone.id);
                        let _ = shared.events.send(DeskEvent::Unpaired { phone: phone.id.clone() });
                        break "unpaired";
                    }
                    // Where to find it on the network.
                    Some("wifi") => {
                        let place = message["address"].as_str().and_then(|a| a.parse().ok());
                        if let Some(place) = place.filter(is_at_home) {
                            lock(&shared.found).insert(format!("told by {}", phone.id), vec![place]);
                            lock(&shared.tried).retain(|(at, _), _| *at != place);
                            shared.look.notify_one();
                        }
                    }
                    Some(_) => { let _ = shared.events.send(DeskEvent::Message { phone: phone.id.clone(), message }); }
                }
            }
        }
    };
    shared.diary.note(format!("{way:?}: ended after {} s, {why}", began.elapsed().as_secs()));
    if pongs > 0 {
        shared.diary.note(format!("{way:?}: the phone answered in {} ms at best, {} ms on average", quickest.as_millis(), (waited / pongs).as_millis()));
    }
    if !way.is_fast() {
        let (came, said) = (count.came.load(Ordering::Relaxed) / 1000, count.said.load(Ordering::Relaxed) / 1000);
        let unfinished = count.came.load(Ordering::Relaxed).saturating_sub(counted) / 1000;
        if unfinished > 0 {
            shared.diary.note(format!("{way:?}: {unfinished} KB of that was a message that wasn’t finished"));
        }
        shared.diary.note(format!("{way:?}: the phone sent {came} KB, which was {said} KB before it was packed. Mostly {}", tally.most()));
    }
    let odd = channel.odd();
    if odd != Odd::default() {
        shared.diary.note(format!("{way:?}: of its pieces, {} came early, {} came twice and {} had to be asked for", odd.early, odd.twice, odd.asked));
    }
    channel.close().await;
    // Moving to a better way, the phone ends this one a moment before the other is ready: that isn't it being gone.
    tokio::time::sleep(MOVING).await;
    let between = way == Way::Bluetooth && shared.direct.is_opening(&phone.id);
    let replaced = {
        let mut links = lock(&shared.links);
        let replaced = links.get(&phone.id).is_some_and(|now| now.number != number);
        // Gone already if it was unpaired here.
        if !replaced && links.remove(&phone.id).is_some() {
            if between {
                shared.direct.begin_between(&phone.id);
            } else {
            let _ = shared.events.send(DeskEvent::Disconnected { phone: phone.id.clone() });
            }
        }
        replaced
    };
    if !replaced {
        shared.transfers.gone(&phone.id);
        shared.asks.gone(&phone.id);
    }
    // It may be right back (its WiFi blinked, say), or there another way: the next best is tried at once.
    lock(&shared.tried).retain(|(_, id), _| *id != phone.id);
    shared.look.notify_one();
    shared.nearby.look.notify_one();
    if between && !replaced {
        direct::wait_between(shared, &phone.id).await;
    }
}

/// On a network of your own. A phone has no business sending this computer anywhere else.
pub(crate) fn is_at_home(place: &SocketAddr) -> bool {
    matches!(place.ip(), IpAddr::V4(ip) if ip.is_private() || ip.is_link_local() || ip.is_loopback())
}
