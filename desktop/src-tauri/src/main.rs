#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! The LeafDesk window. It shows Leaf's own cards (../dist) and passes messages between them and `leafdesk-core`, which does
//! the talking to phones.

mod features;
mod hello;
mod keys;
mod locks;
mod running;
mod scheme;
mod secrets;
mod service_keys;
mod window;

use std::error::Error;

use features::{copies, files, guard, notify, phones, servers, web};

fn main() -> Result<(), Box<dyn Error>> {
    tauri::Builder::default()
        // Two at once would fight over the phone.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| window::open(app)))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .register_asynchronous_uri_scheme_protocol(scheme::NAME, |context, request, responder| {
            let app = context.app_handle().clone();
            tauri::async_runtime::spawn(async move { responder.respond(scheme::answer(app, request).await) });
        })
        .setup(|app| {
            web::set_up(app.handle())?;
            running::set_up(app.handle())?;
            guard::set_up(app.handle());
            servers::set_up(app.handle())?;
            window::set_up(app.handle());
            files::set_up(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            guard::begin,
            guard::guard,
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
            notify::notify,
            copies::share_copies,
            copies::copy,
            servers::ask_server,
            servers::open_link,
            web::web,
            files::get_file,
            files::copy_files,
            files::send_files,
            files::send_dropped,
            files::send_copied,
            files::stop_file,
            files::show_file,
        ])
        .build(tauri::generate_context!())?
        .run(|_app, _event| {
            // Its icon in the Dock was clicked.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                window::open(_app);
            }
        });
    Ok(())
}
