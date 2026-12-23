//! The macOS menu, with a Quit that closes the window instead of ending the process.
//!
//! The Quit of Tauri's default menu calls `terminate:`, which gives the page neither a close request
//! nor a `pagehide`, so an autosave still waiting would be lost with Cmd+Q. This one asks the main
//! window to close, and the page flushes its writes first, as it does for the window's own button.
//! The Dock's Quit, a logout and a shutdown still go straight to `terminate:`; the copy the play
//! screen puts aside on every edit answers those (`src/lib/character/left-unsaved.ts`).

use tauri::menu::{Menu, MenuEvent, MenuItem, MenuItemKind};
use tauri::{AppHandle, Manager};

const QUIT: &str = "quit-through-the-window";

/// Tauri's default menu with its Quit replaced; every other item stays, the Edit menu's Cmd+C and
/// Cmd+V among them. The app's own submenu is the first, and Quit the last item in it.
pub fn menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::default(app)?;
    let Some(MenuItemKind::Submenu(own)) = menu.items()?.into_iter().next() else {
        return Ok(menu);
    };
    let Some(MenuItemKind::Predefined(quit)) = own.items()?.pop() else {
        return Ok(menu);
    };
    let replacement = MenuItem::with_id(app, QUIT, quit.text()?, true, Some("Cmd+Q"))?;
    own.remove(&quit)?;
    own.append(&replacement)?;
    Ok(menu)
}

pub fn on_menu_event(app: &AppHandle, event: MenuEvent) {
    if event.id() != QUIT {
        return;
    }
    let closing = app
        .get_webview_window("main")
        .is_some_and(|main| main.close().is_ok());
    // no window to ask means nothing is waiting to be written
    if !closing {
        app.exit(0);
    }
}
