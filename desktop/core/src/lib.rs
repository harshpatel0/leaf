//! LeafDesk's side of the connection to Leaf: finding the phone, pairing, and the encrypted channel. Knows nothing about
//! windows or cards, so it can be tested without either. The contract is `docs/LEAFDESK_PROTOCOL.md`.

mod asks;
mod cache;
mod channel;
mod desk;
mod direct;
#[cfg(windows)]
mod host;
mod nearby;
mod phones;
mod stream;
mod transfers;

pub use cache::Cache;
pub use channel::{Channel, Heard, Mode, Way, Wire};
pub use desk::{Desk, DeskEvent, Pairing, PhoneState};
pub use direct::{DirectState, Hosted, NoRadio, Radio};
pub use nearby::{NearbyNow, NearbyState};
pub use phones::{id_of, Identity, Phone};
pub use transfers::{Transfer, TransferState, Went};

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
