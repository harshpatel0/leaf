use std::{fs, io, path::{Path, PathBuf}};

use chacha20poly1305::{aead::{Aead, KeyInit, Payload}, XChaCha20Poly1305, XNonce};

use sha2::{Digest, Sha256};

use crate::channel::bad;

const NONCE: usize = 24;
/// Every app someone has, a few times over: a new icon has a new name.
const MOST_PICTURES: usize = 1500;

#[derive(Clone, Debug, PartialEq)]
pub struct KeptPicture {
    /// As the web names them ("image/png").
    pub kind: String,
    /// It came over Bluetooth, smaller than it is.
    pub small: bool,
    pub bytes: Vec<u8>,
}

/// What each phone last sent, encrypted: notes and all are in it. The key lives in the system's keychain.
#[derive(Clone)]
pub struct Cache {
    folder: PathBuf,
    cipher: XChaCha20Poly1305,
}

impl Cache {
    pub fn new_key() -> io::Result<[u8; 32]> {
        let mut key = [0; 32];
        getrandom::fill(&mut key).map_err(io::Error::other)?;
        Ok(key)
    }

    pub fn open(folder: &Path, key: &[u8; 32]) -> io::Result<Self> {
        fs::create_dir_all(folder)?;
        Ok(Self { folder: folder.into(), cipher: XChaCha20Poly1305::new(key.into()) })
    }

    /// Phones are named by the hex of their key, so nothing else is let near a path.
    fn path(&self, phone: &str) -> io::Result<PathBuf> {
        if phone.is_empty() || !phone.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(bad("not a phone"));
        }
        Ok(self.folder.join(phone))
    }

    pub fn put(&self, phone: &str, text: &str) -> io::Result<()> {
        self.write(&self.path(phone)?, phone, text.as_bytes())
    }

    /// Nothing, if there's nothing or it can't be read: the phone has it all anyway.
    pub fn get(&self, phone: &str) -> Option<String> {
        String::from_utf8(self.read(&self.path(phone).ok()?, phone)?).ok()
    }

    /// Keeps one of the phone's pictures, by a name of any kind. The oldest go once there are too many.
    pub fn put_picture(&self, phone: &str, name: &str, picture: &KeptPicture) -> io::Result<()> {
        let folder = self.pictures(phone)?;
        fs::create_dir_all(&folder)?;
        let mut kept: Vec<_> = fs::read_dir(&folder)?.flatten().filter_map(|file| Some((file.metadata().ok()?.modified().ok()?, file.path()))).collect();
        if kept.len() >= MOST_PICTURES {
            kept.sort();
            for (_, oldest) in kept.iter().take(MOST_PICTURES / 10) {
                let _ = fs::remove_file(oldest);
            }
        }
        let head = format!("{} {}\n", if picture.small { "small" } else { "full" }, picture.kind);
        self.write(&folder.join(hashed(name)), &format!("{phone} {name}"), &[head.as_bytes(), &picture.bytes].concat())
    }

    pub fn picture(&self, phone: &str, name: &str) -> Option<KeptPicture> {
        let all = self.read(&self.pictures(phone).ok()?.join(hashed(name)), &format!("{phone} {name}"))?;
        let end = all.iter().position(|&b| b == b'\n')?;
        let (size, kind) = std::str::from_utf8(&all[..end]).ok()?.split_once(' ')?;
        Some(KeptPicture { kind: kind.into(), small: size == "small", bytes: all[end + 1..].to_vec() })
    }

    /// All there is of it.
    pub fn remove(&self, phone: &str) -> io::Result<()> {
        for gone in [fs::remove_dir_all(self.pictures(phone)?), fs::remove_file(self.path(phone)?)] {
            match gone {
                Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
                _ => {}
            }
        }
        Ok(())
    }

    fn pictures(&self, phone: &str) -> io::Result<PathBuf> {
        Ok(self.path(phone)?.with_extension("pictures"))
    }

    /// What it's for is sealed in, so one phone's file can't stand in for another's.
    fn write(&self, path: &Path, of: &str, what: &[u8]) -> io::Result<()> {
        let mut nonce = [0; NONCE];
        getrandom::fill(&mut nonce).map_err(io::Error::other)?;
        let sealed = self.cipher.encrypt(&XNonce::from(nonce), Payload { msg: what, aad: of.as_bytes() }).map_err(|_| bad("couldn't encrypt"))?;
        let beside = path.with_extension("tmp");
        fs::write(&beside, [&nonce[..], &sealed].concat())?;
        fs::rename(&beside, path)
    }

    fn read(&self, path: &Path, of: &str) -> Option<Vec<u8>> {
        let saved = fs::read(path).ok()?;
        let (nonce, sealed) = saved.split_at_checked(NONCE)?;
        let nonce: [u8; NONCE] = nonce.try_into().ok()?;
        self.cipher.decrypt(&XNonce::from(nonce), Payload { msg: sealed, aad: of.as_bytes() }).ok()
    }
}

fn hashed(name: &str) -> String {
    Sha256::digest(name.as_bytes()).iter().map(|b| format!("{b:02x}")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_right_key_and_phone_read_it() {
        let folder = tempfile::tempdir().unwrap();
        let key = Cache::new_key().unwrap();
        let cache = Cache::open(folder.path(), &key).unwrap();
        cache.put("ab12", "gate code 4417").unwrap();
        assert_eq!(cache.get("ab12").as_deref(), Some("gate code 4417"));
        let raw = fs::read(folder.path().join("ab12")).unwrap();
        assert!(!raw.windows(4).any(|w| w == b"4417"));

        assert_eq!(Cache::open(folder.path(), &Cache::new_key().unwrap()).unwrap().get("ab12"), None);
        fs::copy(folder.path().join("ab12"), folder.path().join("cd34")).unwrap();
        assert_eq!(cache.get("cd34"), None);
        assert!(cache.put("../out", "x").is_err());
        cache.remove("ab12").unwrap();
        cache.remove("ab12").unwrap();
        assert_eq!(cache.get("ab12"), None);
    }

    #[test]
    fn keeps_pictures_with_the_phone_they_are_of() {
        let folder = tempfile::tempdir().unwrap();
        let cache = Cache::open(folder.path(), &Cache::new_key().unwrap()).unwrap();
        let icon = KeptPicture { kind: "image/png".into(), small: true, bytes: b"\x89PNG\n\n".to_vec() };
        cache.put("ab12", "{}").unwrap();
        cache.put_picture("ab12", "file:///icons/a.png", &icon).unwrap();
        assert_eq!(cache.picture("ab12", "file:///icons/a.png"), Some(icon));
        assert_eq!(cache.picture("ab12", "file:///icons/b.png"), None);
        assert_eq!(cache.picture("cd34", "file:///icons/a.png"), None);
        cache.remove("ab12").unwrap();
        assert_eq!(cache.picture("ab12", "file:///icons/a.png"), None);
    }
}
