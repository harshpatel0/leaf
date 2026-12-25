use leafdesk_core::{Cache, Identity};

use crate::secrets;

pub const NAME: &str = "this computer";

/// This computer's key and the cache's, from where secrets are kept, made the first time.
pub fn load() -> Result<(Identity, [u8; 32]), String> {
    let saved = match secrets::get(NAME)? {
        Some(saved) => saved,
        None => {
            let mut made = Identity::create().map_err(|e| e.to_string())?.to_bytes().to_vec();
            made.extend(Cache::new_key().map_err(|e| e.to_string())?);
            secrets::set(NAME, &made)?;
            made
        }
    };
    let damaged = "LeafDesk’s key is damaged. Delete “LeafDesk” in your system’s keychain, then pair your phone again.";
    let (identity, cache) = saved.split_at_checked(64).ok_or(damaged)?;
    Ok((Identity::from_bytes(identity).map_err(|_| damaged)?, cache.try_into().map_err(|_| damaged)?))
}
