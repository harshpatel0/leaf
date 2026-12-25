//! LeafDesk's side of the connection to Leaf: finding the phone, pairing, and the encrypted channel. Knows nothing about
//! windows or cards, so it can be tested without either. The contract is `docs/LEAFDESK_PROTOCOL.md`.

mod cache;
mod channel;
mod desk;
mod phones;

pub use cache::Cache;
pub use channel::{Channel, Mode};
pub use desk::{Desk, DeskEvent, Pairing, PhoneState};
pub use phones::{id_of, Identity, Phone};

pub const PROTOCOL_VERSION: u64 = 1;
