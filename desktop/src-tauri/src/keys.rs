use leafdesk_core::{Cache, Identity};

/// This computer's key and the cache's, from the system's keychain. They're never kept anywhere else: without a keychain,
/// LeafDesk doesn't run.
pub fn load() -> Result<(Identity, [u8; 32]), String> {
    let no_keychain = |e: keyring::Error| format!("LeafDesk keeps its key in your system’s keychain, and couldn’t open it. Unlock it and start LeafDesk again. ({e})");
    let entry = keyring::Entry::new("LeafDesk", "this computer").map_err(no_keychain)?;
    let saved = match entry.get_secret() {
        Ok(saved) => saved,
        Err(keyring::Error::NoEntry) => {
            let mut made = Identity::create().map_err(|e| e.to_string())?.to_bytes().to_vec();
            made.extend(Cache::new_key().map_err(|e| e.to_string())?);
            entry.set_secret(&made).map_err(no_keychain)?;
            made
        }
        Err(e) => return Err(no_keychain(e)),
    };
    let damaged = "LeafDesk’s key in the keychain is damaged. Delete “LeafDesk” there, then pair your phone again.";
    let (identity, cache) = saved.split_at_checked(64).ok_or(damaged)?;
    Ok((Identity::from_bytes(identity).map_err(|_| damaged)?, cache.try_into().map_err(|_| damaged)?))
}
