use windows::{
    core::{factory, HSTRING},
    Security::Credentials::UI::{UserConsentVerificationResult as Said, UserConsentVerifier, UserConsentVerifierAvailability as Can},
    Win32::{Foundation::HWND, System::WinRT::IUserConsentVerifierInterop},
};
use windows_future::IAsyncOperation;

use crate::Request;

pub fn name() -> Result<&'static str, String> {
    let can = UserConsentVerifier::CheckAvailabilityAsync().and_then(|asked| asked.join()).map_err(|e| e.message())?;
    match can {
        Can::Available | Can::DeviceBusy => Ok("Windows Hello"),
        Can::DisabledByPolicy => Err("Windows Hello is switched off by whoever manages this computer".into()),
        _ => Err("Set up Windows Hello first, in Windows’ settings under Accounts, Sign-in options".into()),
    }
}

pub fn ask(request: &Request) -> Result<bool, String> {
    name()?;
    let window = HWND(request.window as _);
    let answer = || -> windows::core::Result<Said> {
        let hello = factory::<UserConsentVerifier, IUserConsentVerifierInterop>()?;
        // Safety: the window outlives this call, and the answer is of the kind that's asked for.
        let asked: IAsyncOperation<Said> = unsafe { hello.RequestVerificationForWindowAsync(window, &HSTRING::from(request.why))? };
        asked.join()
    };
    match answer().map_err(|e| e.message())? {
        Said::Verified => Ok(true),
        Said::Canceled => Ok(false),
        Said::RetriesExhausted => Err("Too many tries. Wait a little, or lock Windows and sign in again".into()),
        _ => Err("Windows Hello isn’t working right now".into()),
    }
}
