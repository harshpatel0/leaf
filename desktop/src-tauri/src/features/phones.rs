//! Pairing, passing messages on, and what's kept of a phone's.

use std::net::SocketAddr;

use leafdesk_core::{Pairing, PhoneState};
use serde_json::Value;
use tauri::State;

use crate::running::{running, Running, Started};

/// The window asks for these first, and waits here until LeafDesk is running.
#[tauri::command]
pub async fn phones(state: State<'_, Started>) -> Result<Vec<PhoneState>, String> {
    let started = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || started.wait().as_ref().map(|r| r.desk.phones()).map_err(Clone::clone))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn begin_pairing(state: State<Started>) -> Result<Pairing, String> {
    running(&state)?.desk.begin_pairing().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn cancel_pairing(state: State<Started>) -> Result<(), String> {
    running(&state)?.desk.cancel_pairing();
    Ok(())
}

#[tauri::command]
pub fn try_address(state: State<Started>, address: &str) -> Result<(), String> {
    let address: SocketAddr = address.parse().map_err(|_| "That should look like 192.168.1.20:41234".to_string())?;
    running(&state)?.desk.try_address(address);
    Ok(())
}

#[tauri::command]
pub fn send(state: State<Started>, phone: &str, message: Value) -> Result<bool, String> {
    Ok(running(&state)?.desk.send(phone, message))
}

#[tauri::command]
pub fn unpair(state: State<Started>, phone: &str) -> Result<(), String> {
    // Its cards go when the core says it's unpaired, whichever side ended it.
    running(&state)?.desk.unpair(phone).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn cached(state: State<Started>, phone: &str) -> Result<Option<String>, String> {
    Ok(running(&state)?.cache.get(phone))
}

#[tauri::command]
pub fn keep(state: State<Started>, phone: &str, json: &str) -> Result<(), String> {
    let Running { desk, cache, .. } = running(&state)?;
    // Unpaired a moment ago: nothing of it may be left behind.
    if desk.phones().iter().any(|p| p.id == phone) {
        cache.put(phone, json).map_err(|e| e.to_string())?;
    }
    Ok(())
}
