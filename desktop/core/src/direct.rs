//! WiFi Direct: a link between this computer and a phone alone, beside the WiFi either is on, for photos, files and the phone's screen while
//! there's no WiFi between them. It's hard on the phone's battery, so it's only there while something needs it: the window says when
//! (ui/link/direct.ts). Bluetooth arranges it, and takes over again before it closes. The other half is DeskDirect.kt in modules/desk-module.

use std::{
    collections::{HashMap, HashSet},
    io,
    net::{IpAddr, Ipv4Addr, SocketAddr},
    sync::{atomic::Ordering, Arc, Mutex},
    time::{Duration, Instant},
};

use serde::Serialize;
use serde_json::{json, Value};
use tokio::{
    sync::{mpsc, watch},
    time::{sleep, timeout},
};

use crate::{
    channel::{Channel, Mode, Moved, Way, Wire},
    desk::{is_at_home, known, lock, talk, DeskEvent, Shared},
    diary::Diary,
    phones::Phone,
};

/// For the phone to find this computer, connect and say where it is. It gives up a little sooner itself.
const JOIN: Duration = Duration::from_secs(160);
/// For Leaf to answer there after that.
const REACH: Duration = Duration::from_secs(15);
/// For Bluetooth to be back before it closes.
const BACK: Duration = Duration::from_secs(25);
const LOOK: Duration = Duration::from_millis(300);
/// For the link to get up to speed, before that's noted.
const SETTLE: Duration = Duration::from_secs(10);
/// How often the window hears how fast things are moving.
const SPEED_EVERY: Duration = Duration::from_secs(1);
/// Where Leaf listens on such a network, if it can (DeskDirect.kt). So it can be called without hearing from it: joining can cost the
/// Bluetooth connection it would have said so over.
const PORT: u16 = 47126;
/// Joining goes better without this computer looking for the phone over Bluetooth. After this long, that may be the only way left.
const ALONE: Duration = Duration::from_secs(15);

/// This computer's WiFi, as far as making a network for a phone goes. Everything here may block.
pub trait Radio: Send + Sync {
    /// Why it can't, in words for a person.
    fn unable(&self) -> Option<String>;
    /// Lets this computer be found, and the phone in. It closes when what this gives is dropped. Fails with words for a person.
    /// `note` is for the diary, so no names.
    fn host(&self, note: Note) -> io::Result<Arc<dyn Hosted>>;
}

pub type Note = Arc<dyn Fn(String) + Send + Sync>;

/// `there`: to the phone.
#[derive(Clone, Copy, Debug)]
pub struct LinkNow {
    /// What the radio could do right now, in megabits a second.
    pub mbps_there: u64,
    pub mbps_back: u64,
    /// Everything it has carried, in bytes: the phone's screen too, which doesn't go through here.
    pub went: u64,
    pub came: u64,
}

pub trait Hosted: Send + Sync {
    /// What this computer goes by on WiFi Direct, for the phone to know it by.
    fn called(&self) -> String;
    /// What the phone goes by there, so nobody else is let in, and whether it wants to run the network itself this time.
    fn expect(&self, _guest: &str, _runs: bool) {}
    /// The phone's try came to nothing, so the next should find it ready afresh. May block.
    fn missed(&self) {}
    /// Whether the phone asked and this computer couldn't let it in, since this was last looked at. It's ready for another try by then.
    fn refused(&self) -> bool {
        false
    }
    /// How this computer says the link is doing. May block.
    fn link(&self) -> Option<LinkNow> {
        None
    }
    /// Where whoever has joined is, if that can be told.
    fn joined(&self) -> Vec<IpAddr> {
        Vec::new()
    }
}

/// Whether to go the other way round after that many tries in a row that came to nothing: with a network that's there already, or one that's
/// made when the phone asks. Some WiFi cards can only be found one way, and which can't be told beforehand. A way that has let a phone in
/// before, or at least hears it, gets a second go.
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn swaps_way(heard: bool, worked: bool, missed: u32) -> bool {
    missed > u32::from(heard || worked)
}

/// Whether two names on WiFi Direct are the same device's: either end may cut one short, or change its case. An empty one could be anyone's.
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn is_same_name(one: &str, other: &str) -> bool {
    let (one, other) = (one.trim().to_lowercase(), other.trim().to_lowercase());
    one.starts_with(&other) || other.starts_with(&one)
}

/// Where LeafDesk can't do it.
pub struct NoRadio(pub &'static str);

impl Radio for NoRadio {
    fn unable(&self) -> Option<String> {
        Some(self.0.into())
    }
    fn host(&self, _: Note) -> io::Result<Arc<dyn Hosted>> {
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

/// From the phone, while it opens.
#[derive(Debug, PartialEq)]
enum Answer {
    /// Where it is on the link.
    At(SocketAddr),
    /// Why it isn't on it.
    Not(String),
    /// What it goes by, and whether it wants to run the network.
    Called(String, bool),
    /// It couldn't find this computer, or get through to it.
    OtherWay,
}

struct Open {
    wish: watch::Sender<Wish>,
    answers: mpsc::UnboundedSender<Answer>,
    /// The phone says it with every answer, so one about an earlier try isn't taken for this one's.
    turn: String,
    /// The phone has got through on it.
    on: bool,
}

pub(crate) struct Direct {
    radio: Arc<dyn Radio>,
    /// By phone, from when it's asked for until it has closed.
    open: Mutex<HashMap<String, Open>>,
    /// Phones that have said they can.
    able: Mutex<HashSet<String>>,
    /// Where each phone's debugging answers on its network, for its screen.
    adb: Mutex<HashMap<String, SocketAddr>>,
    /// What LeafDesk has sent and heard over each.
    moved: Mutex<HashMap<String, Arc<Moved>>>,
    /// Phones that Bluetooth has lost while this opens, and since when.
    between: Mutex<HashMap<String, Instant>>,
}

impl Direct {
    pub fn new(radio: Arc<dyn Radio>) -> Self {
        Self { radio, open: Mutex::default(), able: Mutex::default(), adb: Mutex::default(), moved: Mutex::default(), between: Mutex::default() }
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

    pub fn is_opening(&self, phone: &str) -> bool {
        lock(&self.open).get(phone).is_some_and(|open| !open.on && *open.wish.borrow() == Wish::Open)
    }

    pub fn is_between(&self, phone: &str) -> bool {
        lock(&self.between).contains_key(phone)
    }

    pub fn begin_between(&self, phone: &str) {
        lock(&self.between).insert(phone.into(), Instant::now());
    }

    /// Bluetooth should keep out of the way for now.
    pub fn wants_quiet(&self, phone: &str) -> bool {
        self.is_opening(phone) && lock(&self.between).get(phone).is_some_and(|since| since.elapsed() < ALONE)
    }

    pub fn count(&self, phone: &str, moved: Arc<Moved>) {
        lock(&self.moved).insert(phone.into(), moved);
    }

    pub fn places(&self) -> Vec<SocketAddr> {
        lock(&self.adb).values().copied().collect()
    }

    /// `{"t":"direct", …}` from a phone.
    pub fn heard(&self, phone: &str, said: &Value, diary: &Diary) {
        if let Some(can) = said["can"].as_bool() {
            let mut able = lock(&self.able);
            if can { able.insert(phone.into()) } else { able.remove(phone) };
        }
        // How it's getting on, or more about why not: small numbers and a word of Leaf's own.
        if let Some(step) = said["step"].as_str().filter(|step| step.len() < 40 && step.chars().all(|c| c.is_ascii_alphanumeric() || c == ' ')) {
            diary.note(format!("Direct: the phone says: {step}"));
        }
        let answer = if let Some(address) = said["address"].as_str() {
            address.parse().ok().filter(is_at_home).map_or_else(|| Answer::Not("Your phone’s answer made no sense".into()), Answer::At)
        } else if let Some(why) = said["why"].as_str() {
            Answer::Not(in_words(why))
        } else if let Some(name) = said["called"].as_str() {
            Answer::Called(name.into(), said["runs"] == true)
        } else if said["other"] == true {
            Answer::OtherWay
        } else {
            return;
        };
        if let Some(open) = lock(&self.open).get(phone).filter(|open| said["turn"].as_str().is_none_or(|turn| turn == open.turn)) {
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
        "find" => "Your phone couldn’t find this computer over WiFi Direct. Bring them closer together and try again",
        "reach" => "Your phone found this computer, but couldn’t connect over WiFi Direct. Try again",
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
    let turn = letters(6).unwrap_or_default();
    all.insert(phone.into(), Open { wish, answers, turn: turn.clone(), on: false });
    drop(all);
    let (shared, phone) = (shared.clone(), phone.to_string());
    tokio::spawn(async move {
        shared.diary.note("Direct: opening");
        tell(&shared, &phone, DirectState::Opening, None);
        let why = run(&shared, &phone, &turn, wished, answered).await.err();
        lock(&shared.direct.adb).remove(&phone);
        lock(&shared.direct.moved).remove(&phone);
        lock(&shared.direct.open).remove(&phone);
        shared.diary.note(format!("Direct: off{}", why.as_ref().map(|why| format!(", {why}")).unwrap_or_default()));
        tell(&shared, &phone, DirectState::Off, why);
        shared.nearby.look.notify_one();
    });
}

/// Tells the window how much moved since the last look, when that's something else than it was.
struct Speed {
    at: Instant,
    /// Down and up, in all: by LeafDesk's count, and by the system's.
    ours: (u64, u64),
    all: Option<(u64, u64)>,
    said: Option<(u64, u64)>,
}

impl Speed {
    fn new() -> Self {
        Self { at: Instant::now(), ours: (0, 0), all: None, said: None }
    }

    async fn look(&mut self, shared: &Shared, phone: &str, hosted: &Arc<dyn Hosted>) {
        let asked = hosted.clone();
        let all = tokio::task::spawn_blocking(move || asked.link()).await.ok().flatten().map(|link| (link.came, link.went));
        let ours = lock(&shared.direct.moved).get(phone).map(|moved| (moved.came.load(Ordering::Relaxed), moved.went.load(Ordering::Relaxed))).unwrap_or_default();
        let now = self.since(ours, all, self.at.elapsed());
        self.at = Instant::now();
        if self.said != Some(now) {
            self.said = Some(now);
            let _ = shared.events.send(DeskEvent::DirectSpeed { phone: phone.into(), down: now.0, up: now.1 });
        }
    }

    /// A second's worth. The system sees everything on the link, but not every card's driver counts, so it's whichever saw more.
    fn since(&mut self, ours: (u64, u64), all: Option<(u64, u64)>, took: Duration) -> (u64, u64) {
        let more = |now: (u64, u64), before: (u64, u64)| (now.0.saturating_sub(before.0), now.1.saturating_sub(before.1));
        let mine = more(ours, self.ours);
        let seen = all.zip(self.all).map(|(now, before)| more(now, before)).unwrap_or_default();
        (self.ours, self.all) = (ours, all);
        let each = |bytes: u64| (bytes as f64 / took.as_secs_f64().max(0.1)) as u64;
        (each(mine.0.max(seen.0)), each(mine.1.max(seen.1)))
    }
}

/// From asking for it until it has closed.
async fn run(shared: &Arc<Shared>, phone: &str, turn: &str, mut wish: watch::Receiver<Wish>, mut answers: mpsc::UnboundedReceiver<Answer>) -> Result<(), String> {
    let opened = tokio::select! {
        opened = open(shared, phone, turn, &mut answers) => opened,
        // You changed your mind.
        _ = wish.wait_for(|wish| *wish == Wish::Close) => {
            say(shared, phone, json!({ "t": "direct", "on": false }));
            return Ok(());
        }
    };
    let hosted = opened.inspect_err(|_| {
        say(shared, phone, json!({ "t": "direct", "on": false }));
    })?;
    if let Some(open) = lock(&shared.direct.open).get_mut(phone) {
        open.on = true;
    }
    shared.diary.note("Direct: on");
    tell(shared, phone, DirectState::On, None);

    // It settles once something has been sent, so it's looked at again as it closes.
    let note_speed = |when: &'static str| {
        let (hosted, diary) = (hosted.clone(), shared.diary.clone());
        tokio::task::spawn_blocking(move || {
            if let Some(link) = hosted.link() {
                diary.note(if link.mbps_there + link.mbps_back == 0 {
                    format!("Direct: {when}, Windows doesn’t say how fast the link runs. It counted {} KB there and {} back", link.went / 1000, link.came / 1000)
                } else {
                    format!("Direct: {when}, the link runs at {} Mbps to the phone and {} back", link.mbps_there, link.mbps_back)
                });
            }
        })
    };
    let settled = sleep(SETTLE);
    tokio::pin!(settled);
    let mut noted = false;
    let mut each = tokio::time::interval(SPEED_EVERY);
    each.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    let mut speed = Speed::new();
    // Until it isn't needed, has gone, or a better way has taken over.
    loop {
        let due = tokio::select! {
            _ = wish.wait_for(|wish| *wish == Wish::Close) => break,
            _ = &mut settled, if !noted => {
                noted = true;
                note_speed("a little way in");
                false
            }
            _ = each.tick() => true,
            _ = sleep(LOOK) => if way(shared, phone) != Some(Way::Direct) { break } else { false },
        };
        if due {
            speed.look(shared, phone, &hosted).await;
        }
    }
    let _ = note_speed("at the end").await;
    shared.diary.note("Direct: closing");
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

async fn open(shared: &Arc<Shared>, phone: &str, turn: &str, answers: &mut mpsc::UnboundedReceiver<Answer>) -> Result<Arc<dyn Hosted>, String> {
    let paired = known(shared, phone).map_err(|_| "That phone isn’t paired")?;
    let radio = shared.direct.radio.clone();
    let diary = shared.diary.clone();
    let note: Note = Arc::new(move |what| diary.note(format!("Direct: {what}")));
    let hosted = tokio::task::spawn_blocking(move || radio.host(note)).await.map_err(|e| e.to_string())?.map_err(|e| e.to_string())?;
    if !say(shared, phone, json!({ "t": "direct", "on": true, "turn": turn, "computer": hosted.called(), "mayRun": true })) {
        return Err("Your phone isn’t connected".into());
    }
    // What the phone says, and what this computer can see for itself.
    let (mut told, mut seen) = (None, Vec::new());
    let mut until = Instant::now() + JOIN;
    while Instant::now() < until {
        // What's better may have got there first.
        if way(shared, phone).is_some_and(|now| now > Way::Direct) {
            return Err("Your phone is on a better connection now".into());
        }
        while let Ok(answer) = answers.try_recv() {
            match answer {
                Answer::At(address) => {
                    shared.diary.note("Direct: the phone has joined");
                    told = Some(address);
                    until = Instant::now() + REACH;
                }
                Answer::Not(why) => {
                    shared.diary.note(format!("Direct: the phone couldn’t, {why}"));
                    return Err(why);
                }
                Answer::Called(name, runs) => hosted.expect(&name, runs),
                Answer::OtherWay => {
                    shared.diary.note("Direct: the phone’s try came to nothing");
                    let hosted = hosted.clone();
                    let _ = tokio::task::spawn_blocking(move || hosted.missed()).await;
                }
            }
        }
        if hosted.refused() {
            // It would go on waiting for an answer otherwise.
            say(shared, phone, json!({ "t": "direct", "on": true, "again": true, "turn": turn, "computer": hosted.called() }));
        }
        for ip in hosted.joined() {
            let place = SocketAddr::new(ip, PORT);
            if is_at_home(&place) && !seen.contains(&place) {
                shared.diary.note("Direct: something has joined");
                seen.push(place);
            }
        }
        for &address in told.iter().chain(&seen) {
            let within = Duration::from_secs(if told == Some(address) { 8 } else { 3 });
            match timeout(within, reach(shared, &paired, address)).await {
                Ok(Ok(channel)) => {
                    let (all, paired) = (shared.clone(), paired.clone());
                    tokio::spawn(async move { talk(channel, paired, &all).await });
                    for _ in 0..20 {
                        if way(shared, phone) == Some(Way::Direct) {
                            return Ok(hosted);
                        }
                        sleep(Duration::from_millis(50)).await;
                    }
                }
                Ok(Err(e)) => shared.diary.note(format!("Direct: calling the phone, {e}")),
                Err(_) => shared.diary.note("Direct: calling the phone, no answer"),
            }
        }
        sleep(LOOK).await;
    }
    Err(if told.is_some() || !seen.is_empty() { in_words("reach") } else { "Your phone didn’t answer".into() })
}

/// While Bluetooth is lost and the network is still opening. The phone only counts as gone if neither comes of it.
pub(crate) async fn wait_between(shared: &Shared, phone: &str) {
    shared.diary.note("Bluetooth went while WiFi Direct was opening");
    while way(shared, phone).is_none() && shared.direct.is_opening(phone) {
        sleep(LOOK).await;
    }
    lock(&shared.direct.between).remove(phone);
    if way(shared, phone).is_none() {
        let _ = shared.events.send(DeskEvent::Disconnected { phone: phone.into() });
    }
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
    fn takes_whichever_count_saw_more() {
        let mut speed = Speed::new();
        let second = Duration::from_secs(1);
        // What the link had carried before the first look isn't from now.
        assert_eq!(speed.since((1000, 10), Some((900_000, 50)), second), (1000, 10));
        // The phone's screen, which only the system sees.
        assert_eq!(speed.since((1000, 10), Some((4_900_000, 80)), second), (4_000_000, 30));
        // A driver that doesn't count.
        assert_eq!(speed.since((5000, 10), Some((4_900_000, 80)), second * 2), (2000, 0));
        assert_eq!(speed.since((5000, 10), None, second), (0, 0));
    }

    #[test]
    fn gives_a_way_that_works_a_second_go() {
        assert!(swaps_way(false, false, 1));
        assert!(!swaps_way(true, false, 1) && !swaps_way(false, true, 1));
        assert!(swaps_way(true, true, 2));
    }

    #[test]
    fn makes_names_and_passwords() {
        let made = letters(24).unwrap();
        assert!(made.len() == 24 && made.chars().all(|c| c.is_ascii_alphanumeric()));
        assert_ne!(made, letters(24).unwrap());
    }

    #[test]
    fn knows_a_name_cut_short() {
        assert!(is_same_name("Galaxy S21 FE", "galaxy s21") && is_same_name("LAPTOP", "Laptop-of-mine") && is_same_name("", "Anyone"));
        assert!(!is_same_name("Galaxy S21 FE", "Living room TV"));
    }

    /// A phone has no business sending this computer anywhere but to itself.
    #[test]
    fn only_goes_to_an_address_nearby() {
        let direct = Direct::new(Arc::new(NoRadio("Not here")));
        let (answers, mut answered) = mpsc::unbounded_channel();
        lock(&direct.open).insert("a".into(), Open { wish: watch::channel(Wish::Open).0, answers, turn: "ab".into(), on: false });
        for (address, good) in [("192.168.137.20:40123", true), ("169.254.3.4:40123", true), ("8.8.8.8:80", false), ("nowhere", false)] {
            direct.heard("a", &json!({ "t": "direct", "address": address }), &Diary::default());
            assert_eq!(matches!(answered.try_recv().unwrap(), Answer::At(_)), good, "{address}");
        }
        // Late, about one before this.
        direct.heard("a", &json!({ "t": "direct", "why": "reach", "turn": "cd" }), &Diary::default());
        assert!(answered.try_recv().is_err());
        direct.heard("a", &json!({ "t": "direct", "why": "reach", "turn": "ab" }), &Diary::default());
        assert!(matches!(answered.try_recv().unwrap(), Answer::Not(_)));
        direct.heard("a", &json!({ "t": "direct", "called": "Phone", "turn": "ab" }), &Diary::default());
        assert_eq!(answered.try_recv().unwrap(), Answer::Called("Phone".into(), false));
    }

    #[test]
    fn remembers_who_can() {
        let direct = Direct::new(Arc::new(NoRadio("Not here")));
        direct.heard("a", &json!({ "t": "direct", "can": true }), &Diary::default());
        assert!(direct.is_able("a") && !direct.is_able("b"));
        direct.heard("a", &json!({ "t": "direct", "can": false }), &Diary::default());
        assert!(!direct.is_able("a"));
    }

    use std::sync::atomic::{AtomicU32, Ordering};

    use crate::{channel::{new_keypair, Heard}, desk::Desk, phones::{id_of, Identity}, stream::Pieces};

    static MISSED: AtomicU32 = AtomicU32::new(0);

    /// Counts the networks that are open.
    #[derive(Default)]
    struct Pretend(Arc<AtomicU32>, Vec<IpAddr>);
    struct Net(Arc<AtomicU32>, Vec<IpAddr>);
    impl Hosted for Net {
        fn called(&self) -> String {
            "PC".into()
        }
        fn missed(&self) {
            MISSED.fetch_add(1, Ordering::SeqCst);
        }
        fn refused(&self) -> bool {
            MISSED.compare_exchange(1, 2, Ordering::SeqCst, Ordering::SeqCst).is_ok()
        }
        fn joined(&self) -> Vec<IpAddr> {
            self.1.clone()
        }
    }
    impl Drop for Net {
        fn drop(&mut self) {
            self.0.fetch_sub(1, Ordering::SeqCst);
        }
    }
    impl Radio for Pretend {
        fn unable(&self) -> Option<String> {
            None
        }
        fn host(&self, _: Note) -> io::Result<Arc<dyn Hosted>> {
            self.0.fetch_add(1, Ordering::SeqCst);
            Ok(Arc::new(Net(self.0.clone(), self.1.clone())))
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
        set_up_with(Vec::new())
    }

    /// `joined`: where this computer sees the phone on its network.
    fn set_up_with(joined: Vec<IpAddr>) -> Set {
        let folder = tempfile::tempdir().unwrap();
        let nets = Arc::<AtomicU32>::default();
        let (desk, events) = Desk::start(Identity::create().unwrap(), folder.path(), "PC".into(), Arc::new(Pretend(nets.clone(), joined))).unwrap();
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
        let asked = told(&mut bluetooth, true).await;
        assert!(asked["computer"] == "PC" && asked["turn"].as_str().unwrap().len() == 6);
        // It didn't find this computer, the first time.
        bluetooth.send(&json!({ "t": "direct", "turn": asked["turn"], "other": true })).await.unwrap();
        // Then it asked, and wasn't let in.
        let again = told(&mut bluetooth, true).await;
        assert!(again["again"] == true && again["turn"] == asked["turn"]);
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
        while !matches!(events.recv().await.unwrap(), DeskEvent::DirectSpeed { .. }) {}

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

    /// Over Bluetooth, a phone that's still saying everything isn't asked to say it all again.
    #[tokio::test]
    async fn asks_for_everything_once() {
        let Set { desk, events: _events, phone, key, _folder, .. } = set_up();
        let mut bluetooth = by_bluetooth(&desk, &phone, &key).await;
        while desk.phones()[0].way.is_none() {
            sleep(Duration::from_millis(10)).await;
        }
        let heard = async |bluetooth: &mut Channel| match timeout(Duration::from_secs(6), bluetooth.receive()).await.unwrap().unwrap() {
            Heard::Message(said) => said["t"].as_str().unwrap().to_string(),
            _ => panic!(),
        };
        let ask = |what: &str| assert!(desk.send(&phone.id, json!({ "t": what })));
        assert_eq!(heard(&mut bluetooth).await, "ping");
        ask("refresh");
        ask("one");
        assert_eq!(heard(&mut bluetooth).await, "one");
        bluetooth.send(&json!({ "t": "hello" })).await.unwrap();
        sleep(Duration::from_millis(300)).await;
        // It has it all now, so this is for something new. The second is answered by the first.
        ask("refresh");
        ask("refresh");
        ask("two");
        assert_eq!(heard(&mut bluetooth).await, "refresh");
        assert_eq!(heard(&mut bluetooth).await, "two");
        // Nothing came of it, so it's asked again after a while.
        assert_eq!(heard(&mut bluetooth).await, "refresh");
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

    /// Joining cost the Bluetooth connection, before the phone could say where it is. It isn't gone, and it's found all the same.
    #[tokio::test]
    async fn does_without_bluetooth_once_it_is_opening() {
        let Set { desk, mut events, nets, phone, key, _folder } = set_up_with(vec![Ipv4Addr::LOCALHOST.into()]);
        let mut bluetooth = by_bluetooth(&desk, &phone, &key).await;
        while desk.phones()[0].way.is_none() {
            sleep(Duration::from_millis(10)).await;
        }
        desk.use_direct(&phone.id, true);
        told(&mut bluetooth, true).await;
        drop(bluetooth);
        while !desk.shared.direct.is_between(&phone.id) {
            sleep(Duration::from_millis(10)).await;
        }
        assert!(desk.phones()[0].connected && desk.shared.direct.wants_quiet(&phone.id));
        let server = tokio::net::TcpListener::bind(("127.0.0.1", PORT)).await.unwrap();
        let socket = tokio_tungstenite::accept_async(server.accept().await.unwrap().0).await.unwrap();
        let _direct = Channel::answer(Wire::Socket(Box::new(socket), Way::Direct), &key).await.unwrap();
        until(&mut events, DirectState::On).await;
        assert_eq!(desk.phones()[0].way, Some(Way::Direct));
        assert_eq!(nets.load(Ordering::SeqCst), 1);
        while desk.shared.direct.is_between(&phone.id) {
            sleep(Duration::from_millis(10)).await;
        }
        while let Ok(event) = events.try_recv() {
            assert!(!matches!(event, DeskEvent::Disconnected { .. }), "nothing is said of it going");
        }
    }

    /// Neither came of it: then it's gone, and that's said once.
    #[tokio::test]
    async fn is_gone_when_neither_comes_of_it() {
        let Set { desk, mut events, nets, phone, key, _folder } = set_up();
        let mut bluetooth = by_bluetooth(&desk, &phone, &key).await;
        while desk.phones()[0].way.is_none() {
            sleep(Duration::from_millis(10)).await;
        }
        desk.use_direct(&phone.id, true);
        told(&mut bluetooth, true).await;
        drop(bluetooth);
        while !desk.shared.direct.is_between(&phone.id) {
            sleep(Duration::from_millis(10)).await;
        }
        desk.use_direct(&phone.id, false);
        let mut gone = 0;
        while let Ok(Some(event)) = timeout(Duration::from_secs(2), events.recv()).await {
            gone += i32::from(matches!(event, DeskEvent::Disconnected { .. }));
        }
        assert_eq!((gone, desk.phones()[0].connected, nets.load(Ordering::SeqCst)), (1, false, 0));
    }
}
