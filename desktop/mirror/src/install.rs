//! Puts an app on the phone, as `adb install` does (adb's client/adb_install.cpp).

use std::time::Duration;

use serde::Serialize;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    time::timeout,
};

use crate::{Adb, Outcome};

const PIECE: usize = 64 * 1024;
/// For one piece to be taken.
const STUCK: Duration = Duration::from_secs(30);
/// The phone checks it, and may ask you first.
const CHECKING: Duration = Duration::from_secs(300);

/// What of an app is on a phone.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Has {
    pub version: String,
}

/// `dumpsys package`: about the app, then about each person who uses the phone. It can be there for only some of them.
fn read_package(said: &str) -> Option<Has> {
    let version = said.lines().find_map(|line| line.trim().strip_prefix("versionName="))?.to_string();
    // Leaf Installer for Android, which has Leaf's package name (tools/android-installer). "stub" was one before it.
    if version == "installer" || version == "stub" {
        return None;
    }
    let first = said.lines().map(str::trim).find(|line| line.starts_with("User 0:"))?;
    first.split_whitespace().any(|word| word == "installed=true").then_some(Has { version })
}

/// A package's name goes into a command, so it must be nothing else.
fn check(package: &str) -> Outcome<()> {
    if package.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_') { Ok(()) } else { Err("That isn’t an app’s name".into()) }
}

/// None: it isn't there.
pub async fn has(adb: &Adb, serial: &str, package: &str) -> Outcome<Option<Has>> {
    check(package)?;
    Ok(read_package(&adb.run(serial, &format!("dumpsys package {package}")).await?))
}

/// Opens an app, as tapping its icon does.
pub async fn start(adb: &Adb, serial: &str, package: &str) -> Outcome<()> {
    check(package)?;
    let said = adb.run(serial, &format!("am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -p {package} 2>&1")).await?;
    // It says no more than this when it worked, or that it was open already.
    if said.contains("Starting:") && !said.contains("Error") { Ok(()) } else { Err("Your phone didn’t open it. Open it there".into()) }
}

/// Over the one that's there, if there is one, which keeps what's in it. `sent` hears how many bytes have gone.
pub async fn install(adb: &Adb, serial: &str, apk: &[u8], sent: impl Fn(usize)) -> Outcome<()> {
    let mut stream = adb.open(serial, &format!("exec:cmd package install -r -S {}", apk.len())).await?;
    let mut gone = 0;
    for piece in apk.chunks(PIECE) {
        match timeout(STUCK, stream.write_all(piece)).await {
            Ok(Ok(())) => {}
            // It stopped listening, and may say why.
            Ok(Err(_)) => break,
            Err(_) => return Err("Your phone stopped answering partway. Check the cable or WiFi, and try again".into()),
        }
        gone += piece.len();
        sent(gone);
    }
    let mut said = Vec::new();
    match timeout(CHECKING, stream.read_to_end(&mut said)).await {
        Err(_) => return Err("Your phone hasn’t said whether it worked. Look at it: it may be asking you something".into()),
        // What it said before that still counts.
        Ok(_) => read_answer(&String::from_utf8_lossy(&said)),
    }
}

/// `Success`, or `Failure [WHY: more]`.
fn read_answer(said: &str) -> Outcome<()> {
    if said.lines().any(|line| line.trim() == "Success") {
        return Ok(());
    }
    let has = |why: &str| said.contains(why);
    let words = if has("UPDATE_INCOMPATIBLE") || has("SIGNATURE") {
        "There’s a Leaf on your phone from somewhere else, and Android won’t put this one over it. Back it up in Leaf’s settings, uninstall it, then try again"
    } else if has("VERSION_DOWNGRADE") {
        "Your phone has a newer Leaf than this one"
    } else if has("INSUFFICIENT_STORAGE") || has("not enough space") {
        "Your phone is out of space. Free some up, then try again"
    } else if has("NO_MATCHING_ABIS") {
        "This Leaf isn’t made for your phone’s processor"
    } else if has("OLDER_SDK") {
        "Your phone’s Android is too old for Leaf"
    } else if has("USER_RESTRICTED") {
        "Your phone doesn’t let a computer install apps yet. In Developer options, turn on Install via USB, then try again"
    } else if has("ABORTED") || has("VERIFICATION") {
        "Your phone turned it down. If it asks, choose to install it. On a Samsung, turn off Auto Blocker first"
    } else if said.trim().is_empty() {
        "Your phone was disconnected before it finished. Try again"
    } else {
        let why = said.split_once('[').and_then(|(_, rest)| rest.split_once(']')).map_or(said.trim(), |(why, _)| why);
        return Err(format!("Your phone couldn’t install it ({})", why.chars().take(200).collect::<String>()));
    };
    Err(words.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_what_is_there() {
        let said = "Packages:\n  Package [com.example] (a1b2):\n    versionCode=1 minSdk=26 targetSdk=36\n    versionName=1.9.2\n    User 0: ceDataInode=12 installed=true hidden=false\n    User 10: installed=false\n";
        assert_eq!(read_package(said), Some(Has { version: "1.9.2".into() }));
        assert_eq!(read_package(&said.replace("1.9.2", "installer")), None);
        assert_eq!(read_package(&said.replace("installed=true", "installed=false")), None);
        assert_eq!(read_package("Unable to find package: com.example\n"), None);
    }

    #[test]
    fn reads_how_it_went() {
        assert_eq!(read_answer("Success\n"), Ok(()));
        assert!(read_answer("Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: Existing package signatures do not match]").unwrap_err().contains("somewhere else"));
        assert_eq!(read_answer("Failure [INSTALL_ODD: x]").unwrap_err(), "Your phone couldn’t install it (INSTALL_ODD: x)");
        assert!(read_answer("").is_err());
    }

    #[test]
    fn a_name_is_only_a_name() {
        assert!(check("com.harshpatel.leaf").is_ok());
        assert!(check("com.x; reboot").is_err());
    }
}
