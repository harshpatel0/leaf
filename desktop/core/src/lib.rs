//! LeafDesk's side of the connection to Leaf: finding the phone, pairing, and the encrypted channel. Knows nothing about
//! windows or cards, so it can be tested without either. The contract is `docs/LEAFDESK_PROTOCOL.md`.

mod asks;
mod cache;
mod channel;
mod desk;
mod diary;
mod direct;
#[cfg(windows)]
mod host;
mod nearby;
mod phones;
mod stream;
mod tally;
mod transfers;

pub use cache::{Cache, KeptPicture};
pub use channel::{Channel, Heard, Mode, Way, Wire};
pub use desk::{Desk, DeskEvent, Pairing, PhoneState};
pub use direct::{DirectState, Hosted, NoRadio, Radio};
pub use nearby::{NearbyNow, NearbyState};
pub use phones::{id_of, Identity, Phone};
pub use transfers::{Transfer, TransferState, Went};

/// Asks the system to keep a Bluetooth connection up until what this gives is dropped, where it has to be asked.
pub(crate) fn keep_link(address: u64) -> Option<Box<dyn Send + Sync>> {
    #[cfg(windows)]
    return host::keep_link(address);
    #[cfg(not(windows))]
    {
        let _ = address;
        None
    }
}

/// This computer's own WiFi.
pub fn radio() -> std::sync::Arc<dyn Radio> {
    #[cfg(windows)]
    return std::sync::Arc::new(host::Windows);
    #[cfg(target_os = "macos")]
    return std::sync::Arc::new(NoRadio("A Mac doesn’t let apps use WiFi Direct"));
    #[cfg(not(any(windows, target_os = "macos")))]
    std::sync::Arc::new(NoRadio("LeafDesk can only do this on Windows so far"))
}

pub const PROTOCOL_VERSION: u64 = 1;
