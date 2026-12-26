//! What goes by way of adb: the phone's screen on the computer, as a client of scrcpy's server, which it runs on the phone, and putting
//! Leaf on a phone (../installer). It's no part of
//! the connection Leaf and LeafDesk have; what lets it in is Android's own debugging, which you switch on and allow there.

mod adb;
mod control;
mod install;
mod screen;
mod setup;
mod unlock;

pub use adb::{Adb, Found, State};
pub use control::Input;
pub use install::{has, install, start, Has};
pub use screen::{is_open_on, Control, Desktop, Options, Screen};
pub use setup::{pair_by_code, pair_by_qr, PairingCode, PairingCodes};
pub use unlock::{is_locked, lock, unlock, Lock, Unlocked};

/// In words for a person.
pub type Outcome<T> = Result<T, String>;
