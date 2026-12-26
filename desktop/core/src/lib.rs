//! LeafDesk's side of the connection to Leaf: finding the phone, pairing, and the encrypted channel. Knows nothing about
//! windows or cards, so it can be tested without either. The contract is `docs/LEAFDESK_PROTOCOL.md`.

mod asks;
mod cache;
mod channel;
mod desk;
mod nearby;
mod phones;
mod stream;
mod transfers;

pub use cache::Cache;
pub use channel::{Channel, Heard, Mode, Way, Wire};
pub use desk::{Desk, DeskEvent, Pairing, PhoneState};
pub use phones::{id_of, Identity, Phone};
pub use transfers::{Transfer, TransferState};

pub const PROTOCOL_VERSION: u64 = 1;
