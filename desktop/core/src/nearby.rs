//! Reaching a phone over Bluetooth, for small things while there's no WiFi between you. The phone says it's nearby and this listens,
//! but only while a paired phone isn't connected. The other half is DeskNearby.kt in modules/desk-module.

use std::{
    collections::HashMap,
    io,
    sync::Arc,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use btleplug::{
    api::{Central, CentralEvent, CentralState, Characteristic, Manager as _, Peripheral as _, ScanFilter, WriteType},
    platform::{Adapter, Manager, Peripheral, PeripheralId},
};
use futures_util::StreamExt;
use hmac::{Hmac, KeyInit, Mac};
use sha2::Sha256;
use tokio::{sync::mpsc, time::timeout};
use uuid::{uuid, Uuid};

use crate::{
    channel::{bad, Channel, Way, Wire},
    desk::{lock, talk, Shared},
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

const REACH: Duration = Duration::from_secs(15);
const TRY_AGAIN: Duration = Duration::from_secs(30);
/// Without Bluetooth here, or with it off.
const LOOK_AGAIN: Duration = Duration::from_secs(60);
/// How often to check whether listening is still any use.
const CHECK: Duration = Duration::from_secs(5);
/// Pieces a phone has sent that haven't been dealt with. More than this and something's wrong.
const MOST_WAITING: usize = 4096;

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
    let phones = lock(&shared.phones);
    let links = lock(&shared.links);
    // One on a network of its own that's about to close is wanted back.
    phones.list.iter().filter(|p| links.get(&p.id).is_none_or(|link| link.way == Way::Direct && shared.direct.is_leaving(&p.id))).cloned().collect()
}

/// For as long as LeafDesk runs. No Bluetooth, or none that works, only means there's never anyone there.
pub(crate) async fn listen(shared: Arc<Shared>) {
    let mut tried = HashMap::new();
    loop {
        if wanted(&shared).is_empty() {
            let _ = timeout(CHECK, shared.nearby.notified()).await;
            continue;
        }
        match find(&shared, &mut tried).await {
            Ok(Some((adapter, id, phone))) => {
                tried.insert(phone.id.clone(), Instant::now());
                if let Ok(Ok(channel)) = timeout(REACH, reach(&adapter, &id, &shared, &phone)).await {
                    let shared = shared.clone();
                    tokio::spawn(async move { talk(channel, phone, &shared).await });
                    // Until it counts as connected.
                    tokio::time::sleep(Duration::from_secs(1)).await;
                }
            }
            Ok(None) => {}
            Err(_) => tokio::time::sleep(LOOK_AGAIN).await,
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

async fn reach(adapter: &Adapter, id: &PeripheralId, shared: &Shared, phone: &Phone) -> io::Result<Channel> {
    let device = adapter.peripheral(id).await.map_err(bad)?;
    let hold = Hold(device.clone());
    device.connect().await.map_err(bad)?;
    device.discover_services().await.map_err(bad)?;
    let lines = device.characteristics();
    let line = |which: Uuid| lines.iter().find(|c| c.service_uuid == SERVICE && c.uuid == which).cloned().ok_or_else(|| bad("not a phone with Leaf"));
    let (to_phone, to_computer) = (line(TO_PHONE)?, line(TO_COMPUTER)?);

    let (out, sending) = mpsc::channel(8);
    let (hearing, heard) = mpsc::channel(MOST_WAITING);
    let notified = device.notifications().await.map_err(bad)?;
    let events = adapter.events().await.map_err(bad)?;
    device.subscribe(&to_computer).await.map_err(bad)?;
    // Three bytes of each are Bluetooth's, and no value is longer than 512.
    let most = usize::from(device.mtu().max(23) - 3).min(512);
    tokio::spawn(speak(hold, to_phone, sending));
    let id = id.clone();
    tokio::spawn(async move {
        let mut notified = notified.fuse();
        let mut events = events.fuse();
        loop {
            tokio::select! {
                piece = notified.next() => match piece {
                    Some(piece) if piece.uuid == TO_COMPUTER => if hearing.try_send(piece.value).is_err() { break },
                    Some(_) => {}
                    None => break,
                },
                event = events.next() => match event {
                    Some(CentralEvent::DeviceDisconnected(gone)) if gone == id => break,
                    None => break,
                    _ => {}
                },
                // Nobody's listening any more.
                _ = hearing.closed() => break,
            }
        }
    });
    shared.still_better(&phone.id, Way::Bluetooth)?;
    Channel::session(Wire::Pieces(Pieces::new(out, heard, most)), &shared.identity.private, &phone.key).await
}

/// Sends what there is to send, then hangs up. Each piece is waited for, so none can be lost on the way.
async fn speak(hold: Hold, line: Characteristic, mut sending: mpsc::Receiver<Vec<u8>>) {
    while let Some(piece) = sending.recv().await {
        if !matches!(timeout(REACH, hold.0.write(&line, &piece, WriteType::WithResponse)).await, Ok(Ok(()))) {
            break;
        }
    }
}

/// Hangs up when it's let go of, however that comes about.
struct Hold(Peripheral);

impl Drop for Hold {
    fn drop(&mut self) {
        let device = self.0.clone();
        tokio::spawn(async move { device.disconnect().await });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
