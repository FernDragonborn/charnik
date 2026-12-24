//! Self-update as two commands that take nothing from the page.
//!
//! The updater plugin's own `check` takes its proxy, its headers, its target and whether a downgrade
//! counts from the caller, and the process plugin restarts on request — so with either permission in
//! the capability, script in the page chooses which signed release the user is moved to. Here the
//! page says "check" and "install" and nothing else: the endpoint, the key and the version
//! comparison are the ones compiled in, and the restart is the one that follows an install.

use std::sync::Mutex;
use tauri::{Emitter, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

/// The release the last check found. Held here so an install takes that one, and the page never
/// names a version.
#[derive(Default)]
pub struct FoundUpdate(Mutex<Option<Update>>);

/// Download progress, 0–100, as the chip shows it.
const PROGRESS_EVENT: &str = "app-update-progress";
/// The download is complete and the installer has the file.
const INSTALLING_EVENT: &str = "app-update-installing";
const MAIN_WINDOW: &str = "main";

/// Does another package manager own this install? The AUR package is the published `.deb` unpacked,
/// so the binary still says it came as one, and the updater would hand the next `.deb` to `dpkg` on
/// a system that has none. dpkg lists every package it installed; one it does not list is updated
/// by whatever put it there.
#[cfg(target_os = "linux")]
fn is_updated_by_its_packager() -> bool {
    use tauri::utils::{config::BundleType, platform::bundle_type};
    matches!(bundle_type(), Some(BundleType::Deb))
        && !std::path::Path::new("/var/lib/dpkg/info/charnik.list").exists()
}

/// Ask the release endpoint whether a newer signed build exists; its version, or None.
#[tauri::command]
pub async fn check_app_update(app: tauri::AppHandle) -> Result<Option<String>, String> {
    #[cfg(target_os = "linux")]
    if is_updated_by_its_packager() {
        return Ok(None);
    }
    let found = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    let version = found.as_ref().map(|update| update.version.clone());
    *app.state::<FoundUpdate>()
        .0
        .lock()
        .map_err(|e| e.to_string())? = found;
    Ok(version)
}

/// Download and install the release the last check found, then restart into it.
#[tauri::command]
pub async fn install_app_update(app: tauri::AppHandle) -> Result<(), String> {
    let update = app
        .state::<FoundUpdate>()
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .clone()
        .ok_or("no update has been found to install")?;
    let mut received: u64 = 0;
    let (progress, installing) = (app.clone(), app.clone());
    update
        .download_and_install(
            move |chunk, total| {
                received += chunk as u64;
                let percent = total
                    .filter(|total| *total > 0)
                    .map_or(0, |total| (received * 100 / total).min(100));
                // best-effort: a window that is not listening costs the chip its number, not the update
                let _ = progress.emit_to(MAIN_WINDOW, PROGRESS_EVENT, percent);
            },
            move || {
                let _ = installing.emit_to(MAIN_WINDOW, INSTALLING_EVENT, ());
            },
        )
        .await
        .map_err(|e| e.to_string())?;
    app.restart()
}
