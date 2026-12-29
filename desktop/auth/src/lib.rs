//! "I need to know it's you": ask, and get yes or no. How it's asked is this crate's business.
//!
//! - Windows: Windows Hello, by face, fingerprint or PIN.
//! - macOS: Touch ID, or your Mac's password where there's none.
//! - Linux: the system's own prompt (polkit). Where there isn't one, the caller's, and your password is checked by PAM.
//!
//! Everything blocks until you've answered, so never on the main thread.

use std::sync::{Mutex, TryLockError};

pub use zeroize::Zeroizing;

#[cfg(target_os = "linux")]
#[path = "linux.rs"]
mod system;
#[cfg(target_os = "macos")]
#[path = "macos.rs"]
mod system;
#[cfg(windows)]
#[path = "windows.rs"]
mod system;
#[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
#[path = "none.rs"]
mod system;

/// What you're asked for a password with, when the system has no prompt of its own.
pub trait Prompt {
    /// Why it's asking, and what was wrong with the last answer. None: you closed it.
    fn password(&self, why: &str, wrong: Option<&str>) -> Option<Zeroizing<String>>;
}

/// What the request is about.
pub struct Request<'a> {
    /// In a few words, such as "See your phone's photos".
    pub why: &'a str,
    /// The window it's for, on Windows: its `HWND`. Elsewhere the system finds its own place.
    pub window: isize,
    /// Only used when the system can't ask.
    pub prompt: &'a dyn Prompt,
}

static ASKING: Mutex<()> = Mutex::new(());

/// False: you said no, or it wasn't you. None: it was already asking, about this or something else, and has now been answered. It takes a
/// moment to show, so a second press is easily made, and two at once would both have to be dealt with.
pub fn ask(request: &Request) -> Result<Option<bool>, String> {
    let _asking = match ASKING.try_lock() {
        Ok(held) => held,
        Err(TryLockError::Poisoned(held)) => held.into_inner(),
        Err(TryLockError::WouldBlock) => {
            drop(ASKING.lock());
            return Ok(None);
        }
    };
    if let Some(answer) = pretend() {
        return Ok(Some(answer == "yes"));
    }
    system::ask(request).map(Some)
}

/// What it's called here, to say what's about to happen: "Windows Hello", "Touch ID", "your password". An error says why nothing can be
/// asked, in words for a person.
pub fn name() -> Result<&'static str, String> {
    if pretend().is_some() {
        return Ok("your password");
    }
    system::name()
}

/// Only for trying things out: a build that's given to anyone never has it.
fn pretend() -> Option<String> {
    if cfg!(debug_assertions) { std::env::var("LEAFDESK_PRETEND_HELLO").ok() } else { None }
}
