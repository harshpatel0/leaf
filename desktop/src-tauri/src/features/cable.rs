//! By cable: finds Leaf on phones plugged in to this computer, through adb. The best way there is, so a phone on WiFi moves over to it.
//! From there it's a connection like any other, encrypted and proved the same way (leafdesk-core).

use std::{
    collections::HashMap,
    time::{Duration, Instant},
};

use leafdesk_mirror::{Adb, State as PhoneState};
use tauri::{AppHandle, Manager, State};
use tokio::{sync::watch, time::sleep};

use super::screen::Screens;
use crate::running::{running, Started};

/// Where Leaf listens on the phone (DeskCable.kt).
const LEAF: &str = "localabstract:leafdesk";
/// And only while you're pairing, for that.
const PAIR: &str = "localabstract:leafdesk-pair";
const LOOK_EVERY: Duration = Duration::from_secs(3);
/// Before the same phone is tried again: it may not have Leaf, or the cable switched on there.
const TRY_AGAIN: Duration = Duration::from_secs(10);

pub struct Cable(watch::Sender<bool>);

pub fn set_up(app: &AppHandle) {
    let (on, wanted) = watch::channel(false);
    app.manage(Cable(on));
    tauri::async_runtime::spawn(look(app.clone(), wanted));
}

/// Whether to look for phones on a cable. Says so if adb won't start.
#[tauri::command]
pub async fn use_cable(cable: State<'_, Cable>, screens: State<'_, Screens>, on: bool) -> Result<(), String> {
    if on {
        screens.adb().on_cable().await?;
    }
    cable.0.send_replace(on);
    Ok(())
}

/// How the phone on a cable is, for you to see what's in the way. None: this computer sees no phone, or none with debugging on.
#[tauri::command]
pub async fn cable_state(screens: State<'_, Screens>) -> Result<Option<PhoneState>, String> {
    let states: Vec<PhoneState> = screens.adb().on_cable().await?.into_iter().map(|(_, state)| state).collect();
    Ok([PhoneState::Ready, PhoneState::Asking, PhoneState::Away].into_iter().find(|state| states.contains(state)))
}

async fn look(app: AppHandle, mut wanted: watch::Receiver<bool>) {
    let adb = app.state::<Screens>().adb();
    let mut tried = HashMap::new();
    while wanted.wait_for(|on| *on).await.is_ok() {
        if once(&app, &adb, &mut tried).await.is_err() {
            // adb has stopped, and won't start.
            sleep(TRY_AGAIN).await;
        }
        sleep(LOOK_EVERY).await;
    }
}

async fn once(app: &AppHandle, adb: &Adb, tried: &mut HashMap<(String, String), Instant>) -> Result<(), String> {
    let started = app.state::<Started>();
    let Ok(running) = running(&started) else { return Ok(()) };
    let phones = running.desk.wanting();
    let pairing = running.desk.is_pairing();
    if phones.is_empty() && !pairing {
        return Ok(());
    }
    let cables: Vec<String> = adb.on_cable().await?.into_iter().filter(|(_, state)| *state == PhoneState::Ready).map(|(serial, _)| serial).collect();
    // Unplugged since: plugged in again, it's worth trying at once.
    tried.retain(|(serial, _), at| at.elapsed() < TRY_AGAIN && cables.contains(serial));
    for serial in cables {
        // Nobody's there until the code has been scanned.
        if pairing {
            if let Ok(stream) = adb.open(&serial, PAIR).await {
                if running.desk.pair_by_cable(stream).await.is_ok() {
                    break;
                }
            }
        }
        // adb's name for a phone says nothing of which it is to Leaf, but only the right one can answer.
        for phone in &phones {
            let attempt = (serial.clone(), phone.clone());
            if tried.contains_key(&attempt) {
                continue;
            }
            tried.insert(attempt, Instant::now());
            let Ok(stream) = adb.open(&serial, LEAF).await else { break };
            if running.desk.by_cable(stream, phone).await.is_ok() {
                break;
            }
        }
    }
    Ok(())
}
