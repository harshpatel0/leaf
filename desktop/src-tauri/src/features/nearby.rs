//! Bluetooth. The core does the listening; this is its switch, and how it's going.

use leafdesk_core::NearbyNow;
use tauri::State;

use crate::running::{running, Started};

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
