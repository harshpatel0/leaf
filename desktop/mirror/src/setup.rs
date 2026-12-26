//! Pairing for wireless debugging, which is Android's own (Android 11 or later) and nothing to do with pairing in Leaf.

use std::{
    sync::{Mutex, MutexGuard},
    time::Duration,
};

use qrcode::{render::svg, QrCode};
use tokio::{
    sync::watch,
    time::{sleep, Instant},
};

use crate::{Adb, Outcome, State};

const PAIRING: &str = "_adb-tls-pairing._tcp";
const CONNECT: &str = "_adb-tls-connect._tcp";
/// How long a code to scan is good for.
const SCAN: Duration = Duration::from_secs(300);

/// For the phone to scan, in its wireless debugging settings. It holds a secret.
pub struct PairingCode {
    name: String,
    password: String,
}

impl PairingCode {
    pub fn new() -> Outcome<Self> {
        let mut random = [0; 14];
        getrandom::fill(&mut random).map_err(|e| e.to_string())?;
        // Letters that mean nothing special in a code.
        let mut letters = random.iter().map(|byte| char::from(b"abcdefghjkmnpqrstuvwxyz23456789AB"[usize::from(byte % 32)]));
        Ok(Self { name: format!("leafdesk-{}", letters.by_ref().take(4).collect::<String>()), password: letters.collect() })
    }

    /// What the phone calls itself once it's scanned this.
    pub fn name(&self) -> &str {
        &self.name
    }

    /// An SVG, of what Android Studio shows for the same thing.
    pub fn qr(&self) -> Outcome<String> {
        let text = format!("WIFI:T:ADB;S:{};P:{};;", self.name, self.password);
        let code = QrCode::new(text.as_bytes()).map_err(|e| e.to_string())?;
        Ok(code.render::<svg::Color>().min_dimensions(240, 240).build())
    }
}

/// The code that's shown now. A new one takes its place.
pub struct PairingCodes {
    shown: Mutex<Option<PairingCode>>,
    /// Another, and waiting for the last to be scanned ends.
    number: watch::Sender<u32>,
}

impl Default for PairingCodes {
    fn default() -> Self {
        Self { shown: Mutex::default(), number: watch::channel(0).0 }
    }
}

impl PairingCodes {
    fn shown(&self) -> MutexGuard<'_, Option<PairingCode>> {
        self.shown.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Another, as an SVG for the phone to scan. The one before no longer works.
    pub fn show(&self) -> Outcome<String> {
        let code = PairingCode::new()?;
        let qr = code.qr()?;
        *self.shown() = Some(code);
        self.number.send_modify(|number| *number += 1);
        Ok(qr)
    }

    /// Waits for the code to be scanned. False: another one's shown by now.
    pub async fn scanned(&self, adb: &Adb) -> Outcome<bool> {
        let Some(code) = self.shown().take() else { return Ok(false) };
        let mut other = self.number.subscribe();
        tokio::select! {
            paired = pair_by_qr(adb, &code, SCAN) => paired.map(|()| true),
            _ = other.changed() => Ok(false),
        }
    }
}

fn host_of(address: &str) -> &str {
    address.rsplit_once(':').map_or(address, |(host, _)| host)
}

/// Waits for the phone to scan it.
pub async fn pair_by_qr(adb: &Adb, code: &PairingCode, within: Duration) -> Outcome<()> {
    let until = Instant::now() + within;
    while Instant::now() < until {
        let found = adb.services().await?.into_iter().find(|service| service.kind == PAIRING && service.name == code.name);
        if let Some(phone) = found {
            adb.pair(&phone.address, &code.password).await?;
            return join(adb, host_of(&phone.address)).await;
        }
        sleep(Duration::from_millis(700)).await;
    }
    Err("No phone scanned that code. Try again, or type the code your phone shows instead".into())
}

/// With the six numbers the phone shows, and the address with them if the phone can't be found by itself.
pub async fn pair_by_code(adb: &Adb, code: &str, address: Option<&str>) -> Outcome<()> {
    let code: String = code.chars().filter(|c| !c.is_whitespace()).collect();
    if code.len() != 6 || !code.bytes().all(|b| b.is_ascii_digit()) {
        return Err("The code is six numbers".into());
    }
    let address = match address.map(str::trim).filter(|address| !address.is_empty()) {
        Some(typed) => typed.parse::<std::net::SocketAddr>().map_err(|_| "The address looks like 192.168.1.20:41234")?.to_string(),
        None => adb.services().await?.into_iter().find(|service| service.kind == PAIRING).map(|service| service.address).ok_or("No phone showing a code was found. Type the address under it too")?,
    };
    adb.pair(&address, &code).await?;
    join(adb, host_of(&address)).await
}

/// adb connects by itself to a phone it knows. If it hasn't after a moment, it's asked to.
async fn join(adb: &Adb, host: &str) -> Outcome<()> {
    for attempt in 0..20 {
        if adb.phones().await?.iter().any(|phone| phone.wireless && phone.state == State::Ready) {
            return Ok(());
        }
        if attempt >= 3 {
            let found = adb.services().await?.into_iter().find(|service| service.kind == CONNECT && host_of(&service.address) == host);
            if let Some(phone) = found {
                let _ = adb.connect(&phone.address).await;
            }
        }
        sleep(Duration::from_millis(500)).await;
    }
    Err("Paired, but your phone didn’t connect. Turn wireless debugging off and on again on your phone".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codes_are_new_and_hold_nothing_special() {
        let (one, two) = (PairingCode::new().unwrap(), PairingCode::new().unwrap());
        assert_ne!(one.password, two.password);
        assert_eq!(one.password.len(), 10);
        assert!(one.password.bytes().all(|b| b.is_ascii_alphanumeric()));
        assert!(one.qr().unwrap().contains("<svg"));
    }

    #[test]
    fn hosts() {
        assert_eq!(host_of("192.168.1.20:41234"), "192.168.1.20");
        assert_eq!(host_of("[fe80::1]:5"), "[fe80::1]");
    }
}
