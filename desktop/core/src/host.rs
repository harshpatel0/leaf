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
        WiFiDirectAdvertisementListenStateDiscoverability as Discoverability, WiFiDirectAdvertisementPublisher, WiFiDirectAdvertisementPublisherStatus as Status, WiFiDirectAdvertisementPublisherStatusChangedEventArgs, WiFiDirectConnectionListener,
        WiFiDirectConnectionRequestedEventArgs, WiFiDirectConnectionStatus as Connection, WiFiDirectDevice, WiFiDirectError,
    },
    Foundation::TypedEventHandler,
    Win32::{
        Foundation::HANDLE,
        NetworkManagement::WiFi::{wlan_interface_state_connected, wlan_intf_opcode_channel_number, WlanCloseHandle, WlanEnumInterfaces, WlanFreeMemory, WlanOpenHandle, WlanQueryInterface, WLAN_INTERFACE_INFO},
    },
};

use crate::{
    desk::lock,
    direct::{frequency_of, Hosted, Note, Radio},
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

/// The channel this computer's own WiFi is on, if it's on any. A card nearly always puts its second line on the same one.
/// (Asking about the network itself would make Windows ask you about your location.)
fn own_channel() -> Option<u32> {
    let (mut version, mut handle, mut list) = (0, HANDLE::default(), std::ptr::null_mut());
    unsafe {
        if WlanOpenHandle(2, None, &mut version, &mut handle) != 0 {
            return None;
        }
        let mut found = None;
        if WlanEnumInterfaces(handle, None, &mut list) == 0 && !list.is_null() {
            let all = std::slice::from_raw_parts((&raw const (*list).InterfaceInfo).cast::<WLAN_INTERFACE_INFO>(), (*list).dwNumberOfItems as usize);
            for card in all.iter().filter(|card| card.isState == wlan_interface_state_connected) {
                let (mut size, mut data) = (0, std::ptr::null_mut());
                if WlanQueryInterface(handle, &card.InterfaceGuid, wlan_intf_opcode_channel_number, None, &mut size, &mut data, None) == 0 && !data.is_null() {
                    if size >= 4 {
                        found = Some(data.cast::<u32>().read_unaligned());
                    }
                    WlanFreeMemory(data);
                }
            }
        }
        if !list.is_null() {
            WlanFreeMemory(list.cast_const().cast());
        }
        WlanCloseHandle(handle, None);
        found
    }
}

impl Radio for Windows {
    fn unable(&self) -> Option<String> {
        (!has_wifi()).then(|| "This computer has no WiFi of its own".into())
    }

    fn host(&self, name: &str, password: &str, note: Note) -> io::Result<Box<dyn Hosted>> {
        Ok(Box::new(On::start(name, password, note)?))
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
    frequency: Option<u32>,
}

impl Hosted for On {
    fn frequency(&self) -> Option<u32> {
        self.frequency
    }

    fn joined(&self) -> Vec<IpAddr> {
        let places = |phone: &WiFiDirectDevice| -> windows::core::Result<Vec<IpAddr>> {
            Ok(phone.GetConnectionEndpointPairs()?.into_iter().filter_map(|pair| pair.RemoteHostName().ok()?.ToString().ok()?.to_string().parse().ok()).collect())
        };
        lock(&self.phones).iter().filter_map(|phone| places(phone).ok()).flatten().filter(IpAddr::is_ipv4).collect()
    }
}

impl On {
    fn start(name: &str, password: &str, note: Note) -> io::Result<Self> {
        let publisher = WiFiDirectAdvertisementPublisher::new()?;
        let advert = publisher.Advertisement()?;
        advert.SetIsAutonomousGroupOwnerEnabled(true)?;
        // Android passes over a network that doesn't say it's WiFi Direct, even when it has the right name.
        advert.SetListenStateDiscoverability(Discoverability::Normal)?;
        let settings = advert.LegacySettings()?;
        settings.SetIsEnabled(true)?;
        settings.SetSsid(&HSTRING::from(name))?;
        settings.Passphrase()?.SetPassword(&HSTRING::from(password))?;

        let phones = Arc::<Mutex<Vec<WiFiDirectDevice>>>::default();
        let listener = WiFiDirectConnectionListener::new()?;
        let (kept, noting) = (phones.clone(), note.clone());
        listener.ConnectionRequested(&TypedEventHandler::new(move |_, args: Ref<WiFiDirectConnectionRequestedEventArgs>| {
            noting("Windows says something wants to join".into());
            let request = args.ok()?.GetConnectionRequest()?;
            let id = request.DeviceInformation()?.Id()?;
            let (kept, noting) = (kept.clone(), noting.clone());
            // Waiting here would keep Windows from getting on with it.
            thread::spawn(move || {
                // Only whoever has the password gets this far, and then has to prove it's the phone.
                match WiFiDirectDevice::FromIdAsync(&id).and_then(|coming| coming.join()) {
                    Ok(phone) => {
                        noting(format!("Windows let it in, {}", if phone.ConnectionStatus().is_ok_and(|s| s == Connection::Connected) { "connected" } else { "not connected" }));
                        lock(&kept).push(phone);
                    }
                    // The code alone: Windows' words may have a name in them.
                    Err(e) => noting(format!("Windows didn’t let it in, {:#010x}", e.code().0)),
                }
                drop(request);
            });
            Ok(())
        }))?;

        let (say, said) = mpsc::channel();
        let noting = note.clone();
        publisher.StatusChanged(&TypedEventHandler::new(move |_, args: Ref<WiFiDirectAdvertisementPublisherStatusChangedEventArgs>| {
            let args = args.ok()?;
            let (status, error) = (args.Status()?, args.Error()?);
            noting(format!("Windows says its network is {}, code {}", in_a_word(status), error.0));
            let _ = say.send((status, error));
            Ok(())
        }))?;
        // From here on it's put away however this ends.
        let mut on = Self { publisher, listener, phones, frequency: None };
        on.publisher.Start()?;
        loop {
            match said.recv_timeout(START) {
                Ok((Status::Started, _)) => {
                    let channel = own_channel();
                    on.frequency = channel.and_then(frequency_of);
                    note(channel.map_or_else(|| "this computer’s own WiFi isn’t on a network".into(), |channel| format!("this computer’s own WiFi is on channel {channel}")));
                    return Ok(on);
                }
                Ok((Status::Aborted | Status::Stopped, why)) => return Err(io::Error::other(in_words(why))),
                Ok(_) => {}
                Err(_) => return Err(io::Error::other("Windows didn’t start WiFi Direct. Try again")),
            }
        }
    }
}

fn in_a_word(status: Status) -> &'static str {
    match status {
        Status::Created => "made",
        Status::Started => "started",
        Status::Stopped => "stopped",
        Status::Aborted => "aborted",
        _ => "in some other state",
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
