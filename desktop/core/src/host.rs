//! Making a WiFi Direct network for a phone, on Windows. It's on the WiFi card's second line, the one wireless displays use, so this
//! computer stays on its own WiFi. The phone is given the name and password over Bluetooth, so neither end has to ask you.
//!
//! As in Microsoft's own sample for a desktop program (WiFiDirectLegacyAP in Windows-classic-samples).

use std::{
    io,
    net::IpAddr,
    sync::{mpsc, Arc, Mutex},
    thread,
    time::Duration,
};

use windows::{
    core::{HSTRING, Ref},
    Devices::Bluetooth::{BluetoothLEDevice, GenericAttributeProfile::GattSession},
    Devices::WiFiDirect::{
        WiFiDirectAdvertisementPublisher, WiFiDirectAdvertisementPublisherStatus as Status, WiFiDirectAdvertisementPublisherStatusChangedEventArgs, WiFiDirectConnectionListener,
        WiFiDirectConnectionRequestedEventArgs, WiFiDirectDevice, WiFiDirectError,
    },
    Foundation::TypedEventHandler,
    Win32::{
        Foundation::HANDLE,
        NetworkManagement::WiFi::{WlanCloseHandle, WlanEnumInterfaces, WlanFreeMemory, WlanOpenHandle},
    },
};

use crate::{
    desk::lock,
    direct::{Hosted, Radio},
};

const START: Duration = Duration::from_secs(15);

pub(crate) struct Windows;

fn has_wifi() -> bool {
    let (mut version, mut handle, mut list) = (0, HANDLE::default(), std::ptr::null_mut());
    unsafe {
        if WlanOpenHandle(2, None, &mut version, &mut handle) != 0 {
            return false;
        }
        let some = WlanEnumInterfaces(handle, None, &mut list) == 0 && !list.is_null() && (*list).dwNumberOfItems > 0;
        if !list.is_null() {
            WlanFreeMemory(list.cast_const().cast());
        }
        WlanCloseHandle(handle, None);
        some
    }
}

impl Radio for Windows {
    fn unable(&self) -> Option<String> {
        (!has_wifi()).then(|| "This computer has no WiFi of its own".into())
    }

    fn host(&self, name: &str, password: &str) -> io::Result<Box<dyn Hosted>> {
        Ok(Box::new(On::start(name, password)?))
    }
}

/// Asks Windows to keep a Bluetooth connection up for as long as what this gives is held. Otherwise it may let go of one whenever
/// nothing's being asked over it. Blocks.
pub(crate) fn keep_link(address: u64) -> Option<Box<dyn Send + Sync>> {
    struct Kept(GattSession, BluetoothLEDevice);
    impl Drop for Kept {
        fn drop(&mut self) {
            let _ = self.0.SetMaintainConnection(false);
            let _ = self.0.Close();
            let _ = self.1.Close();
        }
    }
    let keep = || -> windows::core::Result<Kept> {
        let device = BluetoothLEDevice::FromBluetoothAddressAsync(address)?.join()?;
        let kept = Kept(GattSession::FromDeviceIdAsync(&device.BluetoothDeviceId()?)?.join()?, device);
        kept.0.SetMaintainConnection(true)?;
        Ok(kept)
    };
    keep().ok().map(|kept| Box::new(kept) as _)
}

struct On {
    publisher: WiFiDirectAdvertisementPublisher,
    /// Kept so that it goes on hearing.
    listener: WiFiDirectConnectionListener,
    /// Windows hangs up on a phone after a couple of minutes unless its object is held on to.
    phones: Arc<Mutex<Vec<WiFiDirectDevice>>>,
}

impl Hosted for On {
    fn joined(&self) -> Vec<IpAddr> {
        let places = |phone: &WiFiDirectDevice| -> windows::core::Result<Vec<IpAddr>> {
            Ok(phone.GetConnectionEndpointPairs()?.into_iter().filter_map(|pair| pair.RemoteHostName().ok()?.ToString().ok()?.to_string().parse().ok()).collect())
        };
        lock(&self.phones).iter().filter_map(|phone| places(phone).ok()).flatten().filter(IpAddr::is_ipv4).collect()
    }
}

impl On {
    fn start(name: &str, password: &str) -> io::Result<Self> {
        let publisher = WiFiDirectAdvertisementPublisher::new()?;
        let advert = publisher.Advertisement()?;
        advert.SetIsAutonomousGroupOwnerEnabled(true)?;
        let settings = advert.LegacySettings()?;
        settings.SetIsEnabled(true)?;
        settings.SetSsid(&HSTRING::from(name))?;
        settings.Passphrase()?.SetPassword(&HSTRING::from(password))?;

        let phones = Arc::<Mutex<Vec<WiFiDirectDevice>>>::default();
        let listener = WiFiDirectConnectionListener::new()?;
        let kept = phones.clone();
        listener.ConnectionRequested(&TypedEventHandler::new(move |_, args: Ref<WiFiDirectConnectionRequestedEventArgs>| {
            let request = args.ok()?.GetConnectionRequest()?;
            let id = request.DeviceInformation()?.Id()?;
            let kept = kept.clone();
            // Waiting here would keep Windows from getting on with it.
            thread::spawn(move || {
                // Only whoever has the password gets this far, and then has to prove it's the phone. That it didn't work is seen by not reaching it.
                if let Ok(phone) = WiFiDirectDevice::FromIdAsync(&id).and_then(|coming| coming.join()) {
                    lock(&kept).push(phone);
                }
                drop(request);
            });
            Ok(())
        }))?;

        let (say, said) = mpsc::channel();
        publisher.StatusChanged(&TypedEventHandler::new(move |_, args: Ref<WiFiDirectAdvertisementPublisherStatusChangedEventArgs>| {
            let args = args.ok()?;
            let _ = say.send((args.Status()?, args.Error()?));
            Ok(())
        }))?;
        // From here on it's put away however this ends.
        let on = Self { publisher, listener, phones };
        on.publisher.Start()?;
        loop {
            match said.recv_timeout(START) {
                Ok((Status::Started, _)) => return Ok(on),
                Ok((Status::Aborted | Status::Stopped, why)) => return Err(io::Error::other(in_words(why))),
                Ok(_) => {}
                Err(_) => return Err(io::Error::other("Windows didn’t start WiFi Direct. Try again")),
            }
        }
    }
}

fn in_words(why: WiFiDirectError) -> &'static str {
    match why {
        WiFiDirectError::RadioNotAvailable => "Turn on WiFi on this computer. It doesn’t have to join a network",
        WiFiDirectError::ResourceInUse => "This computer’s WiFi is busy. If its mobile hotspot is on, turn that off",
        _ => "This computer couldn’t start WiFi Direct",
    }
}

impl Drop for On {
    fn drop(&mut self) {
        for phone in lock(&self.phones).drain(..) {
            let _ = phone.Close();
        }
        let _ = self.publisher.Stop();
        let _ = &self.listener;
    }
}
