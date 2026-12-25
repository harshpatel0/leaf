use std::{fs, io, path::{Path, PathBuf}};

use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

use crate::channel::{bad, new_keypair};

/// This computer's own key. The private half is kept by the caller in the system's keychain, and nowhere else.
pub struct Identity {
    pub private: Zeroizing<Vec<u8>>,
    pub public: Vec<u8>,
}

impl Identity {
    pub fn create() -> io::Result<Self> {
        let made = new_keypair()?;
        Ok(Self { private: Zeroizing::new(made.private), public: made.public })
    }

    /// As one value to put in the keychain.
    pub fn to_bytes(&self) -> Zeroizing<Vec<u8>> {
        Zeroizing::new([self.private.as_slice(), self.public.as_slice()].concat())
    }

    pub fn from_bytes(bytes: &[u8]) -> io::Result<Self> {
        if bytes.len() != 64 {
            return Err(bad("the saved key is damaged"));
        }
        Ok(Self { private: Zeroizing::new(bytes[..32].to_vec()), public: bytes[32..].to_vec() })
    }
}

/// A short name for a key, for telling phones apart. Not a proof of anything.
pub fn id_of(key: &[u8]) -> String {
    hex::encode(&key[..key.len().min(8)])
}

/// A paired phone. Nothing here is secret.
#[derive(Clone, Serialize, Deserialize)]
pub struct Phone {
    pub id: String,
    pub name: String,
    #[serde(with = "hex")]
    pub key: Vec<u8>,
    /// It has said it can be reached over Bluetooth.
    #[serde(default)]
    pub nearby: bool,
}

/// The paired phones, in one file.
pub(crate) struct Phones {
    path: PathBuf,
    pub list: Vec<Phone>,
}

impl Phones {
    /// A damaged file is an error, not a fresh start: that would silently forget every phone.
    pub fn open(folder: &Path) -> io::Result<Self> {
        fs::create_dir_all(folder)?;
        let path = folder.join("phones.json");
        let list = match fs::read(&path) {
            Ok(bytes) => serde_json::from_slice(&bytes).map_err(|e| bad(format!("{} is damaged: {e}", path.display())))?,
            Err(e) if e.kind() == io::ErrorKind::NotFound => Vec::new(),
            Err(e) => return Err(e),
        };
        Ok(Self { path, list })
    }

    pub fn put(&mut self, phone: Phone) -> io::Result<()> {
        self.list.retain(|p| p.id != phone.id);
        self.list.push(phone);
        self.write()
    }

    pub fn set_nearby(&mut self, id: &str, on: bool) -> io::Result<()> {
        match self.list.iter_mut().find(|p| p.id == id) {
            Some(phone) if phone.nearby != on => phone.nearby = on,
            _ => return Ok(()),
        }
        self.write()
    }

    pub fn remove(&mut self, id: &str) -> io::Result<()> {
        self.list.retain(|p| p.id != id);
        self.write()
    }

    /// Written beside the old file and moved over it, so a crash can't leave half a file.
    fn write(&self) -> io::Result<()> {
        let beside = self.path.with_extension("tmp");
        fs::write(&beside, serde_json::to_vec_pretty(&self.list)?)?;
        fs::rename(&beside, &self.path)
    }
}
