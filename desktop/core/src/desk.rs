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
    channel::{bad, Channel, Heard, Mode, Wire},
    nearby,
    phones::{id_of, Identity, Phone, Phones},
    transfers::{Out, Transfer, Transfers},
    PROTOCOL_VERSION,
};

const SERVICE: &str = "_leafdesk._tcp.local.";
const PAIRING_LASTS: Duration = Duration::from_secs(5 * 60);
/// How often to look over what's been found again. Finding something new is acted on at once.
const LOOK_EVERY: Duration = Duration::from_secs(3);
/// Before trying a phone that didn't answer to us again at the same place.
const TRY_AGAIN: Duration = Duration::from_secs(20);
const PING_EVERY: Duration = Duration::from_secs(20);
/// Two pings without a word, and it has gone: turning WiFi off says nothing. The sooner that's noticed, the sooner Bluetooth takes over.
const SILENCE: Duration = Duration::from_secs(35);
/// Over Bluetooth, where one long message can take a while. Hanging up is something Bluetooth does say. Also for sending, either way.
const SLOW_SILENCE: Duration = Duration::from_secs(60);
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
}

struct Code {
    secret: Vec<u8>,
    until: Instant,
}

/// The way to a phone that's connected.
pub(crate) struct Link {
    /// Tells it from another to the same phone, before or after.
    number: u64,
    fast: bool,
    send: mpsc::UnboundedSender<Out>,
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
    /// Whether there's a phone to listen for over Bluetooth may have changed.
    pub nearby: Notify,
    events: mpsc::UnboundedSender<DeskEvent>,
}

/// Keeps this computer connected to its phones, whenever they're serving. It never listens for connections itself.
#[derive(Clone)]
pub struct Desk {
    shared: Arc<Shared>,
}

/// A panic elsewhere while holding a lock leaves nothing half-written here, so carry on.
pub(crate) fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

/// In the "trying" and "tried" lists, for pairing.
const NEW_PHONE: &str = "";

impl Desk {
    /// Must be called on a tokio runtime, and lasts as long as that does.
    pub fn start(identity: Identity, folder: &Path, name: String) -> io::Result<(Self, mpsc::UnboundedReceiver<DeskEvent>)> {
        let (events, received) = mpsc::unbounded_channel();
        let tell = events.clone();
        let transfers = Transfers::new(move |file| {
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
            nearby: Notify::new(),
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
            let link = links.get(&p.id);
            PhoneState { connected: link.is_some(), fast: link.is_some_and(|l| l.fast), id: p.id, name: p.name }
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

    /// Phones that would be better off on a cable: not connected, or only over Bluetooth.
    pub fn wanting(&self) -> Vec<String> {
        self.phones().into_iter().filter(|phone| !phone.fast).map(|phone| phone.id).collect()
    }

    /// Something has answered by cable. If it's that phone, they're connected from here on.
    pub async fn by_cable(&self, stream: TcpStream, id: &str) -> io::Result<()> {
        let phone = known(&self.shared, id)?;
        let channel = Channel::session(Wire::cable(stream), &self.shared.identity.private, &phone.key).await?;
        let shared = self.shared.clone();
        tokio::spawn(async move { talk(channel, phone, &shared).await });
        Ok(())
    }

    /// False when that phone isn't connected.
    pub fn send(&self, phone: &str, message: Value) -> bool {
        lock(&self.shared.links).get(phone).is_some_and(|link| link.send.send(Out::Message(message)).is_ok())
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
            let links = lock(&shared.links);
            phones.list.iter().map(|p| p.id.clone()).filter(|id| !links.get(id).is_some_and(|l| l.fast)).collect()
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
                    let made = if attempt.1 == NEW_PHONE { pair(&shared, place).await } else { reconnect(&shared, place, &attempt.1).await };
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

async fn pair(shared: &Shared, place: SocketAddr) -> io::Result<(Channel, Phone)> {
    let answer = json!({ "name": shared.name });
    let check = |said: &Value| said["version"] == PROTOCOL_VERSION && use_secret(shared, said["secret"].as_str().unwrap_or_default());
    let (mut channel, key, said) = Channel::pair(Wire::dial(place, Mode::Pair).await?, &shared.identity.private, check, &answer).await?;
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

fn known(shared: &Shared, id: &str) -> io::Result<Phone> {
    lock(&shared.phones).list.iter().find(|p| p.id == id).cloned().ok_or_else(|| io::ErrorKind::NotFound.into())
}

async fn reconnect(shared: &Shared, place: SocketAddr, id: &str) -> io::Result<(Channel, Phone)> {
    let phone = known(shared, id)?;
    let channel = Channel::session(Wire::dial(place, Mode::Session).await?, &shared.identity.private, &phone.key).await?;
    Ok((channel, phone))
}

/// Until either side hangs up.
pub(crate) async fn talk(mut channel: Channel, phone: Phone, shared: &Shared) {
    let (send, mut outgoing) = mpsc::unbounded_channel::<Out>();
    let (number, fast) = (shared.made.fetch_add(1, Ordering::Relaxed), channel.is_fast());
    {
        let phones = lock(&shared.phones);
        let mut links = lock(&shared.links);
        // Unpaired while connecting, or already connected another way (a phone can have two addresses). WiFi takes over from
        // Bluetooth, which ends by itself now nobody can send on it.
        let before = links.get(&phone.id);
        if !phones.list.iter().any(|p| p.id == phone.id) || before.is_some_and(|before| before.fast || !fast) {
            return;
        }
        if before.is_some() {
            shared.asks.gone(&phone.id);
        }
        links.insert(phone.id.clone(), Link { number, fast, send });
        let _ = shared.events.send(DeskEvent::Connected { phone: phone.id.clone(), name: phone.name.clone() });
    }

    let silence = if fast { SILENCE } else { SLOW_SILENCE };
    let mut ping = tokio::time::interval(PING_EVERY);
    let mut heard = Instant::now();
    loop {
        tokio::select! {
            message = outgoing.recv() => match message {
                Some(Out::Message(message)) => if !matches!(timeout(SLOW_SILENCE, channel.send(&message)).await, Ok(Ok(()))) { break },
                Some(Out::Piece(id, bytes)) => if !matches!(timeout(SLOW_SILENCE, channel.send_piece(id, &bytes)).await, Ok(Ok(()))) { break },
                None => break,
            },
            _ = ping.tick() => {
                if heard.elapsed() > silence || !matches!(timeout(silence, channel.send(&json!({ "t": "ping" }))).await, Ok(Ok(()))) { break }
            }
            message = channel.receive() => {
                let Ok(message) = message else { break };
                heard = Instant::now();
                let mut message = match message {
                    Heard::Message(message) => message,
                    Heard::Piece(id, bytes) => {
                        shared.transfers.piece(&phone.id, id, bytes);
                        continue;
                    }
                };
                if shared.asks.heard(&phone.id, &mut message) {
                    continue;
                }
                match message["t"].as_str() {
                    // It says whether Bluetooth is on for it, which may have changed by the time that matters.
                    None | Some("pong" | "nearby") => {}
                    _ if shared.transfers.heard(&phone.id, &message) => {}
                    Some("unpair") => {
                        let _ = lock(&shared.phones).remove(&phone.id);
                        let _ = shared.events.send(DeskEvent::Unpaired { phone: phone.id.clone() });
                        break;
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
    }
    channel.close().await;
    let replaced = {
        let mut links = lock(&shared.links);
        let replaced = links.get(&phone.id).is_some_and(|now| now.number != number);
        // Gone already if it was unpaired here.
        if !replaced && links.remove(&phone.id).is_some() {
            let _ = shared.events.send(DeskEvent::Disconnected { phone: phone.id.clone() });
        }
        replaced
    };
    if !replaced {
        shared.transfers.gone(&phone.id);
        shared.asks.gone(&phone.id);
    }
    // It may be right back (its WiFi blinked, say).
    shared.look.notify_one();
    shared.nearby.notify_one();
}

/// On a network of your own. A phone has no business sending this computer anywhere else.
fn is_at_home(place: &SocketAddr) -> bool {
    matches!(place.ip(), IpAddr::V4(ip) if ip.is_private() || ip.is_link_local() || ip.is_loopback())
}
