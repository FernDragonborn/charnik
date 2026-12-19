//! Writing a file so that a crash or a power loss leaves the old version or the new one, whole.
//!
//! A rename alone is atomic for the NAME, not for the bytes: the OS may put the rename on disk
//! before the data it points at, and a power cut in between leaves a zero-length file under the
//! real name. So the temporary sibling is flushed to the disk (`sync_all`) before it is renamed.

use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

/// The one temporary sibling a file is written through. One name per file, so a crash leaves at
/// most one behind, and the next write of that file reuses and consumes it.
fn sibling(path: &Path) -> PathBuf {
    let mut name = path.file_name().unwrap_or_default().to_os_string();
    name.push(".tmp");
    path.with_file_name(name)
}

/// Where a write to `path` really lands: its deepest existing ancestor with every link and junction
/// resolved, then the components that do not exist yet. A path compared as written says nothing
/// about a junction inside it, and the folders still to be made cannot be links.
pub fn resolve_for_write(path: &Path) -> io::Result<PathBuf> {
    let mut existing = path;
    let mut missing = Vec::new();
    loop {
        match fs::canonicalize(existing) {
            Ok(real) => return Ok(missing.iter().rev().fold(real, |acc, part| acc.join(part))),
            Err(e) if e.kind() == io::ErrorKind::NotFound => {
                let Some(name) = existing.file_name() else {
                    return Err(e);
                };
                missing.push(name.to_os_string());
                existing = existing.parent().ok_or(e)?;
            }
            Err(e) => return Err(e),
        }
    }
}

/// Write `bytes` to `path`: to a flushed sibling first, then over the old file by rename. A link at
/// the sibling's name is refused rather than written through.
pub fn write_durable(path: &Path, bytes: &[u8]) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let fresh = sibling(path);
    if fs::symlink_metadata(&fresh).is_ok_and(|m| m.file_type().is_symlink()) {
        return Err(io::Error::new(
            io::ErrorKind::PermissionDenied,
            "a link stands at the temporary name",
        ));
    }
    let written = File::create(&fresh)
        .and_then(|mut file| {
            file.write_all(bytes)?;
            file.sync_all()
        })
        .and_then(|()| fs::rename(&fresh, path));
    if written.is_err() {
        // best-effort: the write's own error is the one worth reporting
        let _ = fs::remove_file(&fresh);
    }
    written
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn replaces_the_file_whole_and_leaves_no_sibling() {
        let dir = std::env::temp_dir().join(format!("charnik-durable-{}", std::process::id()));
        let path = dir.join("character.json");
        write_durable(&path, b"first").unwrap();
        write_durable(&path, b"second").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"second");
        assert!(!sibling(&path).exists());
        fs::remove_dir_all(&dir).unwrap();
    }

    /// A folder link inside `root` named `name`, pointing at `target`: a junction on Windows, which
    /// needs no privilege, and a symlink elsewhere.
    fn plant_folder_link(root: &Path, name: &str, target: &Path) -> PathBuf {
        let link = root.join(name);
        #[cfg(windows)]
        {
            let made = std::process::Command::new("cmd")
                .args(["/C", "mklink", "/J"])
                .arg(&link)
                .arg(target)
                .output()
                .unwrap();
            assert!(made.status.success(), "mklink /J failed");
        }
        #[cfg(unix)]
        std::os::unix::fs::symlink(target, &link).unwrap();
        link
    }

    #[test]
    fn a_folder_link_resolves_to_where_it_points_and_new_folders_append() {
        let base = std::env::temp_dir().join(format!("charnik-resolve-{}", std::process::id()));
        let inside = base.join("data");
        let outside = base.join("elsewhere");
        fs::create_dir_all(&inside).unwrap();
        fs::create_dir_all(&outside).unwrap();
        let link = plant_folder_link(&inside, "link", &outside);

        let through = resolve_for_write(&link.join("new").join("file.txt")).unwrap();
        let real_outside = fs::canonicalize(&outside).unwrap();
        assert_eq!(through, real_outside.join("new").join("file.txt"));
        assert!(!through.starts_with(fs::canonicalize(&inside).unwrap()));

        // remove the link itself, never what it points at
        #[cfg(windows)]
        fs::remove_dir(&link).unwrap();
        #[cfg(unix)]
        fs::remove_file(&link).unwrap();
        fs::remove_dir_all(&base).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn a_link_at_the_temporary_name_is_refused() {
        let base = std::env::temp_dir().join(format!("charnik-sibling-{}", std::process::id()));
        fs::create_dir_all(&base).unwrap();
        let victim = base.join("victim.txt");
        fs::write(&victim, b"kept").unwrap();
        let path = base.join("file.json");
        std::os::unix::fs::symlink(&victim, sibling(&path)).unwrap();
        assert!(write_durable(&path, b"x").is_err());
        assert_eq!(fs::read(&victim).unwrap(), b"kept");
        fs::remove_dir_all(&base).unwrap();
    }
}
