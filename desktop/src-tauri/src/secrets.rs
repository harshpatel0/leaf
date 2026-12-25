//! Where LeafDesk's secrets are: in the system's keychain. Someone who can't or won't use one may keep them in a plain file instead, which
//! is never recommended: only once they've typed that they accept the risks (ui/KeyStorage.tsx), and it can be undone.

use std::{
    collections::BTreeMap,
    fs, io,
    io::Write,
    path::{Path, PathBuf},
    sync::{OnceLock, RwLock, RwLockReadGuard},
};

use base64::{prelude::BASE64_STANDARD, Engine};

const SERVICE: &str = "LeafDesk";
/// What has to be typed. The window shows it (`ACCEPT` in ui/KeyStorage.tsx).
const ACCEPT: &str = "I accept the risks";

/// The file's place. That it's there is what says it's used.
static FILE: OnceLock<PathBuf> = OnceLock::new();
/// Held while secrets move from one place to the other, so none is written to the place they've left.
static MOVING: RwLock<()> = RwLock::new(());

type Kept = BTreeMap<String, String>;

/// Before anything else here.
pub fn set_up(folder: &Path) {
    let _ = FILE.set(folder.join("unprotected-keys.json"));
}

fn file() -> Option<&'static Path> {
    FILE.get().map(PathBuf::as_path).filter(|path| path.exists())
}

pub fn in_file() -> bool {
    file().is_some()
}

fn still() -> RwLockReadGuard<'static, ()> {
    MOVING.read().unwrap_or_else(|e| e.into_inner())
}

fn read(path: &Path) -> io::Result<Kept> {
    serde_json::from_slice(&fs::read(path)?).map_err(io::Error::other)
}

/// All or nothing, and for this account only, as far as the system can see to that.
fn write(path: &Path, kept: &Kept) -> io::Result<()> {
    let new = path.with_extension("new");
    let _ = fs::remove_file(&new);
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let mut made = options.open(&new)?;
    made.write_all(&serde_json::to_vec(kept)?)?;
    made.sync_all()?;
    drop(made);
    fs::rename(new, path)
}

pub fn from_keychain(name: &str) -> Result<Option<Vec<u8>>, String> {
    match keyring::Entry::new(SERVICE, name).and_then(|entry| entry.get_secret()) {
        Ok(secret) => Ok(Some(secret)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

pub fn to_keychain(name: &str, secret: &[u8]) -> Result<(), String> {
    keyring::Entry::new(SERVICE, name).and_then(|entry| entry.set_secret(secret)).map_err(|e| e.to_string())
}

pub fn out_of_keychain(name: &str) -> Result<(), String> {
    match keyring::Entry::new(SERVICE, name).and_then(|entry| entry.delete_credential()) {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// `writing`: only one at a time, since the whole file is written.
fn change(path: &Path, change: impl FnOnce(&mut Kept)) -> Result<(), String> {
    static WRITING: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _one = WRITING.lock().unwrap_or_else(|e| e.into_inner());
    let mut kept = read(path).map_err(|e| e.to_string())?;
    change(&mut kept);
    write(path, &kept).map_err(|e| e.to_string())
}

/// None: there's none by that name. Can wait on the person, if the system asks them to unlock its keychain.
pub fn get(name: &str) -> Result<Option<Vec<u8>>, String> {
    let _still = still();
    let Some(path) = file() else { return from_keychain(name) };
    let kept = read(path).map_err(|e| e.to_string())?;
    kept.get(name).map(|secret| BASE64_STANDARD.decode(secret).map_err(|e| e.to_string())).transpose()
}

pub fn set(name: &str, secret: &[u8]) -> Result<(), String> {
    let _still = still();
    match file() {
        Some(path) => change(path, |kept| {
            kept.insert(name.into(), BASE64_STANDARD.encode(secret));
        }),
        None => to_keychain(name, secret),
    }
}

pub fn delete(name: &str) -> Result<(), String> {
    let _still = still();
    match file() {
        Some(path) => change(path, |kept| {
            kept.remove(name);
        }),
        None => out_of_keychain(name),
    }
}

/// From the keychain to a file. `names`: every secret there may be. Those a broken keychain won't give up are left behind.
pub fn move_to_file(accepted: &str, names: &[String]) -> Result<(), String> {
    if accepted.trim() != ACCEPT {
        return Err(format!("Type “{ACCEPT}” first"));
    }
    let _moving = MOVING.write().unwrap_or_else(|e| e.into_inner());
    if in_file() {
        return Ok(());
    }
    let mut kept = Kept::new();
    for name in names {
        if let Some(secret) = from_keychain(name)? {
            kept.insert(name.clone(), BASE64_STANDARD.encode(secret));
        }
    }
    let path = FILE.get().ok_or("LeafDesk is still starting")?;
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder).map_err(|e| e.to_string())?;
    }
    write(path, &kept).map_err(|e| e.to_string())?;
    for name in kept.keys() {
        let _ = out_of_keychain(name);
    }
    Ok(())
}

/// Back to where they belong. The file only goes once the keychain has them all.
pub fn move_to_keychain() -> Result<(), String> {
    let _moving = MOVING.write().unwrap_or_else(|e| e.into_inner());
    let Some(path) = file() else { return Ok(()) };
    for (name, secret) in read(path).map_err(|e| e.to_string())? {
        to_keychain(&name, &BASE64_STANDARD.decode(secret).map_err(|e| e.to_string())?)?;
    }
    fs::remove_file(path).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// One test, as the place is one for the whole program.
    #[test]
    fn a_file_only_once_its_risks_are_accepted() {
        let folder = std::env::temp_dir().join(format!("leafdesk-secrets-{}", std::process::id()));
        set_up(&folder);
        for not_quite in ["", "yes", "i accept"] {
            assert!(move_to_file(not_quite, &[]).is_err());
            assert!(!in_file());
        }
        move_to_file(ACCEPT, &[]).unwrap();
        assert!(in_file());
        assert_eq!(get("one"), Ok(None));
        set("one", b"\x00secret").unwrap();
        set("two", b"2").unwrap();
        delete("two").unwrap();
        assert_eq!(get("one"), Ok(Some(b"\x00secret".to_vec())));
        assert_eq!(get("two"), Ok(None));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(file().unwrap()).unwrap().permissions().mode() & 0o777, 0o600);
        }
        fs::remove_dir_all(folder).unwrap();
    }
}
