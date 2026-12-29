//! When fingers come down on the touchpad, on a Mac. A web page only sees a wheel, which keeps turning long after you let go, so it
//! can't tell your next swipe from the last one's glide. macOS can.

use std::ptr::NonNull;

use block2::RcBlock;
use objc2_app_kit::{NSEvent, NSEventMask, NSEventPhase};
use serde_json::json;
use tauri::{AppHandle, Emitter};

/// Listens for as long as LeafDesk runs. On the main thread.
pub fn set_up(app: &AppHandle) {
    let app = app.clone();
    let heard = RcBlock::new(move |event: NonNull<NSEvent>| -> *mut NSEvent {
        // SAFETY: AppKit hands the block an event that lasts for the call, and gets the same one back.
        if unsafe { event.as_ref() }.phase().contains(NSEventPhase::Began) {
            let _ = app.emit_to("tray", "desk", json!({ "event": "fingers" }));
        }
        event.as_ptr()
    });
    // SAFETY: the block returns the event it was given.
    if let Some(monitor) = unsafe { NSEvent::addLocalMonitorForEventsMatchingMask_handler(NSEventMask::ScrollWheel, &heard) } {
        // Never taken away.
        std::mem::forget(monitor);
    }
}
