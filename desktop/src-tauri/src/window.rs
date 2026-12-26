use tauri::{AppHandle, Manager, WindowEvent};

use crate::{
    features::{guard, screen},
    locks::Locks,
    running::shown,
    tray,
};

pub const WINDOW: &str = "main";

pub fn open(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(WINDOW) {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
        shown(app, WINDOW, true);
    }
    tray::hide_all(app);
}

/// Closing the window leaves LeafDesk in the tray. Without a tray to go to, closing it just quits.
pub fn set_up(app: &AppHandle) {
    let (Ok(()), Some(window)) = (tray::set_up(app), app.get_webview_window(WINDOW)) else { return };
    let hiding = window.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = hiding.hide();
            shown(hiding.app_handle(), WINDOW, false);
            left(hiding.app_handle());
        }
    });
}

/// A window was closed. Once none of them can be seen, what you've locked is shut again.
pub fn left(app: &AppHandle) {
    let open = [WINDOW].iter().chain(&tray::WINDOWS).any(|name| app.get_webview_window(name).is_some_and(|window| window.is_visible().unwrap_or(false)));
    if open {
        return;
    }
    app.state::<Locks>().shut_all();
    guard::tell(app);
    screen::shut(app);
}
