//! First the system's own prompt, through polkit: your desktop draws it, with whatever it signs you in with. That needs our policy
//! installed (the .deb and .rpm do it) and a desktop that runs a polkit agent. Without either, the caller asks for your password and PAM
//! checks it, as a lock screen does.

use std::{
    ffi::{c_char, c_int, c_void, CStr, CString},
    fs,
    process::{Command, Stdio},
};

use libloading::{Library, Symbol};
use zeroize::Zeroize;

use crate::Request;

/// As in linux/com.harshpatel.leafdesk.policy.
const ACTION: &str = "com.harshpatel.leafdesk.unlock";
const TRIES: usize = 3;

/// Linux's sign-in rules take anything for an account with no password, which would make a lock that opens for anyone.
const NO_PASSWORD: &str = "Your account has no password, so there’s nothing to check it against. Set one first";
/// PAM's own flag for the same.
const REFUSE_EMPTY: c_int = 0x1;

/// Only where the system will say (`passwd -S` needs no rights on Debian and Ubuntu). Elsewhere PAM's flag stops it.
fn passwordless() -> bool {
    let said = Command::new("passwd").arg("-S").env("LC_ALL", "C").stderr(Stdio::null()).output();
    said.is_ok_and(|said| said.status.success() && String::from_utf8_lossy(&said.stdout).split_whitespace().nth(1) == Some("NP"))
}

pub fn name() -> Result<&'static str, String> {
    if passwordless() {
        return Err(NO_PASSWORD.into());
    }
    if installed() {
        return Ok("your system sign-in");
    }
    pam().map(|_| "your password").map_err(|_| "This computer has no way to check that it’s you".into())
}

pub fn ask(request: &Request) -> Result<bool, String> {
    // Before polkit too, which goes by the same rules.
    if passwordless() {
        return Err(NO_PASSWORD.into());
    }
    if installed() {
        if let Some(answer) = polkit() {
            return Ok(answer);
        }
    }
    password(request)
}

/// Whether polkit knows our action.
fn installed() -> bool {
    Command::new("pkaction").args(["--action-id", ACTION]).stdout(Stdio::null()).stderr(Stdio::null()).status().is_ok_and(|status| status.success())
}

/// None: it couldn't ask, as there's no agent to draw the prompt.
fn polkit() -> Option<bool> {
    // With when it started and whose it is, so another process can't take its number meanwhile.
    let pid = std::process::id();
    let stat = fs::read_to_string("/proc/self/stat").ok()?;
    let started = stat.rsplit_once(')')?.1.split_whitespace().nth(19)?.to_string();
    // Safety: it can't fail.
    let uid = unsafe { libc::getuid() };
    let status = Command::new("pkcheck")
        .args(["--action-id", ACTION, "--allow-user-interaction", "--process", &format!("{pid},{started},{uid}")])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .ok()?;
    match status.code()? {
        0 => Some(true),
        // Refused, or you closed it.
        1 | 3 => Some(false),
        _ => None,
    }
}

fn password(request: &Request) -> Result<bool, String> {
    let user = user()?;
    let mut wrong = None;
    for _ in 0..TRIES {
        let Some(password) = request.prompt.password(request.why, wrong) else { return Ok(false) };
        if check(&user, &password)? {
            return Ok(true);
        }
        wrong = Some("That isn’t it. Try again");
    }
    Err("Too many tries. Wait a little, then try again".into())
}

fn user() -> Result<CString, String> {
    // Safety: the record is read straight away, and copied.
    unsafe {
        let record = libc::getpwuid(libc::getuid());
        if record.is_null() {
            return Err("This computer doesn’t say who you are".into());
        }
        Ok(CStr::from_ptr((*record).pw_name).to_owned())
    }
}

#[repr(C)]
struct Message {
    style: c_int,
    text: *const c_char,
}

#[repr(C)]
struct Response {
    text: *mut c_char,
    code: c_int,
}

#[repr(C)]
struct Conversation {
    talk: unsafe extern "C" fn(c_int, *mut *const Message, *mut *mut Response, *mut c_void) -> c_int,
    data: *mut c_void,
}

const SUCCESS: c_int = 0;
const CONVERSATION_ERROR: c_int = 19;
/// A question whose answer isn't shown: the password.
const HIDDEN: c_int = 1;

/// PAM's questions, answered with the password. It frees what it's given.
unsafe extern "C" fn talk(count: c_int, messages: *mut *const Message, responses: *mut *mut Response, data: *mut c_void) -> c_int {
    if count <= 0 || count > 32 {
        return CONVERSATION_ERROR;
    }
    let answers = libc::calloc(count as usize, size_of::<Response>()).cast::<Response>();
    if answers.is_null() {
        return CONVERSATION_ERROR;
    }
    for index in 0..count as usize {
        let message = *messages.add(index);
        if (*message).style == HIDDEN {
            (*answers.add(index)).text = libc::strdup(data.cast::<c_char>());
        }
    }
    *responses = answers;
    SUCCESS
}

fn pam() -> Result<Library, String> {
    // Safety: the system's own library, which does nothing on being loaded.
    unsafe { Library::new("libpam.so.0") }.map_err(|e| e.to_string())
}

/// The service whose rules are used: what each family of Linux keeps its sign-in rules under.
fn service() -> &'static CStr {
    let has = |name: &str| fs::metadata(format!("/etc/pam.d/{name}")).is_ok();
    if has("common-auth") { c"common-auth" } else if has("system-auth") { c"system-auth" } else { c"login" }
}

fn check(user: &CStr, password: &str) -> Result<bool, String> {
    type Start = unsafe extern "C" fn(*const c_char, *const c_char, *const Conversation, *mut *mut c_void) -> c_int;
    type Call = unsafe extern "C" fn(*mut c_void, c_int) -> c_int;
    let library = pam()?;
    let mut secret = CString::new(password).map_err(|_| "A password can’t have that in it".to_string())?.into_bytes_with_nul();
    let conversation = Conversation { talk, data: secret.as_mut_ptr().cast() };
    // Safety: PAM's own functions with their own shapes, and everything they point at outlives the calls.
    let result = unsafe {
        let load = |name: &[u8]| -> Result<Symbol<Call>, String> { library.get(name).map_err(|e| e.to_string()) };
        let start: Symbol<Start> = library.get(b"pam_start\0").map_err(|e| e.to_string())?;
        let (authenticate, end) = (load(b"pam_authenticate\0")?, load(b"pam_end\0")?);
        let mut handle = std::ptr::null_mut();
        if start(service().as_ptr(), user.as_ptr(), &conversation, &mut handle) != SUCCESS {
            Err("This computer couldn’t check your password".to_string())
        } else {
            let status = authenticate(handle, REFUSE_EMPTY);
            end(handle, status);
            Ok(status == SUCCESS)
        }
    };
    secret.zeroize();
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_wrong_password_is_not_you() {
        // Only where there's PAM to ask.
        if pam().is_err() {
            return;
        }
        assert_eq!(check(&user().unwrap(), "certainly not the password"), Ok(false));
    }
}
