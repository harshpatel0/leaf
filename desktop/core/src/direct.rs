//! WiFi Direct: a network this computer makes for a phone alone, beside its own WiFi, for photos, files and the phone's screen while
//! there's no WiFi between them. It's hard on the phone's battery, so it's only there while something needs it: the window says when
//! (ui/link/direct.ts). Bluetooth arranges it, and takes over again before it closes. The other half is DeskDirect.kt in modules/desk-module.

use std::{
    collections::{HashMap, HashSet},
    io,
    net::{IpAddr, Ipv4Addr, SocketAddr},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use serde::Serialize;
use serde_json::{json, Value};
use tokio::{
    sync::{mpsc, watch},
    time::{sleep, timeout},
};

use crate::{
    channel::{Channel, Mode, Way, Wire},
    desk::{is_at_home, known, lock, talk, DeskEvent, Shared},
    phones::Phone,
};

/// For the phone to find the network, join it and say where it is there. It gives up a little sooner itself.
const JOIN: Duration = Duration::from_secs(45);
/// For Leaf to answer there after that.
const REACH: Duration = Duration::from_secs(15);
/// For Bluetooth to be back before it closes.
const BACK: Duration = Duration::from_secs(25);
const LOOK: Duration = Duration::from_millis(300);

/// This computer's WiFi, as far as making a network for a phone goes. Everything here may block.
pub trait Radio: Send + Sync {
    /// Why it can't, in words for a person.
    fn unable(&self) -> Option<String>;
    /// Makes one. It closes when what this gives is dropped. Fails with words for a person.
    fn host(&self, name: &str, password: &str) -> io::Result<Box<dyn Hosted>>;
}

pub trait Hosted: Send + Sync {}

/// Where LeafDesk can't do it.
pub struct NoRadio(pub &'static str);

impl Radio for NoRadio {
    fn unable(&self) -> Option<String> {
        Some(self.0.into())
    }
    fn host(&self, _: &str, _: &str) -> io::Result<Box<dyn Hosted>> {
        Err(io::Error::other(self.0))
    }
}

/// `DeskDirect` in ui/link/host.ts.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum DirectState {
    Opening,
    On,
    Closing,
    Off,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Wish {
    Open,
    Close,
}

/// Where the phone is on it, or why it isn't.
type Answer = Result<SocketAddr, String>;

struct Open {
    wish: watch::Sender<Wish>,
    answers: mpsc::UnboundedSender<Answer>,
}

pub(crate) struct Direct {
    radio: Arc<dyn Radio>,
    /// By phone, from when it's asked for until it has closed.
    open: Mutex<HashMap<String, Open>>,
    /// Phones that have said they can.
    able: Mutex<HashSet<String>>,
    /// Where each phone's debugging answers on its network, for its screen.
    adb: Mutex<HashMap<String, SocketAddr>>,
}

impl Direct {
    pub fn new(radio: Arc<dyn Radio>) -> Self {
        Self { radio, open: Mutex::default(), able: Mutex::default(), adb: Mutex::default() }
    }

    /// Both ends can, and may.
    pub fn is_able(&self, phone: &str) -> bool {
        lock(&self.able).contains(phone)
    }

    pub fn unable(&self) -> Option<String> {
        self.radio.unable()
    }

    /// It's about to close, so Bluetooth may take over from it.
    pub fn is_leaving(&self, phone: &str) -> bool {
        lock(&self.open).get(phone).is_some_and(|open| *open.wish.borrow() == Wish::Close)
    }

    pub fn places(&self) -> Vec<SocketAddr> {
        lock(&self.adb).values().copied().collect()
    }

    /// `{"t":"direct", …}` from a phone.
    pub fn heard(&self, phone: &str, said: &Value) {
        if let Some(can) = said["can"].as_bool() {
            let mut able = lock(&self.able);
            if can { able.insert(phone.into()) } else { able.remove(phone) };
        }
        let answer = if let Some(address) = said["address"].as_str() {
            address.parse().ok().filter(is_at_home).ok_or_else(|| "Your phone’s answer made no sense".into())
        } else if let Some(why) = said["why"].as_str() {
            Err(in_words(why))
        } else {
            return;
        };
        if let Some(open) = lock(&self.open).get(phone) {
            let _ = open.answers.send(answer);
        }
    }

    /// `{"t":"adb","address":…}`: its debugging answers there too.
    pub fn heard_adb(&self, phone: &str, said: &Value) {
        let place = said["address"].as_str().and_then(|a| a.parse().ok()).filter(is_at_home);
        if let (Some(place), true) = (place, lock(&self.open).contains_key(phone)) {
            lock(&self.adb).insert(phone.into(), place);
        }
    }
}

fn in_words(why: &str) -> String {
    match why {
        "wifi" => "Turn on WiFi on your phone. It doesn’t have to join a network",
        "permission" => "Leaf needs your OK first. Open Leaf’s settings on your phone, then LeafDesk, and allow WiFi Direct",
        "off" => "WiFi Direct is switched off on your phone, in Leaf’s settings under LeafDesk",
        "busy" => "Your phone is using WiFi Direct for something else. Try again in a moment",
        "reach" => "Your phone couldn’t join this computer over WiFi Direct. Bring them closer together and try again",
        "unable" => "Your phone can’t do WiFi Direct",
        _ => "Your phone couldn’t start WiFi Direct",
    }
    .into()
}

fn tell(shared: &Shared, phone: &str, state: DirectState, why: Option<String>) {
    let _ = shared.events.send(DeskEvent::Direct { phone: phone.into(), state, why });
}

fn way(shared: &Shared, phone: &str) -> Option<Way> {
    lock(&shared.links).get(phone).map(|link| link.way)
}

/// Opens it, or closes it. Saying the same again does nothing.
pub(crate) fn set(shared: &Arc<Shared>, phone: &str, on: bool) {
    let mut all = lock(&shared.direct.open);
    if let Some(open) = all.get(phone) {
        // Opening again what's closing would tangle the two: the window asks again once it has closed.
        if !on {
            open.wish.send_replace(Wish::Close);
        }
        return;
    }
    if !on {
        return;
    }
    let (wish, wished) = watch::channel(Wish::Open);
    let (answers, answered) = mpsc::unbounded_channel();
    all.insert(phone.into(), Open { wish, answers });
    drop(all);
    let (shared, phone) = (shared.clone(), phone.to_string());
    tokio::spawn(async move {
        tell(&shared, &phone, DirectState::Opening, None);
        let why = run(&shared, &phone, wished, answered).await.err();
        lock(&shared.direct.adb).remove(&phone);
        lock(&shared.direct.open).remove(&phone);
        tell(&shared, &phone, DirectState::Off, why);
        shared.nearby.look.notify_one();
    });
}

/// From asking for it until it has closed.
async fn run(shared: &Arc<Shared>, phone: &str, mut wish: watch::Receiver<Wish>, mut answers: mpsc::UnboundedReceiver<Answer>) -> Result<(), String> {
    let opened = tokio::select! {
        opened = open(shared, phone, &mut answers) => opened,
        // You changed your mind.
        _ = wish.wait_for(|wish| *wish == Wish::Close) => {
            say(shared, phone, json!({ "t": "direct", "on": false }));
            return Ok(());
        }
    };
    let hosted = opened.inspect_err(|_| {
        say(shared, phone, json!({ "t": "direct", "on": false }));
    })?;
    tell(shared, phone, DirectState::On, None);

    // Until it isn't needed, has gone, or a better way has taken over.
    loop {
        tokio::select! {
            _ = wish.wait_for(|wish| *wish == Wish::Close) => break,
            _ = sleep(LOOK) => if way(shared, phone) != Some(Way::Direct) { break },
        }
    }
    tell(shared, phone, DirectState::Closing, None);
    if let Some(open) = lock(&shared.direct.open).get(phone) {
        open.wish.send_replace(Wish::Close);
    }
    if way(shared, phone) == Some(Way::Direct) {
        // Bluetooth first, so there's no gap.
        shared.nearby.look.notify_one();
        let until = Instant::now() + BACK;
        while way(shared, phone) == Some(Way::Direct) && Instant::now() < until {
            sleep(LOOK).await;
        }
    }
    say(shared, phone, json!({ "t": "direct", "on": false }));
    // For that to go out, if it's still the only way.
    if way(shared, phone) == Some(Way::Direct) {
        sleep(Duration::from_secs(1)).await;
    }
    let _ = tokio::task::spawn_blocking(move || drop(hosted)).await;
    Ok(())
}

async fn open(shared: &Arc<Shared>, phone: &str, answers: &mut mpsc::UnboundedReceiver<Answer>) -> Result<Box<dyn Hosted>, String> {
    let paired = known(shared, phone).map_err(|_| "That phone isn’t paired")?;
    // New each time, and only ever sent to the phone, encrypted.
    let (name, password) = (format!("DIRECT-{}-LeafDesk", letters(2)?), letters(24)?);
    let (radio, its_name, its_password) = (shared.direct.radio.clone(), name.clone(), password.clone());
    let hosted = tokio::task::spawn_blocking(move || radio.host(&its_name, &its_password)).await.map_err(|e| e.to_string())?.map_err(|e| e.to_string())?;
    if !say(shared, phone, json!({ "t": "direct", "on": true, "name": name, "password": password })) {
        return Err("Your phone isn’t connected".into());
    }
    let address = match timeout(JOIN, answers.recv()).await {
        Ok(Some(answer)) => answer?,
        _ => return Err("Your phone didn’t answer".into()),
    };
    let until = Instant::now() + REACH;
    while Instant::now() < until {
        // What's better may have got there first.
        if way(shared, phone).is_some_and(|now| now > Way::Direct) {
            return Err("Your phone is on a better connection now".into());
        }
        if let Ok(Ok(channel)) = timeout(Duration::from_secs(8), reach(shared, &paired, address)).await {
            let (all, paired) = (shared.clone(), paired.clone());
            tokio::spawn(async move { talk(channel, paired, &all).await });
            for _ in 0..20 {
                if way(shared, phone) == Some(Way::Direct) {
                    return Ok(hosted);
                }
                sleep(Duration::from_millis(50)).await;
            }
        }
        sleep(LOOK).await;
    }
    Err(in_words("reach"))
}

async fn reach(shared: &Shared, phone: &Phone, address: SocketAddr) -> io::Result<Channel> {
    let wire = Wire::dial_from(beside(address), address, Mode::Session, Way::Direct).await?;
    shared.still_better(&phone.id, Way::Direct)?;
    Channel::session(wire, &shared.identity.private, &phone.key).await
}

/// This computer's own address on the network that one's on. Calling from there keeps it off any other, a VPN's too.
fn beside(address: SocketAddr) -> Option<Ipv4Addr> {
    let IpAddr::V4(there) = address.ip() else { return None };
    let same = |ip: Ipv4Addr, mask: Ipv4Addr| u32::from(ip) & u32::from(mask) == u32::from(there) & u32::from(mask);
    if_addrs::get_if_addrs().ok()?.into_iter().find_map(|one| match one.addr {
        if_addrs::IfAddr::V4(here) if here.ip != there && !here.netmask.is_unspecified() && same(here.ip, here.netmask) => Some(here.ip),
        _ => None,
    })
}

/// Random ones, and numbers.
fn letters(count: usize) -> Result<String, String> {
    const ALL: &[u8; 62] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    let mut made = String::new();
    while made.len() < count {
        let mut bytes = [0; 32];
        getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
        // Any above would make some more likely than others.
        made.extend(bytes.iter().filter(|b| **b < 248).map(|b| char::from(ALL[usize::from(*b) % 62])).take(count - made.len()));
    }
    Ok(made)
}

fn say(shared: &Shared, phone: &str, message: Value) -> bool {
    lock(&shared.links).get(phone).is_some_and(|link| link.say(message))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn makes_names_and_passwords() {
        let made = letters(24).unwrap();
        assert!(made.len() == 24 && made.chars().all(|c| c.is_ascii_alphanumeric()));
        assert_ne!(made, letters(24).unwrap());
    }

    /// A phone has no business sending this computer anywhere but to itself.
    #[test]
    fn only_goes_to_an_address_nearby() {
        let direct = Direct::new(Arc::new(NoRadio("Not here")));
        let (answers, mut answered) = mpsc::unbounded_channel();
        lock(&direct.open).insert("a".into(), Open { wish: watch::channel(Wish::Open).0, answers });
        for (address, good) in [("192.168.137.20:40123", true), ("169.254.3.4:40123", true), ("8.8.8.8:80", false), ("nowhere", false)] {
            direct.heard("a", &json!({ "t": "direct", "address": address }));
            assert_eq!(answered.try_recv().unwrap().is_ok(), good, "{address}");
        }
    }

    #[test]
    fn remembers_who_can() {
        let direct = Direct::new(Arc::new(NoRadio("Not here")));
        direct.heard("a", &json!({ "t": "direct", "can": true }));
        assert!(direct.is_able("a") && !direct.is_able("b"));
        direct.heard("a", &json!({ "t": "direct", "can": false }));
        assert!(!direct.is_able("a"));
    }

    use std::sync::atomic::{AtomicU32, Ordering};

    use crate::{channel::{new_keypair, Heard}, desk::Desk, phones::{id_of, Identity}, stream::Pieces};

    /// Counts the networks that are open.
    #[derive(Default)]
    struct Pretend(Arc<AtomicU32>);
    struct Net(Arc<AtomicU32>);
    impl Hosted for Net {}
    impl Drop for Net {
        fn drop(&mut self) {
            self.0.fetch_sub(1, Ordering::SeqCst);
        }
    }
    impl Radio for Pretend {
        fn unable(&self) -> Option<String> {
            None
        }
        fn host(&self, name: &str, password: &str) -> io::Result<Box<dyn Hosted>> {
            assert!(name.starts_with("DIRECT-") && name.len() <= 32 && password.len() == 24);
            self.0.fetch_add(1, Ordering::SeqCst);
            Ok(Box::new(Net(self.0.clone())))
        }
    }

    /// Connects them as Bluetooth would. Gives the phone's end.
    async fn by_bluetooth(desk: &Desk, phone: &Phone, key: &[u8]) -> Channel {
        let ((a, b), (c, d)) = (mpsc::channel(4096), mpsc::channel(4096));
        let (ours, its) = (Wire::Pieces(Pieces::new(a, d, 500)), Wire::Pieces(Pieces::new(c, b, 500)));
        let (here, there) = tokio::join!(Channel::session(ours, &desk.shared.identity.private, &phone.key), Channel::answer(its, key));
        let (shared, phone) = (desk.shared.clone(), phone.clone());
        tokio::spawn(async move { talk(here.unwrap(), phone, &shared).await });
        there.unwrap()
    }

    async fn told(channel: &mut Channel, on: bool) -> Value {
        loop {
            match channel.receive().await.unwrap() {
                Heard::Message(said) if said["t"] == "direct" && said["on"] == on => return said,
                _ => {}
            }
        }
    }

    struct Set {
        desk: Desk,
        events: mpsc::UnboundedReceiver<DeskEvent>,
        nets: Arc<AtomicU32>,
        phone: Phone,
        key: Vec<u8>,
        _folder: tempfile::TempDir,
    }

    fn set_up() -> Set {
        let folder = tempfile::tempdir().unwrap();
        let nets = Arc::<AtomicU32>::default();
        let (desk, events) = Desk::start(Identity::create().unwrap(), folder.path(), "PC".into(), Arc::new(Pretend(nets.clone()))).unwrap();
        let keys = new_keypair().unwrap();
        let phone = Phone { id: id_of(&keys.public), name: "Phone".into(), key: keys.public };
        lock(&desk.shared.phones).put(phone.clone()).unwrap();
        Set { desk, events, nets, phone, key: keys.private, _folder: folder }
    }

    async fn until(events: &mut mpsc::UnboundedReceiver<DeskEvent>, wanted: DirectState) -> Option<String> {
        loop {
            match timeout(Duration::from_secs(10), events.recv()).await.unwrap().unwrap() {
                DeskEvent::Direct { state, why, .. } if state == wanted => return why,
                DeskEvent::Disconnected { .. } => panic!("there was a gap"),
                _ => {}
            }
        }
    }

    #[tokio::test]
    async fn opens_closes_and_goes_back_without_a_gap() {
        let Set { desk, mut events, nets, phone, key, _folder } = set_up();
        let mut bluetooth = by_bluetooth(&desk, &phone, &key).await;
        bluetooth.send(&json!({ "t": "direct", "can": true })).await.unwrap();
        while !desk.phones()[0].direct {
            sleep(Duration::from_millis(10)).await;
        }
        assert_eq!(desk.phones()[0].way, Some(Way::Bluetooth));

        desk.use_direct(&phone.id, true);
        until(&mut events, DirectState::Opening).await;
        told(&mut bluetooth, true).await;
        let server = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        bluetooth.send(&json!({ "t": "direct", "address": server.local_addr().unwrap().to_string() })).await.unwrap();
        let socket = tokio_tungstenite::accept_async(server.accept().await.unwrap().0).await.unwrap();
        let mut direct = Channel::answer(Wire::Socket(Box::new(socket), Way::Direct), &key).await.unwrap();
        // As DeskCallers does.
        drop(bluetooth);
        until(&mut events, DirectState::On).await;
        let now = &desk.phones()[0];
        assert!(now.fast && now.way == Some(Way::Direct));
        assert_eq!(nets.load(Ordering::SeqCst), 1);

        // Bluetooth may only take over once it's to close.
        assert!(desk.shared.still_better(&phone.id, Way::Bluetooth).is_err());
        desk.use_direct(&phone.id, false);
        until(&mut events, DirectState::Closing).await;
        assert!(desk.shared.still_better(&phone.id, Way::Bluetooth).is_ok());
        let mut bluetooth = by_bluetooth(&desk, &phone, &key).await;
        // The phone lets go of the old one.
        tokio::spawn(async move { while direct.receive().await.is_ok() {} });
        told(&mut bluetooth, false).await;
        assert_eq!(until(&mut events, DirectState::Off).await, None);
        assert_eq!(desk.phones()[0].way, Some(Way::Bluetooth));
        assert_eq!(nets.load(Ordering::SeqCst), 0);
        // And it can be opened again.
        desk.use_direct(&phone.id, true);
        told(&mut bluetooth, true).await;
    }

    #[tokio::test]
    async fn says_why_not_and_stays_on_bluetooth() {
        let Set { desk, mut events, nets, phone, key, _folder } = set_up();
        let mut bluetooth = by_bluetooth(&desk, &phone, &key).await;
        while desk.phones()[0].way.is_none() {
            sleep(Duration::from_millis(10)).await;
        }
        desk.use_direct(&phone.id, true);
        told(&mut bluetooth, true).await;
        bluetooth.send(&json!({ "t": "direct", "why": "wifi" })).await.unwrap();
        assert!(until(&mut events, DirectState::Off).await.unwrap().contains("Turn on WiFi"));
        assert_eq!(desk.phones()[0].way, Some(Way::Bluetooth));
        assert_eq!(nets.load(Ordering::SeqCst), 0);
    }

    #[tokio::test]
    async fn can_be_called_off() {
        let Set { desk, mut events, nets, phone, key, _folder } = set_up();
        let mut bluetooth = by_bluetooth(&desk, &phone, &key).await;
        while desk.phones()[0].way.is_none() {
            sleep(Duration::from_millis(10)).await;
        }
        desk.use_direct(&phone.id, true);
        told(&mut bluetooth, true).await;
        desk.use_direct(&phone.id, false);
        told(&mut bluetooth, false).await;
        assert_eq!(until(&mut events, DirectState::Off).await, None);
        assert_eq!(nets.load(Ordering::SeqCst), 0);
    }
}
