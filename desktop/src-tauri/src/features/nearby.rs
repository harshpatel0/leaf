//! Bluetooth. The core does the listening; this is its switch, and how it's going.

use leafdesk_core::NearbyNow;
use tauri::State;

use crate::running::{running, Running, Started};

/// Whether to use it. Switching it off hangs up on a phone that's connected that way.
#[tauri::command]
pub fn use_nearby(started: State<Started>, on: bool) -> Result<(), String> {
    running(&started)?.desk.use_nearby(on);
    Ok(())
}

#[tauri::command]
pub fn nearby_state(started: State<Started>) -> Result<NearbyNow, String> {
    Ok(running(&started)?.desk.nearby())
}

/// Puts what happened to the connections lately on the clipboard, to pass on when something's wrong. There's nothing private in it.
#[tauri::command]
pub fn copy_diary(started: State<Started>) -> Result<(), String> {
    let Running { desk, copies, .. } = running(&started)?;
    let copies = copies.as_ref().ok_or("LeafDesk can’t use the clipboard here")?;
    copies.put_own(format!("LeafDesk {}\n{}", env!("CARGO_PKG_VERSION"), desk.diary())).map_err(|_| "The clipboard didn’t take that".into())
}
