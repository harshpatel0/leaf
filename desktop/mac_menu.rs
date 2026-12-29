//! The menu bar on a Mac, for LeafDesk, Leaf Installer and Leaf Runtime (each includes this file). Left to Tauri it has File, View,
//! Window and Help, with nothing of ours in them. A Mac app has to have its own menu, though, and copy and paste only work with an
//! Edit menu, so those two stay.

use tauri::{
    menu::{Menu, PredefinedMenuItem as Item, Submenu},
    AppHandle, Builder, Wry,
};

pub fn set(builder: Builder<Wry>) -> Builder<Wry> {
    if cfg!(target_os = "macos") {
        builder.menu(menu)
    } else {
        builder
    }
}

fn menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let name = app.package_info().name.clone();
    let own = Submenu::with_items(
        app,
        name,
        true,
        &[
            &Item::about(app, None, None)?,
            &Item::separator(app)?,
            &Item::hide(app, None)?,
            &Item::hide_others(app, None)?,
            &Item::show_all(app, None)?,
            &Item::separator(app)?,
            // Here so that ⌘M and ⌘W still work, without menus of their own.
            &Item::minimize(app, None)?,
            &Item::close_window(app, None)?,
            &Item::quit(app, None)?,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &Item::undo(app, None)?,
            &Item::redo(app, None)?,
            &Item::separator(app)?,
            &Item::cut(app, None)?,
            &Item::copy(app, None)?,
            &Item::paste(app, None)?,
            &Item::select_all(app, None)?,
        ],
    )?;
    Menu::with_items(app, &[&own, &edit])
}
