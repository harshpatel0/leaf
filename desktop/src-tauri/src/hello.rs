//! Asks the system whether it's really you: Windows Hello, by face, fingerprint or PIN. Others can have theirs here later. Blocks until
//! you've answered, so never on the main thread.

use std::sync::{Mutex, TryLockError};

use tauri::WebviewWindow;

static ASKING: Mutex<()> = Mutex::new(());

/// False: you said no, or it wasn't you. None: it was already asking, about this or something else, and has now been answered. It takes a
/// moment to show, so a second press is easily made, and two at once would both have to be dealt with.
pub fn is_you(window: &WebviewWindow, why: &str) -> Result<Option<bool>, String> {
    let _asking = match ASKING.try_lock() {
        Ok(held) => held,
        Err(TryLockError::Poisoned(held)) => held.into_inner(),
        Err(TryLockError::WouldBlock) => {
            drop(ASKING.lock());
            return Ok(None);
        }
    };
    ask(window, why).map(Some)
}

/// Why it can't be asked, in words for a person.
#[cfg(windows)]
pub fn ready() -> Result<(), String> {
    use windows::Security::Credentials::UI::{UserConsentVerifier, UserConsentVerifierAvailability as Can};
    let can = UserConsentVerifier::CheckAvailabilityAsync().and_then(|asked| asked.join()).map_err(|e| e.message())?;
    match can {
        Can::Available | Can::DeviceBusy => Ok(()),
        Can::DisabledByPolicy => Err("Windows Hello is switched off by whoever manages this computer".into()),
        _ => Err("Set up Windows Hello first, in Windows’ settings under Accounts, Sign-in options".into()),
    }
}

#[cfg(windows)]
fn ask(window: &WebviewWindow, why: &str) -> Result<bool, String> {
    use windows::{
        core::{factory, HSTRING},
        Security::Credentials::UI::{UserConsentVerificationResult as Said, UserConsentVerifier},
        Win32::{Foundation::HWND, System::WinRT::IUserConsentVerifierInterop},
    };
    use windows_future::IAsyncOperation;

    ready()?;
    let window = HWND(window.hwnd().map_err(|e| e.to_string())?.0 as _);
    let answer = || -> windows::core::Result<Said> {
        let hello = factory::<UserConsentVerifier, IUserConsentVerifierInterop>()?;
        // Safety: the window outlives this call, and the answer is of the kind that's asked for.
        let asked: IAsyncOperation<Said> = unsafe { hello.RequestVerificationForWindowAsync(window, &HSTRING::from(why))? };
        asked.join()
    };
    match answer().map_err(|e| e.message())? {
        Said::Verified => Ok(true),
        Said::Canceled => Ok(false),
        Said::RetriesExhausted => Err("Too many tries. Wait a little, or lock Windows and sign in again".into()),
        _ => Err("Windows Hello isn’t working right now".into()),
    }
}

/// Only for trying things out: a LeafDesk that's given to anyone never has it.
#[cfg(not(windows))]
fn pretend() -> Option<String> {
    if cfg!(debug_assertions) { std::env::var("LEAFDESK_PRETEND_HELLO").ok() } else { None }
}

#[cfg(not(windows))]
pub fn ready() -> Result<(), String> {
    pretend().map(|_| ()).ok_or_else(|| "This needs Windows Hello, so it’s only on Windows for now".into())
}

#[cfg(not(windows))]
fn ask(_window: &WebviewWindow, _why: &str) -> Result<bool, String> {
    ready().map(|()| pretend().as_deref() == Some("yes"))
}
