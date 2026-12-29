//! Whether it's really you: the question is leafdesk-auth's (../../auth). This gives it our window, and our own password box for where
//! the system has none (ui/parts/PasswordPrompt.tsx).

use std::{
    sync::{mpsc, Mutex, MutexGuard},
    time::Duration,
};

use leafdesk_auth::{Prompt, Request, Zeroizing};
use serde_json::json;
use tauri::{Emitter, Manager, State, WebviewWindow};

pub use leafdesk_auth::name;

/// Long enough to go and find it.
const WAIT: Duration = Duration::from_secs(120);

/// Who's waiting for the password box, and which window's it is.
#[derive(Default)]
pub struct Waiting(Mutex<Option<(String, mpsc::Sender<Option<Zeroizing<String>>>)>>);

impl Waiting {
    fn lock(&self) -> MutexGuard<'_, Option<(String, mpsc::Sender<Option<Zeroizing<String>>>)>> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

struct Box<'a>(&'a WebviewWindow);

impl Prompt for Box<'_> {
    fn password(&self, why: &str, wrong: Option<&str>) -> Option<Zeroizing<String>> {
        let (answer, answered) = mpsc::channel();
        *self.0.state::<Waiting>().lock() = Some((self.0.label().to_string(), answer));
        self.0.emit_to(self.0.label(), "password", json!({ "why": why, "wrong": wrong })).ok()?;
        answered.recv_timeout(WAIT).ok().flatten()
    }
}

/// As `leafdesk_auth::ask`. Blocks, so never on the main thread.
pub fn is_you(window: &WebviewWindow, why: &str) -> Result<Option<bool>, String> {
    #[cfg(windows)]
    let handle = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
    #[cfg(not(windows))]
    let handle = 0;
    leafdesk_auth::ask(&Request { why, window: handle, prompt: &Box(window) })
}

/// From the password box: what you typed, or nothing if you closed it. Only the window that was asked can answer.
#[tauri::command]
pub fn password_answer(window: WebviewWindow, waiting: State<Waiting>, password: Option<String>) {
    let password = password.map(Zeroizing::new);
    let mut asked = waiting.lock();
    if asked.as_ref().is_some_and(|(label, _)| label == window.label()) {
        if let Some((_, answer)) = asked.take() {
            let _ = answer.send(password);
        }
    }
}
