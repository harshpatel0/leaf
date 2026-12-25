use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager, WindowEvent,
};

use crate::{
    features::{guard, screen},
    locks::Locks,
};

pub fn open(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Closing the window leaves LeafDesk in the tray. Without a tray to go to, closing it just quits.
pub fn set_up(app: &AppHandle) {
    let (Ok(()), Some(window)) = (tray(app), app.get_webview_window("main")) else { return };
    let hiding = window.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = hiding.hide();
            hiding.state::<Locks>().shut_all();
            guard::tell(hiding.app_handle());
            screen::shut(hiding.app_handle());
        }
    });
}

fn tray(app: &AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "open", "Open LeafDesk", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let mut tray = TrayIconBuilder::new().tooltip("LeafDesk").menu(&Menu::with_items(app, &[&show, &quit])?).on_menu_event(|app, event| match event.id().as_ref() {
        "open" => open(app),
        "quit" => app.exit(0),
        _ => {}
    });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}
