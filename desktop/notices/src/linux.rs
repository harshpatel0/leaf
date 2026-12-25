//! Over D-Bus, to whatever the desktop has for notifications (https://specifications.freedesktop.org/notification-spec/). Some, such as
//! KDE's, have somewhere to type a reply (`inline-reply`). GNOME's hasn't, so there Reply is a button.

use std::{
    collections::HashMap,
    sync::{Arc, Mutex, MutexGuard},
};

use futures_util::StreamExt;
use tokio::sync::OnceCell;
use zbus::{proxy, zvariant::Value, Connection};

use crate::{name_of, pressed, App, Heard, Listener, Notice, OPEN, REPLY};

const INLINE: &str = "inline-reply";

#[proxy(interface = "org.freedesktop.Notifications", default_service = "org.freedesktop.Notifications", default_path = "/org/freedesktop/Notifications", gen_blocking = false)]
trait Desktop {
    fn get_capabilities(&self) -> zbus::Result<Vec<String>>;
    #[allow(clippy::too_many_arguments)]
    fn notify(&self, app_name: &str, replaces_id: u32, app_icon: &str, summary: &str, body: &str, actions: &[&str], hints: HashMap<&str, Value<'_>>, expire_timeout: i32) -> zbus::Result<u32>;
    fn close_notification(&self, id: u32) -> zbus::Result<()>;
    #[zbus(signal)]
    fn action_invoked(&self, id: u32, action_key: String) -> zbus::Result<()>;
    /// KDE's own.
    #[zbus(signal)]
    fn notification_replied(&self, id: u32, text: String) -> zbus::Result<()>;
    #[zbus(signal)]
    fn notification_closed(&self, id: u32, reason: u32) -> zbus::Result<()>;
}

/// Which notice each of the desktop's numbers is.
type Shown = Arc<Mutex<HashMap<u32, String>>>;

fn lock(shown: &Shown) -> MutexGuard<'_, HashMap<u32, String>> {
    shown.lock().unwrap_or_else(|e| e.into_inner())
}

pub struct Notices {
    app: App,
    heard: Listener,
    shown: Shown,
    desktop: OnceCell<(DesktopProxy<'static>, Vec<String>)>,
}

impl Notices {
    pub fn new(app: App, heard: Listener) -> Self {
        Self { app, heard, shown: Shown::default(), desktop: OnceCell::new() }
    }

    async fn desktop(&self) -> zbus::Result<&(DesktopProxy<'static>, Vec<String>)> {
        self.desktop
            .get_or_try_init(|| async {
                let desktop = DesktopProxy::new(&Connection::session().await?).await?;
                let can = desktop.get_capabilities().await?;
                listen(&desktop, self.shown.clone(), self.heard.clone()).await?;
                Ok((desktop, can))
            })
            .await
    }

    pub async fn show(&self, notice: Notice) -> Result<(), String> {
        self.try_show(notice).await.map_err(|e| e.to_string())
    }

    async fn try_show(&self, notice: Notice) -> zbus::Result<()> {
        let (desktop, can) = self.desktop().await?;
        let can = |what: &str| can.iter().any(|c| c == what);
        let names: Vec<String> = notice.actions.iter().map(name_of).collect();
        let mut actions = vec![OPEN, "Open"];
        if notice.reply.is_some() {
            actions.extend([if can(INLINE) { INLINE } else { REPLY }, "Reply"]);
        }
        for (name, action) in names.iter().zip(&notice.actions) {
            actions.extend([name.as_str(), action.title.as_str()]);
        }
        // The desktop shows LeafDesk's name and icon from its .desktop file, which is named after it.
        let mut hints = HashMap::from([("desktop-entry", Value::from(self.app.name.as_str()))]);
        if let Some(picture) = notice.picture.as_ref().and_then(|p| p.to_str()) {
            hints.insert("image-path", Value::from(picture));
        }
        if notice.reply.is_some() {
            hints.insert("category", Value::from("im.received"));
        }
        if let Some(hint) = &notice.reply {
            hints.insert("x-kde-reply-placeholder-text", Value::from(hint.as_str()));
            hints.insert("x-kde-reply-submit-button-text", Value::from("Send"));
        }
        // Some read the text as HTML, and it's from anyone.
        let body = if can("body-markup") { escape(&notice.body) } else { notice.body.clone() };
        let summary = title_of(&notice);
        let before = lock(&self.shown).iter().find(|(_, key)| **key == notice.key).map_or(0, |(id, _)| *id);
        let id = desktop.notify(&self.app.name, before, "leafdesk", &summary, &body, &actions, hints, -1).await?;
        let mut shown = lock(&self.shown);
        shown.remove(&before);
        shown.insert(id, notice.key);
        Ok(())
    }

    pub async fn withdraw(&self, key: &str) {
        let Some((desktop, _)) = self.desktop.get() else { return };
        let Some(id) = lock(&self.shown).iter().find(|(_, k)| *k == key).map(|(id, _)| *id) else { return };
        let _ = desktop.close_notification(id).await;
    }
}

/// It has one line, so the app is on it too.
fn title_of(notice: &Notice) -> String {
    if notice.title.is_empty() { notice.app.clone() } else { format!("{}\u{2003}{}", notice.title, notice.app) }
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

async fn listen(desktop: &DesktopProxy<'static>, shown: Shown, heard: Listener) -> zbus::Result<()> {
    let mut actions = desktop.receive_action_invoked().await?;
    let mut replies = desktop.receive_notification_replied().await?;
    let mut closed = desktop.receive_notification_closed().await?;
    let say = move |shown: &Shown, id: u32, what: Option<Heard>| {
        // Every program's notifications come by here.
        let key = lock(shown).get(&id).cloned();
        if let (Some(key), Some(what)) = (key, what) {
            heard(&key, what);
        }
    };
    tokio::spawn(async move {
        loop {
            // In this order, as a press closes it too.
            tokio::select! {
                biased;
                Some(said) = actions.next() => if let Ok(said) = said.args() {
                    say(&shown, said.id, pressed(&said.action_key, None));
                },
                Some(said) = replies.next() => if let Ok(said) = said.args() {
                    say(&shown, said.id, pressed(REPLY, Some(said.text.clone())));
                },
                Some(said) = closed.next() => if let Ok(said) = said.args() {
                    lock(&shown).remove(&said.id);
                },
                else => break,
            }
        }
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn text_from_others_is_only_text() {
        assert_eq!(escape("<b>1 & 2</b>"), "&lt;b&gt;1 &amp; 2&lt;/b&gt;");
    }
}
