//! Your phone's PIN, if you've asked LeafDesk to remember it. Only ever in the system's keychain, never in the plain file others of its secrets may
//! be in, and never where the window can get it back.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::secrets;

const NAME: &str = "phone PINs";

#[derive(Serialize, Deserialize)]
struct Pin {
    pin: String,
    /// The paired phone it was used beside: when that goes, so does this.
    phone: String,
}

/// By the phone's serial number, which adb gives.
type Pins = BTreeMap<String, Pin>;

/// Why one can't be remembered here. None: it can.
pub fn unable() -> Option<&'static str> {
    secrets::in_file().then_some("LeafDesk’s keys are in a plain file here, so it won’t remember your PIN")
}

fn read() -> Result<Pins, String> {
    if secrets::in_file() {
        return Ok(Pins::new());
    }
    Ok(secrets::from_keychain(NAME)?.and_then(|saved| serde_json::from_slice(&saved).ok()).unwrap_or_default())
}

fn change(change: impl FnOnce(&mut Pins)) -> Result<(), String> {
    static WRITING: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _one = WRITING.lock().unwrap_or_else(|e| e.into_inner());
    let mut pins = read()?;
    let before = pins.len();
    change(&mut pins);
    if pins.is_empty() {
        return if before == 0 { Ok(()) } else { secrets::out_of_keychain(NAME) };
    }
    secrets::to_keychain(NAME, &serde_json::to_vec(&pins).map_err(|e| e.to_string())?)
}

pub fn get(serial: &str) -> Option<String> {
    read().ok()?.remove(serial).map(|kept| kept.pin)
}

/// Only one that has just worked.
pub fn remember(serial: &str, phone: &str, pin: &str) -> Result<(), String> {
    match unable() {
        Some(why) => Err(why.into()),
        None => change(|pins| {
            pins.insert(serial.into(), Pin { pin: pin.into(), phone: phone.into() });
        }),
    }
}

pub fn forget(serial: &str) -> Result<(), String> {
    change(|pins| {
        pins.remove(serial);
    })
}

/// A phone was unpaired.
pub fn forget_of(phone: &str) -> Result<(), String> {
    change(|pins| pins.retain(|_, pin| pin.phone != phone))
}

pub fn forget_all() -> Result<(), String> {
    secrets::out_of_keychain(NAME)
}
