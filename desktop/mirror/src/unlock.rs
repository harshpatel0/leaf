//! Unlocks the phone with its PIN or password. It's typed as keys, down the same line as everything you do, so it's never in a command
//! that others on the phone could see. One try each time you ask: after a few wrong ones, Android locks you out for a while.

use std::time::Duration;

use serde::Serialize;
use tokio::time::sleep;

use crate::{control::Press, Adb, Control, Input, Outcome};

const ENTER: u32 = 66;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Lock {
    pub awake: bool,
    /// The lock screen is in the way.
    pub showing: bool,
    /// It needs a PIN, a password or a pattern.
    pub secret: bool,
}

/// `Unlocked` in ui/link/host.ts.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Unlocked {
    /// It was open already, or only needed a swipe.
    Open,
    /// So the PIN is right.
    OpenWithPin,
    NeedsPin,
    Wrong,
}

fn read(said: &str) -> Lock {
    let says = |name: &str| said.lines().find_map(|line| line.split(|c: char| c.is_whitespace() || c == ',').find_map(|word| word.strip_prefix(name)));
    let yes = |value: &str| value == "1" || value == "true";
    let secret = says("deviceLocked=").map(yes);
    // Phones differ in how they say it's showing, and some don't. One that's locked has it in the way whatever they say.
    let showing = secret == Some(true) || says("showing=").or_else(|| says("mIsShowing=")).is_some_and(yes);
    Lock { awake: says("mWakefulness=").is_none_or(|how| how == "Awake"), showing, secret: secret.unwrap_or(showing) }
}

pub async fn is_locked(adb: &Adb, serial: &str) -> Outcome<Lock> {
    let said = adb.run(serial, "dumpsys power | grep -m1 mWakefulness=; dumpsys window policy | grep -m1 -E '(showing|mIsShowing)='; dumpsys trust | grep -m1 '(current)'").await?;
    Ok(read(&said))
}

/// As its power button does, so a PIN can be tried. False: it didn't lock, as some phones wait a while first.
pub async fn lock(adb: &Adb, serial: &str) -> Outcome<bool> {
    let now = is_locked(adb, serial).await?;
    if now.showing && now.secret {
        return Ok(true);
    }
    if now.awake {
        adb.run(serial, "input keyevent 26").await?;
    }
    for _ in 0..6 {
        sleep(Duration::from_millis(300)).await;
        if is_locked(adb, serial).await?.secret {
            return Ok(true);
        }
    }
    // As it was.
    adb.run(serial, "input keyevent 224").await?;
    Ok(false)
}

/// From `wm size`. The last line is what's in use.
fn read_size(said: &str) -> Option<(u32, u32)> {
    let (width, height) = said.lines().rev().find_map(|line| line.split_once("size: ")?.1.trim().split_once('x'))?;
    Some((width.parse().ok()?, height.parse().ok()?))
}

pub async fn unlock(adb: &Adb, serial: &str, control: &Control, pin: Option<&str>) -> Outcome<Unlocked> {
    let lock = is_locked(adb, serial).await?;
    if !lock.awake {
        adb.run(serial, "input keyevent 224").await?;
        sleep(Duration::from_millis(400)).await;
    }
    // Asleep, it may only lock once it's woken.
    let lock = if lock.awake { lock } else { is_locked(adb, serial).await? };
    if !lock.showing {
        return Ok(Unlocked::Open);
    }
    if lock.secret && pin.is_none() {
        return Ok(Unlocked::NeedsPin);
    }
    let (width, height) = read_size(&adb.run(serial, "wm size").await?).unwrap_or((1080, 2400));
    let (x, from, to) = (width / 2, height * 8 / 10, height * 2 / 10);
    adb.run(serial, &format!("input swipe {x} {from} {x} {to} 150")).await?;
    sleep(Duration::from_millis(700)).await;

    if let Some(pin) = pin.filter(|_| lock.secret) {
        // A fingerprint or a face may have opened it just now. Then this would be typed into whatever's open.
        if !is_locked(adb, serial).await?.showing {
            return Ok(Unlocked::Open);
        }
        control.send(&[Input::Text { text: pin.into() }]).await?;
        sleep(Duration::from_millis(500)).await;
        // Some phones open at the last number, and Enter would press something else.
        if is_locked(adb, serial).await?.showing {
            let enter = |press| Input::Key { press, code: ENTER, repeat: 0, meta: 0 };
            control.send(&[enter(Press::Down), enter(Press::Up)]).await?;
        }
    }
    for _ in 0..8 {
        if !is_locked(adb, serial).await?.showing {
            return Ok(if lock.secret { Unlocked::OpenWithPin } else { Unlocked::Open });
        }
        sleep(Duration::from_millis(300)).await;
    }
    if lock.secret { Ok(Unlocked::Wrong) } else { Err("Your phone didn’t unlock. Swipe up on it".into()) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_how_it_is_locked() {
        let locked = "  mWakefulness=Dozing\n      showing=true\n    User \"Sam\" (id=0, flags=0x4c13) (current): trustState=UNTRUSTED, trustManaged=0, deviceLocked=1, strongAuthRequired=0x0\n";
        assert_eq!(read(locked), Lock { awake: false, showing: true, secret: true });
        // Kept open by a watch, say: only a swipe away.
        let trusted = "mWakefulness=Awake\nshowing=true\nUser \"Sam\" (current): trustState=TRUSTED, trustManaged=1, deviceLocked=0\n";
        assert_eq!(read(trusted), Lock { awake: true, showing: true, secret: false });
        assert_eq!(read("mWakefulness=Awake\nshowing=false\n (current): deviceLocked=0,"), Lock { awake: true, showing: false, secret: false });
        assert!(read("mWakefulness=Awake\n(current): deviceLocked=1").showing);
        assert!(read("mWakefulness=Awake\nshowing=false\n(current): deviceLocked=1").showing);
        assert!(!read("").showing);
    }

    #[test]
    fn reads_its_size() {
        assert_eq!(read_size("Physical size: 1080x2400\nOverride size: 720x1600\n"), Some((720, 1600)));
        assert_eq!(read_size("nothing"), None);
    }
}
