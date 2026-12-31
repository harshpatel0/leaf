#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! The LeafDesk window. It shows Leaf's own cards (../dist) and passes messages between them and `leafdesk-core`, which does
//! the talking to phones.

#[path = "../../mac_menu.rs"]
mod mac_menu;
mod features;
#[cfg(target_os = "macos")]
mod fingers;
mod identity;
mod keys;
mod locks;
mod pins;
mod printing;
mod running;
mod scheme;
mod secrets;
mod service_keys;
#[cfg(any(windows, test))]
mod swipe;
#[cfg(windows)]
mod taskbar;
#[cfg(windows)]
mod touchpad;
mod tray;
mod window;

use std::error::Error;

use tauri::Manager;

use features::{cable, copies, direct, files, guard, media, nearby, notes, notify, phones, screen, servers, updates, web};

/// Opens the phone's apps and not LeafDesk itself: what their button in the taskbar runs, once it's pinned.
pub const APPS: &str = "--apps";

fn main() -> Result<(), Box<dyn Error>> {
    mac_menu::set(tauri::Builder::default())
        // Two at once would fight over the phone.
        .plugin(tauri_plugin_single_instance::init(|app, args, _| if args.iter().any(|arg| arg == APPS) { tray::show_apps(app) } else { window::open(app) }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .register_asynchronous_uri_scheme_protocol(scheme::NAME, |context, request, responder| {
            let app = context.app_handle().clone();
            tauri::async_runtime::spawn(async move { responder.respond(scheme::answer(app, request).await) });
        })
        .setup(|app| {
            web::set_up(app.handle())?;
            running::set_up(app.handle())?;
            app.manage(identity::Waiting::default());
            notify::set_up(app.handle());
            guard::set_up(app.handle());
            servers::set_up(app.handle())?;
            window::set_up(app.handle());
            files::set_up(app.handle());
            screen::set_up(app.handle())?;
            cable::set_up(app.handle());
            direct::set_up(app.handle());
            media::set_up(app.handle());
            updates::set_up(app.handle());
            #[cfg(windows)]
            touchpad::set_up(app.handle());
            #[cfg(target_os = "macos")]
            fingers::set_up(app.handle());
            // Not visible until now (tauri.conf.json), as it may not be wanted.
            if std::env::args().any(|arg| arg == APPS) { tray::show_apps(app.handle()) } else { window::open(app.handle()) }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            guard::begin,
            guard::guard,
            identity::password_answer,
            guard::unlock,
            guard::set_lock,
            guard::leave_keychain,
            guard::use_keychain,
            phones::phones,
            phones::begin_pairing,
            phones::cancel_pairing,
            phones::try_address,
            phones::send,
            phones::unpair,
            phones::cached,
            phones::keep,
            phones::kept_picture,
            phones::keep_picture,
            notify::notify,
            notify::unnotify,
            cable::use_cable,
            cable::cable_state,
            nearby::use_nearby,
            nearby::nearby_state,
            nearby::copy_diary,
            direct::need_direct,
            direct::close_direct,
            direct::direct_unable,
            copies::share_copies,
            copies::copy,
            copies::paste_picture,
            media::watch_media,
            media::media_do,
            servers::ask_server,
            servers::open_link,
            web::web,
            files::get_file,
            files::copy_files,
            files::drag_files,
            files::send_files,
            files::send_dropped,
            files::send_copied,
            files::stop_file,
            files::show_file,
            notes::save_note,
            notes::save_note_pdf,
            screen::screen_phones,
            screen::screen_code,
            screen::screen_scanned,
            screen::screen_pair,
            screen::open_screen,
            screen::unlock_app,
            screen::screen_about,
            screen::start_screen,
            screen::screen_input,
            screen::screen_app,
            screen::screen_has_app,
            screen::screen_app_again,
            screen::screen_locked,
            screen::unlock_screen,
            screen::forget_pin,
            updates::update_choices,
            updates::look_for_update,
            updates::update,
            tray::hide_tray,
            tray::show_apps_icon,
            tray::show_apps_taskbar,
            tray::tray_style,
            tray::is_shown,
            tray::open_main,
            tray::quit,
        ])
        .build(tauri::generate_context!())?
        .run(|app, event| match event {
            tauri::RunEvent::Exit => screen::stop(app),
            // Its icon in the Dock was clicked.
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen { .. } => window::open(app),
            _ => {}
        });
    Ok(())
}
