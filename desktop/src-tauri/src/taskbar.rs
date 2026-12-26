//! What the phone apps' window needs from Windows to have a button of its own in the taskbar. It's there for as long as the window is,
//! so the window is minimised where it would otherwise be hidden.

use tauri::WebviewWindow;
use windows::{
    core::Result,
    Win32::{
        Foundation::{HWND, PROPERTYKEY},
        Storage::EnhancedStorage::{PKEY_AppUserModel_ID, PKEY_AppUserModel_RelaunchCommand, PKEY_AppUserModel_RelaunchDisplayNameResource, PKEY_AppUserModel_RelaunchIconResource},
        System::Com::StructuredStorage::PROPVARIANT,
        UI::{
            Shell::PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow},
            WindowsAndMessaging::{GetForegroundWindow, ShowWindow, SW_HIDE, SW_MINIMIZE, SW_SHOWMINNOACTIVE},
        },
    },
};

/// Not LeafDesk's own, or the two would share a button.
const ID: &str = "com.harshpatel.leafdesk.apps";

fn handle(window: &WebviewWindow) -> Option<HWND> {
    window.hwnd().ok().map(|window| HWND(window.0 as _))
}

/// Keeps its button apart from LeafDesk's, and says how to open it again once you've pinned that. Before it's first shown.
pub fn name(window: &WebviewWindow, title: &str) {
    let Some(handle) = handle(window) else { return };
    let set = || -> Result<()> {
        // Safety: the window is there, and it's a property store that's asked for.
        let store: IPropertyStore = unsafe { SHGetPropertyStoreForWindow(handle)? };
        let put = |key: PROPERTYKEY, value: &str| unsafe { store.SetValue(&key, &PROPVARIANT::from(value)) };
        if let Ok(exe) = std::env::current_exe() {
            // tauri.conf.json puts the picture there.
            let picture = exe.with_file_name("launcher.ico");
            put(PKEY_AppUserModel_RelaunchCommand, &format!("\"{}\" {}", exe.display(), crate::APPS))?;
            put(PKEY_AppUserModel_RelaunchDisplayNameResource, title)?;
            put(PKEY_AppUserModel_RelaunchIconResource, &format!("{},0", picture.display()))?;
        }
        // Last: Windows reads the others when this changes.
        put(PKEY_AppUserModel_ID, ID)?;
        unsafe { store.Commit() }
    };
    if let Err(why) = set() {
        eprintln!("the taskbar: {}", why.message());
    }
}

/// Not by Tauri, which brings a window to the front as it does this, and you may have gone to another.
pub fn minimise(window: &WebviewWindow) {
    let how = if window.is_focused().unwrap_or(false) { SW_MINIMIZE } else { SW_SHOWMINNOACTIVE };
    if let Some(handle) = handle(window) {
        // Safety: at worst it isn't a window any more, which it checks.
        let _ = unsafe { ShowWindow(handle, how) };
    }
}

/// You're in it. What Tauri says of the focus changes as it goes to the page inside.
pub fn is_front(window: &WebviewWindow) -> bool {
    // Safety: it takes nothing, and what it gives is only compared.
    handle(window).is_some_and(|handle| unsafe { GetForegroundWindow() } == handle)
}

/// Tauri doesn't know it's there if it has only been minimised.
pub fn hide(window: &WebviewWindow) {
    if let Some(handle) = handle(window) {
        // Safety: as above.
        let _ = unsafe { ShowWindow(handle, SW_HIDE) };
    }
}
