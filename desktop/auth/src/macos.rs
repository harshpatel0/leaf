//! LocalAuthentication. Its sheet offers your Mac's password wherever Touch ID can't be used, so the caller's prompt is never needed.

use std::sync::mpsc;

use block2::RcBlock;
use objc2::runtime::Bool;
use objc2_foundation::{NSError, NSString};
use objc2_local_authentication::{LAContext, LAError, LAPolicy};

use crate::Request;

pub fn name() -> Result<&'static str, String> {
    // Safety: a fresh context, asked only what it can do.
    unsafe {
        let context = LAContext::new();
        context.canEvaluatePolicy_error(LAPolicy::DeviceOwnerAuthentication).map_err(|e| e.localizedDescription().to_string())?;
        let touch = context.canEvaluatePolicy_error(LAPolicy::DeviceOwnerAuthenticationWithBiometrics).is_ok();
        Ok(if touch { "Touch ID" } else { "your Mac’s password" })
    }
}

pub fn ask(request: &Request) -> Result<bool, String> {
    let (answer, answered) = mpsc::channel();
    let reply = RcBlock::new(move |yes: Bool, error: *mut NSError| {
        // Safety: null, or an error that lives as long as this call.
        let error = unsafe { error.as_ref() };
        let _ = answer.send(match error {
            _ if yes.as_bool() => Ok(true),
            None => Ok(false),
            Some(e) if [LAError::UserCancel, LAError::AppCancel, LAError::SystemCancel, LAError::AuthenticationFailed].iter().any(|kind| kind.0 == e.code()) => Ok(false),
            Some(e) => Err(e.localizedDescription().to_string()),
        });
    });
    // Safety: the context is kept until it has replied.
    unsafe {
        let context = LAContext::new();
        context.evaluatePolicy_localizedReason_reply(LAPolicy::DeviceOwnerAuthentication, &NSString::from_str(request.why), &reply);
        answered.recv().map_err(|_| "Touch ID didn’t answer".to_string())?
    }
}
