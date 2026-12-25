use std::{fs, io, path::{Path, PathBuf}};

use chacha20poly1305::{aead::{Aead, KeyInit, Payload}, XChaCha20Poly1305, XNonce};

use crate::channel::bad;

const NONCE: usize = 24;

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
        let path = self.path(phone)?;
        let mut nonce = [0; NONCE];
        getrandom::fill(&mut nonce).map_err(io::Error::other)?;
        // The phone's name is sealed in, so one phone's file can't stand in for another's.
        let sealed = self
            .cipher
            .encrypt(&XNonce::from(nonce), Payload { msg: text.as_bytes(), aad: phone.as_bytes() })
            .map_err(|_| bad("couldn't encrypt"))?;
        let beside = path.with_extension("tmp");
        fs::write(&beside, [&nonce[..], &sealed].concat())?;
        fs::rename(&beside, &path)
    }

    /// Nothing, if there's nothing or it can't be read: the phone has it all anyway.
    pub fn get(&self, phone: &str) -> Option<String> {
        let saved = fs::read(self.path(phone).ok()?).ok()?;
        let (nonce, sealed) = saved.split_at_checked(NONCE)?;
        let nonce: [u8; NONCE] = nonce.try_into().ok()?;
        let text = self.cipher.decrypt(&XNonce::from(nonce), Payload { msg: sealed, aad: phone.as_bytes() }).ok()?;
        String::from_utf8(text).ok()
    }

    pub fn remove(&self, phone: &str) -> io::Result<()> {
        match fs::remove_file(self.path(phone)?) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        }
    }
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
}
