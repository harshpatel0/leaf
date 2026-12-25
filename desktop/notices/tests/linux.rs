//! Against a desktop's notification service made up here, on a bus of its own: one that can take replies, as KDE's can, and one that can't, as GNOME's.
#![cfg(target_os = "linux")]

use std::{
    collections::HashMap,
    process::Stdio,
    sync::{Arc, Mutex},
    time::Duration,
};

use leafdesk_notices::{Action, App, Heard, Notice, Notices};
use tokio::{
    io::{AsyncBufReadExt, BufReader},
    process::Command,
    sync::mpsc,
    time::timeout,
};
use zbus::{connection, interface, object_server::SignalEmitter, zvariant::OwnedValue, Connection};

#[derive(Debug, Clone)]
struct Seen {
    replaces: u32,
    summary: String,
    body: String,
    actions: Vec<String>,
    picture: Option<String>,
}

struct Desktop {
    can: Vec<String>,
    seen: Arc<Mutex<Vec<Seen>>>,
    closed: Arc<Mutex<Vec<u32>>>,
}

#[interface(name = "org.freedesktop.Notifications")]
impl Desktop {
    fn get_capabilities(&self) -> Vec<String> {
        self.can.clone()
    }
    #[allow(clippy::too_many_arguments)]
    fn notify(&self, _app: String, replaces: u32, _icon: String, summary: String, body: String, actions: Vec<String>, hints: HashMap<String, OwnedValue>, _expires: i32) -> u32 {
        let picture = hints.get("image-path").and_then(|v| v.downcast_ref::<String>().ok());
        let mut seen = self.seen.lock().unwrap();
        seen.push(Seen { replaces, summary, body, actions, picture });
        if replaces > 0 { replaces } else { seen.len() as u32 + 40 }
    }
    fn close_notification(&self, id: u32) {
        self.closed.lock().unwrap().push(id);
    }
    #[zbus(signal)]
    async fn action_invoked(emitter: &SignalEmitter<'_>, id: u32, action_key: &str) -> zbus::Result<()>;
    #[zbus(signal)]
    async fn notification_replied(emitter: &SignalEmitter<'_>, id: u32, text: &str) -> zbus::Result<()>;
}

fn chat(body: &str) -> Notice {
    Notice {
        key: "phone chat".into(),
        app: "Messages".into(),
        title: "Mia".into(),
        body: body.into(),
        picture: Some("/tmp/mia.png".into()),
        person: true,
        reply: Some("Reply to Mia".into()),
        actions: vec![Action { index: 3, title: "Mark as read".into() }],
    }
}

/// Changes the bus this whole process uses, so it's one test.
#[tokio::test(flavor = "multi_thread")]
async fn shows_and_hears() {
    let Ok(mut bus) = Command::new("dbus-daemon").args(["--session", "--nofork", "--print-address"]).stdout(Stdio::piped()).kill_on_drop(true).spawn() else {
        return eprintln!("skipped: there's no dbus-daemon");
    };
    let address = BufReader::new(bus.stdout.take().unwrap()).lines().next_line().await.unwrap().unwrap();
    std::env::set_var("DBUS_SESSION_BUS_ADDRESS", &address);

    for inline in [true, false] {
        let (seen, closed) = (Arc::default(), Arc::default());
        let can = if inline { vec!["actions".into(), "body-markup".into(), "inline-reply".into()] } else { vec!["actions".into()] };
        let desktop = Desktop { can, seen: Arc::clone(&seen), closed: Arc::clone(&closed) };
        let service: Connection = connection::Builder::address(address.as_str()).unwrap().name("org.freedesktop.Notifications").unwrap().serve_at("/org/freedesktop/Notifications", desktop).unwrap().build().await.unwrap();
        let emitter = SignalEmitter::new(&service, "/org/freedesktop/Notifications").unwrap();

        let (tell, mut heard) = mpsc::unbounded_channel();
        let notices = Notices::new(App { name: "LeafDesk".into(), id: "x".into() }, move |key, what| tell.send((key.to_string(), what)).unwrap());
        notices.show(chat("Rotto <b>?")).await.unwrap();
        notices.show(chat("Hello?")).await.unwrap();
        let all: Vec<Seen> = seen.lock().unwrap().clone();
        assert_eq!(all[0].summary, "Mia\u{2003}Messages");
        assert_eq!(all[0].body, if inline { "Rotto &lt;b&gt;?" } else { "Rotto <b>?" });
        assert_eq!(all[0].picture.as_deref(), Some("/tmp/mia.png"));
        assert_eq!(all[0].actions, ["default", "Open", if inline { "inline-reply" } else { "reply" }, "Reply", "action:3", "Mark as read"]);
        assert_eq!((all[0].replaces, all[1].replaces), (0, 41), "the second takes the first's place");

        let mut next = async || timeout(Duration::from_secs(5), heard.recv()).await.expect("nothing was heard").unwrap();
        // Another program's.
        Desktop::action_invoked(&emitter, 7, "default").await.unwrap();
        Desktop::action_invoked(&emitter, 41, "action:3").await.unwrap();
        assert_eq!(next().await, ("phone chat".into(), Heard::Action(3)));
        if inline {
            Desktop::notification_replied(&emitter, 41, "On my way").await.unwrap();
            assert_eq!(next().await.1, Heard::Reply("On my way".into()));
        } else {
            Desktop::action_invoked(&emitter, 41, "reply").await.unwrap();
            assert_eq!(next().await.1, Heard::WantsReply);
        }
        Desktop::action_invoked(&emitter, 41, "default").await.unwrap();
        assert_eq!(next().await.1, Heard::Open);

        notices.withdraw("phone chat").await;
        notices.withdraw("phone other").await;
        assert_eq!(*closed.lock().unwrap(), [41]);
        service.close().await.unwrap();
    }
}
