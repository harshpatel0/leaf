mod pretend;

use std::{sync::mpsc, time::Duration};

use leafdesk_mirror::{lock, pair_by_code, pair_by_qr, unlock, Adb, Desktop, Input, Options, PairingCode, Screen, Unlocked};
use pretend::{Phone, Shared};

const SERIAL: &str = "adb-SERIAL1-abc._adb-tls-connect._tcp";

async fn with(phone: Phone) -> (Adb, Shared) {
    let (phone, port) = pretend::start(phone, 0).await;
    (Adb::at("no-adb-here".into(), port), phone)
}

fn paired() -> Phone {
    Phone { paired: true, awake: true, ..Phone::default() }
}

const PLAIN: Options = Options { size: 1600, rate: 8_000_000, sound: false, desktop: None };

#[tokio::test]
async fn finds_a_phone_by_its_own_name() {
    let (adb, _) = with(paired()).await;
    let phones = adb.phones().await.unwrap();
    assert_eq!(phones.len(), 1);
    assert_eq!((phones[0].hardware.as_str(), phones[0].name.as_str(), phones[0].wireless), ("SERIAL1", "Sam’s Pixel", true));
}

#[tokio::test]
async fn shows_the_picture_and_sends_what_you_do() {
    let size = [&0x8000_0000u32.to_be_bytes()[..], &720u32.to_be_bytes(), &1600u32.to_be_bytes()].concat();
    let frame = [&(1u64 << 61).to_be_bytes()[..], &3u32.to_be_bytes(), &[9, 8, 7]].concat();
    let (adb, phone) = with(Phone { pieces: vec![size.clone(), frame.clone()], sound: true, ..paired() }).await;
    let server = vec![5; 200_000];
    let screen = Screen::open(&adb, SERIAL, &server, &Options { sound: true, ..PLAIN }).await.unwrap();
    assert_eq!(screen.name, "Pixel 8");
    let control = screen.control.clone();
    let (give, got) = mpsc::channel();
    let playing = tokio::spawn(screen.play(move |piece| give.send(piece).is_ok()));
    control.send(&[Input::Notifications, Input::Rotate]).await.unwrap();
    tokio::time::sleep(Duration::from_millis(400)).await;
    let pieces: Vec<Vec<u8>> = got.try_iter().collect();
    assert!(pieces.contains(&[&[0][..], &size].concat()));
    assert!(pieces.contains(&[&[0][..], &frame].concat()));
    assert!(pieces.iter().any(|piece| piece[0] == 1 && piece.ends_with(&[1, 2, 3, 4])));
    {
        let phone = phone.lock().unwrap();
        assert_eq!(phone.pushed, server);
        assert_eq!(phone.heard, [5, 11]);
    }
    playing.abort();
}

#[tokio::test]
async fn shows_a_desktop_and_opens_apps_on_it() {
    let (adb, phone) = with(paired()).await;
    let desktop = Some(Desktop { width: 1280, height: 720, dpi: 160, bare: false });
    let screen = Screen::open(&adb, SERIAL, &[0], &Options { desktop, ..PLAIN }).await.unwrap();
    assert!(phone.lock().unwrap().commands.last().unwrap().contains(" new_display=1280x720/160 flex_display=true "));

    let control = &screen.control;
    control.open_app("Camera").await.unwrap();
    assert_eq!(control.open_app("Nothing").await.unwrap_err(), "Your phone has no app called “Nothing”");
    assert_eq!(control.open_app("Clo").await.unwrap_err(), "Which one? Clock, Clockwork puzzles with a very long name");
    phone.lock().unwrap().heard.clear();
    control.open_app("clock").await.unwrap();
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert!(phone.lock().unwrap().heard.ends_with(b"\x10\x11com.android.clock"));
}

#[tokio::test]
async fn says_why_there_is_no_picture() {
    let (adb, _) = with(Phone { trouble: Some("Could not create the display"), ..paired() }).await;
    let why = Screen::open(&adb, SERIAL, &[0], &PLAIN).await.err().unwrap();
    assert_eq!(why, "Your phone couldn’t share its screen: Could not create the display");
}

#[tokio::test]
async fn pairs_by_either_code() {
    let (adb, phone) = with(Phone::default()).await;
    assert!(pair_by_code(&adb, "12345", None).await.is_err());
    assert!(pair_by_code(&adb, "999999", None).await.is_err());
    pair_by_code(&adb, "123 456", None).await.unwrap();

    phone.lock().unwrap().paired = false;
    let code = PairingCode::new().unwrap();
    assert!(pair_by_qr(&adb, &code, Duration::from_millis(100)).await.is_err());
    phone.lock().unwrap().scanned = Some(code.name().into());
    pair_by_qr(&adb, &code, Duration::from_secs(5)).await.unwrap();
}

async fn unlocking(phone: Phone, pin: Option<&str>) -> (Unlocked, Shared) {
    let (adb, phone) = with(phone).await;
    let screen = Screen::open(&adb, SERIAL, &[0], &PLAIN).await.unwrap();
    (unlock(&adb, SERIAL, &screen.control, pin).await.unwrap(), phone)
}

#[tokio::test]
async fn unlocks_with_a_pin() {
    let locked = || Phone { pin: Some("2580"), locked: true, awake: false, ..paired() };
    assert_eq!(unlocking(locked(), None).await.0, Unlocked::NeedsPin);

    let (how, phone) = unlocking(locked(), Some("2580")).await;
    assert_eq!(how, Unlocked::OpenWithPin);
    // Never where others on the phone could read it.
    assert!(!phone.lock().unwrap().commands.iter().any(|command| command.contains("2580")));

    // It opened by itself, so Enter isn't sent too: that would press whatever's open.
    let (how, phone) = unlocking(Phone { eager: true, ..locked() }, Some("2580")).await;
    assert_eq!((how, phone.lock().unwrap().tries), (Unlocked::OpenWithPin, 1));
    assert!(!phone.lock().unwrap().heard.windows(5).any(|part| part == [0, 0, 0, 0, 66]));

    let (how, phone) = unlocking(locked(), Some("1111")).await;
    assert_eq!((how, phone.lock().unwrap().tries), (Unlocked::Wrong, 1));
}

#[tokio::test]
async fn only_types_a_pin_when_one_is_wanted() {
    let (how, phone) = unlocking(Phone { locked: true, ..paired() }, Some("2580")).await;
    assert_eq!(how, Unlocked::Open);
    assert!(phone.lock().unwrap().heard.is_empty());
    let (how, phone) = unlocking(Phone { pin: Some("2580"), ..paired() }, Some("2580")).await;
    assert_eq!(how, Unlocked::Open);
    assert!(phone.lock().unwrap().heard.is_empty());
}

#[tokio::test]
async fn locks_to_try_a_pin() {
    let open = || Phone { pin: Some("2580"), ..paired() };
    let (adb, phone) = with(open()).await;
    assert!(lock(&adb, SERIAL).await.unwrap() && phone.lock().unwrap().locked);
    // Already: its power button would only wake it.
    let (adb, phone) = with(Phone { locked: true, ..open() }).await;
    assert!(lock(&adb, SERIAL).await.unwrap() && phone.lock().unwrap().awake);
    let (adb, phone) = with(Phone { slow: true, ..open() }).await;
    assert!(!lock(&adb, SERIAL).await.unwrap() && phone.lock().unwrap().awake);
}
