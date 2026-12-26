//! Reaching a phone over Bluetooth, for small things while there's no WiFi between you. The phone says it's nearby and this listens,
//! but only while a paired phone isn't connected. The other half is DeskNearby.kt in modules/desk-module.

use std::{
    collections::HashMap,
    future::Future,
    io,
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use btleplug::{
    api::{Central, CentralEvent, CentralState, CharPropFlags, Characteristic, ConnectionParameterPreset, Manager as _, Peripheral as _, ScanFilter, WriteType},
    platform::{Adapter, Manager, Peripheral, PeripheralId},
};
use futures_util::StreamExt;
use hmac::{Hmac, KeyInit, Mac};
use serde::Serialize;
use serde_json::Value;
use sha2::Sha256;
use tokio::{sync::{mpsc, Notify}, time::timeout};
use uuid::{uuid, Uuid};

use crate::{
    channel::{bad, Channel, Way, Wire},
    desk::{lock, talk, DeskEvent, Shared},
    diary::Diary,
    phones::Phone,
    stream::Pieces,
};

const SERVICE: Uuid = uuid!("9b0c1f5e-6a3d-4c57-8e21-5d1c7f0a4e10");
const TO_PHONE: Uuid = uuid!("9b0c1f5e-6a3d-4c57-8e21-5d1c7f0a4e11");
const TO_COMPUTER: Uuid = uuid!("9b0c1f5e-6a3d-4c57-8e21-5d1c7f0a4e12");

const TAG: usize = 8;
const TAG_LASTS: u64 = 15 * 60;
/// How old a phone's tag may be: Android can be slow to change it while the phone sleeps.
const TAGS_BACK: u64 = 24 * 4;
/// For clocks that don't agree.
const TAGS_AHEAD: u64 = 4;

/// For one step on the way to a phone.
const STEP: Duration = Duration::from_secs(15);
/// For one piece to go out. The same radio may be busy with WiFi for a while.
const OUT: Duration = Duration::from_secs(30);
/// Nothing says when the last piece has gone, only that the system has it.
const LAST: Duration = Duration::from_millis(500);
/// For reading what the phone offers over Bluetooth: Windows asks about all of it, not only Leaf's, a piece at a time.
const READ: Duration = Duration::from_secs(40);
/// The first try often fails on Windows, for no reason that lasts.
const TRIES: usize = 3;
const TRY_AGAIN: Duration = Duration::from_secs(10);
/// Without Bluetooth here, or with it off.
const LOOK_AGAIN: Duration = Duration::from_secs(10);
/// How often to check whether listening is still any use.
const CHECK: Duration = Duration::from_secs(5);
/// Pieces a phone has sent that haven't been dealt with. More than this and something's wrong.
const MOST_WAITING: usize = 4096;

/// How Bluetooth is going, for you to see what's in the way (`NearbyNow` in ui/link/host.ts).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum NearbyState {
    /// Every phone is connected already, or there are none.
    #[default]
    Idle,
    /// Switched off in LeafDesk.
    Off,
    /// This computer has none.
    Missing,
    /// It's off on this computer.
    Asleep,
    /// It's there, but won't listen. `why` has what it said.
    Broken,
    Listening,
    /// A phone was heard, and it's being connected to.
    Reaching,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct NearbyNow {
    pub state: NearbyState,
    /// Why it's broken, or what went wrong the last time a phone was heard. Gone once one connects.
    pub why: Option<String>,
}

#[derive(Default)]
pub(crate) struct Nearby {
    off: Mutex<bool>,
    now: Mutex<NearbyNow>,
    /// What each phone last said is in the way at its end, by its id.
    said: Mutex<HashMap<String, String>>,
    /// Whether there's a phone to listen for may have changed.
    pub look: Notify,
}

impl Nearby {
    pub fn now(&self) -> NearbyNow {
        if *lock(&self.off) { NearbyNow { state: NearbyState::Off, why: None } } else { lock(&self.now).clone() }
    }

    /// What went wrong last stays until something else is known.
    fn is(&self, state: NearbyState) {
        lock(&self.now).state = state;
    }

    fn went(&self, why: Option<String>) {
        lock(&self.now).why = why;
    }

    /// `{"t":"nearby"}` from a phone: whether it can be called this way, and if not, why.
    pub fn heard(&self, phone: &str, message: &Value) {
        let problem = if message["on"] == false { Some("switch") } else { message["problem"].as_str() };
        let mut said = lock(&self.said);
        match problem {
            Some(problem) => said.insert(phone.into(), problem.into()),
            None => said.remove(phone),
        };
    }

    pub fn problem(&self, phone: &str) -> Option<String> {
        lock(&self.said).get(phone).cloned()
    }
}

/// Whether to use Bluetooth at all. Switching it off hangs up on phones that are connected that way.
pub(crate) fn set(shared: &Shared, on: bool) {
    *lock(&shared.nearby.off) = !on;
    if !on {
        shared.nearby.went(None);
        let mut links = lock(&shared.links);
        let ended: Vec<String> = links.iter().filter(|(_, link)| link.way == Way::Bluetooth).map(|(id, _)| id.clone()).collect();
        for phone in ended {
            // With its sender gone, the link ends.
            links.remove(&phone);
            let _ = shared.events.send(DeskEvent::Disconnected { phone });
        }
    }
    shared.nearby.look.notify_one();
}

/// What a phone says about itself in one quarter of an hour (`DeskTag` in DeskStream.kt).
fn tag(phone: &[u8], quarter: u64) -> [u8; TAG] {
    let mut mac = Hmac::<Sha256>::new_from_slice(phone).expect("any length will do");
    mac.update(b"leafdesk 1 nearby");
    mac.update(&quarter.to_be_bytes());
    let made = mac.finalize().into_bytes();
    std::array::from_fn(|i| made[i])
}

/// It proves nothing, and a copied one gets nobody anywhere: the handshake is what counts.
fn is_from(phone: &[u8], said: &[u8]) -> bool {
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs()) / TAG_LASTS;
    (now.saturating_sub(TAGS_BACK)..=now + TAGS_AHEAD).any(|quarter| tag(phone, quarter) == said)
}

/// Phones that aren't connected. Whether any of them does this it can't tell: you may switch it on only once there's no WiFi to say so over.
fn wanted(shared: &Shared) -> Vec<Phone> {
    if *lock(&shared.nearby.off) {
        return Vec::new();
    }
    let phones = lock(&shared.phones);
    let links = lock(&shared.links);
    // One on a network of its own that's about to close is wanted back.
    phones.list.iter().filter(|p| !shared.direct.wants_quiet(&p.id)).filter(|p| links.get(&p.id).is_none_or(|link| link.way == Way::Direct && shared.direct.is_leaving(&p.id))).cloned().collect()
}

/// For as long as LeafDesk runs. No Bluetooth, or none that works, only means there's never anyone there.
pub(crate) async fn listen(shared: Arc<Shared>) {
    let mut tried = HashMap::new();
    loop {
        if wanted(&shared).is_empty() {
            shared.nearby.is(NearbyState::Idle);
            let _ = timeout(CHECK, shared.nearby.look.notified()).await;
            continue;
        }
        match find(&shared, &mut tried).await {
            Ok(Some((adapter, id, phone))) => {
                shared.nearby.is(NearbyState::Reaching);
                shared.diary.note("Bluetooth: heard the phone, connecting");
                let reached = reach(&adapter, &id, &shared, &phone).await;
                // From when it ended, as trying can take longer than that.
                tried.insert(phone.id.clone(), Instant::now());
                match reached {
                    Ok(channel) => {
                        shared.nearby.went(None);
                        let shared = shared.clone();
                        tokio::spawn(async move { talk(channel, phone, &shared).await });
                        // Until it counts as connected.
                        tokio::time::sleep(Duration::from_secs(1)).await;
                    }
                    // It got through a better way meanwhile.
                    Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {}
                    Err(e) => {
                        shared.diary.note(format!("Bluetooth: {e}"));
                        shared.nearby.went(Some(e.to_string()));
                    }
                }
            }
            Ok(None) => {}
            Err(e) => {
                let (state, why) = match e {
                    btleplug::Error::DeviceNotFound => (NearbyState::Missing, None),
                    btleplug::Error::NotConnected => (NearbyState::Asleep, None),
                    e => (NearbyState::Broken, Some(e.to_string())),
                };
                shared.nearby.is(state);
                shared.nearby.went(why);
                let _ = timeout(LOOK_AGAIN, shared.nearby.look.notified()).await;
            }
        }
    }
}

/// Listens until a phone that's wanted says it's there, or none is wanted any more.
async fn find(shared: &Shared, tried: &mut HashMap<String, Instant>) -> btleplug::Result<Option<(Adapter, PeripheralId, Phone)>> {
    let adapter = Manager::new().await?.adapters().await?.into_iter().next().ok_or(btleplug::Error::DeviceNotFound)?;
    if adapter.adapter_state().await? == CentralState::PoweredOff {
        return Err(btleplug::Error::NotConnected);
    }
    let mut events = adapter.events().await?;
    // Unfiltered: systems differ in what they'd leave out.
    adapter.start_scan(ScanFilter::default()).await?;
    shared.nearby.is(NearbyState::Listening);
    let found = loop {
        let event = timeout(CHECK, events.next()).await;
        let wanted = wanted(shared);
        if wanted.is_empty() {
            break None;
        }
        match event {
            Ok(Some(CentralEvent::ServiceDataAdvertisement { id, service_data })) => {
                let Some(said) = service_data.get(&SERVICE) else { continue };
                tried.retain(|_, at| at.elapsed() < TRY_AGAIN);
                if let Some(phone) = wanted.into_iter().find(|p| !tried.contains_key(&p.id) && is_from(&p.key, said)) {
                    break Some((adapter.clone(), id, phone));
                }
            }
            // Bluetooth went away.
            Ok(None) | Ok(Some(CentralEvent::StateUpdate(CentralState::PoweredOff))) => {
                let _ = adapter.stop_scan().await;
                return Err(btleplug::Error::NotConnected);
            }
            _ => {}
        }
    };
    // Connecting is unreliable while listening.
    let _ = adapter.stop_scan().await;
    Ok(found)
}

/// One step of reaching a phone, which says which it was when it doesn't work out.
async fn step<T>(what: &str, within: Duration, work: impl Future<Output = btleplug::Result<T>>) -> io::Result<T> {
    match timeout(within, work).await {
        Ok(Ok(done)) => Ok(done),
        Ok(Err(e)) => Err(bad(format!("{what}: {e}"))),
        Err(_) => Err(bad(format!("{what}: no answer"))),
    }
}

/// Connects, and finds out what the phone offers.
async fn look_over(device: &Peripheral, hold: &mut Hold) -> io::Result<()> {
    step("Connecting", STEP, device.connect()).await?;
    if hold.kept.is_none() {
        let address = device.address().into();
        hold.kept = tokio::task::spawn_blocking(move || crate::keep_link(address)).await.ok().flatten();
    }
    // Quicker while there's a lot to read. Not every system or phone does this, and it works without.
    let _ = timeout(STEP, device.request_connection_parameters(ConnectionParameterPreset::ThroughputOptimized)).await;
    let read = step("Reading what it offers", READ, device.discover_services()).await;
    let _ = timeout(STEP, device.request_connection_parameters(ConnectionParameterPreset::Balanced)).await;
    read
}

async fn reach(adapter: &Adapter, id: &PeripheralId, shared: &Shared, phone: &Phone) -> io::Result<Channel> {
    let device = adapter.peripheral(id).await.map_err(bad)?;
    let mut hold = Hold { device: device.clone(), kept: None };
    let mut tries = 0;
    // It can be lost again while reading, more so with the phone asleep.
    while let Err(e) = look_over(&device, &mut hold).await {
        tries += 1;
        shared.diary.note(format!("Bluetooth: try {tries}, {e}"));
        if tries == TRIES {
            return Err(e);
        }
        shared.still_better(&phone.id, Way::Bluetooth)?;
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
    let lines = device.characteristics();
    let line = |which: Uuid| lines.iter().find(|c| c.service_uuid == SERVICE && c.uuid == which).cloned().ok_or_else(|| bad("Reading what it offers: Leaf isn’t there"));
    let (to_phone, to_computer) = (line(TO_PHONE)?, line(TO_COMPUTER)?);

    let (out, sending) = mpsc::channel(8);
    let (hearing, heard) = mpsc::channel(MOST_WAITING);
    let notified = device.notifications().await.map_err(bad)?;
    let events = adapter.events().await.map_err(bad)?;
    step("Asking to be told things", STEP, device.subscribe(&to_computer)).await?;
    // Three bytes of each are Bluetooth's, and no value is longer than 512.
    let most = usize::from(device.mtu().max(23) - 3).min(512);
    tokio::spawn(speak(hold, to_phone, sending, shared.diary.clone()));
    let diary = shared.diary.clone();
    let id = id.clone();
    let adapter = adapter.clone();
    tokio::spawn(async move {
        // On Windows and macOS its events end once nobody has it, which would look like the phone going.
        let _adapter = adapter;
        let mut notified = notified.fuse();
        let mut events = events.fuse();
        let mut bytes = 0;
        let why = loop {
            tokio::select! {
                piece = notified.next() => match piece {
                    Some(piece) if piece.uuid == TO_COMPUTER => {
                        bytes += piece.value.len();
                        if hearing.try_send(piece.value).is_err() {
                            break "too much came at once";
                        }
                    }
                    Some(_) => {}
                    None => break "nothing more will come",
                },
                event = events.next() => match event {
                    Some(CentralEvent::DeviceDisconnected(gone)) if gone == id => break "the system says the phone went",
                    None => break "the system stopped saying",
                    _ => {}
                },
                // Nobody's listening any more.
                _ = hearing.closed() => break "let go of here",
            }
        };
        diary.note(format!("Bluetooth: {why}, after hearing {bytes} bytes"));
    });
    shared.still_better(&phone.id, Way::Bluetooth)?;
    let session = Channel::session(Wire::Pieces(Pieces::new(out, heard, most)), &shared.identity.private, &phone.key);
    match timeout(STEP, session).await {
        Ok(Ok(channel)) => Ok(channel),
        Ok(Err(e)) => Err(bad(format!("Proving who’s who: {e}"))),
        Err(_) => Err(bad("Proving who’s who: no answer")),
    }
}

/// Android throws its answer to a write away when it has a lot of its own to say, as it does just after connecting, and then the wait for it
/// never ends. Bluetooth itself sends again what gets lost, and the encryption would notice a gap. A Leaf from before this only takes the other.
fn how_to_write(line: &Characteristic) -> WriteType {
    if line.properties.contains(CharPropFlags::WRITE_WITHOUT_RESPONSE) { WriteType::WithoutResponse } else { WriteType::WithResponse }
}

/// Sends what there is to send, in order, then hangs up.
async fn speak(hold: Hold, line: Characteristic, mut sending: mpsc::Receiver<Vec<u8>>, diary: Diary) {
    let how = how_to_write(&line);
    if how == WriteType::WithResponse {
        diary.note("Bluetooth: this Leaf wants to answer each piece");
    }
    let mut bytes = 0;
    while let Some(piece) = sending.recv().await {
        match timeout(OUT, hold.device.write(&line, &piece, how)).await {
            Ok(Ok(())) => bytes += piece.len(),
            Ok(Err(e)) => return diary.note(format!("Bluetooth: sending, {e}, after {bytes} bytes")),
            Err(_) => return diary.note(format!("Bluetooth: sending, no answer, after {bytes} bytes")),
        }
    }
    // The last may still be on its way out.
    tokio::time::sleep(LAST).await;
}

/// Hangs up when it's let go of, however that comes about.
struct Hold {
    device: Peripheral,
    /// What has the system keep the connection up. It goes first, or the system would connect again.
    kept: Option<Box<dyn Send + Sync>>,
}

impl Drop for Hold {
    fn drop(&mut self) {
        self.kept = None;
        let device = self.device.clone();
        tokio::spawn(async move { device.disconnect().await });
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn keeps_what_a_phone_says_is_in_the_way() {
        let nearby = Nearby::default();
        nearby.heard("a", &json!({ "t": "nearby", "on": true, "problem": "permission" }));
        assert_eq!(nearby.problem("a").as_deref(), Some("permission"));
        nearby.heard("a", &json!({ "t": "nearby", "on": false }));
        assert_eq!(nearby.problem("a").as_deref(), Some("switch"));
        // As older ones say it.
        nearby.heard("a", &json!({ "t": "nearby", "on": true }));
        assert_eq!(nearby.problem("a"), None);
    }

    #[tokio::test]
    async fn says_which_step_failed() {
        let gone = step("Connecting", STEP, async { btleplug::Result::<()>::Err(btleplug::Error::NotConnected) }).await.unwrap_err();
        assert!(gone.to_string().starts_with("Connecting: "));
        let slow = step("Connecting", Duration::from_millis(5), std::future::pending::<btleplug::Result<()>>()).await.unwrap_err();
        assert_eq!(slow.to_string(), "Connecting: no answer");
    }

    #[test]
    fn waits_for_answers_only_from_an_older_leaf() {
        let line = |properties| Characteristic { uuid: TO_PHONE, service_uuid: SERVICE, properties, descriptors: Default::default() };
        assert_eq!(how_to_write(&line(CharPropFlags::WRITE)), WriteType::WithResponse);
        assert_eq!(how_to_write(&line(CharPropFlags::WRITE | CharPropFlags::WRITE_WITHOUT_RESPONSE)), WriteType::WithoutResponse);
    }

    /// Made with `DeskTag`, which has to say the same.
    #[test]
    fn says_what_the_phone_does() {
        let phone: Vec<u8> = (0..32).collect();
        assert_eq!(hex::encode(tag(&phone, 1_998_000)), "363638866c232740");
    }

    #[test]
    fn knows_its_phone_for_a_day() {
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs() / TAG_LASTS;
        let (mine, other) = ([7; 32], [8; 32]);
        assert!(is_from(&mine, &tag(&mine, now)));
        assert!(is_from(&mine, &tag(&mine, now - 90)));
        assert!(!is_from(&mine, &tag(&mine, now - 200)));
        assert!(!is_from(&mine, &tag(&other, now)));
        assert!(!is_from(&mine, b""));
    }
}
