//! WiFi Direct on Windows. The phone looks for this computer and asks to connect, and this lets it in without asking you. It's on the
//! WiFi card's second line, the one wireless displays use, so this computer stays on its own WiFi.
//!
//! Until 27 December 2026 Windows made a network with a password instead, as for devices without WiFi Direct (`LegacySettings`). A Samsung
//! phone never got onto it: Android only joins what says it's WiFi Direct. This way is the usual one, and much of what's known here
//! about how Windows goes about it comes from WinDrop (github.com/Skyblock127/WinDrop), which does the same.

use std::{
    io,
    net::{IpAddr, Ipv4Addr},
    sync::{
        atomic::{AtomicBool, AtomicU32, Ordering},
        mpsc, Arc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};

use windows::{
    core::Ref,
    Devices::Bluetooth::{BluetoothLEDevice, GenericAttributeProfile::GattSession},
    Devices::Enumeration::{
        DeviceInformation, DeviceInformationPairing, DevicePairingKinds, DevicePairingProtectionLevel, DevicePairingRequestedEventArgs, DevicePairingResultStatus as Paired,
    },
    Devices::WiFiDirect::{
        WiFiDirectAdvertisementListenStateDiscoverability as Discoverability, WiFiDirectAdvertisementPublisher, WiFiDirectAdvertisementPublisherStatus as Status,
        WiFiDirectAdvertisementPublisherStatusChangedEventArgs, WiFiDirectConfigurationMethod as Method, WiFiDirectConnectionListener, WiFiDirectConnectionParameters,
        WiFiDirectConnectionRequest, WiFiDirectConnectionRequestedEventArgs, WiFiDirectConnectionStatus, WiFiDirectDevice, WiFiDirectError,
    },
    Foundation::TypedEventHandler,
    Win32::{
        Foundation::HANDLE,
        NetworkManagement::IpHelper::{GetAdaptersAddresses, GetIfEntry2, GAA_FLAG_SKIP_ANYCAST, GAA_FLAG_SKIP_DNS_SERVER, GAA_FLAG_SKIP_MULTICAST, IP_ADAPTER_ADDRESSES_LH, MIB_IF_ROW2},
        NetworkManagement::WiFi::{
            wlan_interface_state_connected, wlan_intf_opcode_channel_number, WlanCloseHandle, WlanEnumInterfaces, WlanFreeMemory, WlanOpenHandle, WlanQueryInterface, WLAN_INTERFACE_INFO,
        },
        Networking::WinSock::{AF_INET, SOCKADDR_IN},
    },
};

use crate::{
    desk::lock,
    direct::{is_same_name, swaps_way, Hosted, LinkNow, Note, Radio},
};

const START: Duration = Duration::from_secs(15);
/// For the phone's word on who's to run the network, which comes over Bluetooth and may be slower than its asking.
const SAY_SO: Duration = Duration::from_secs(4);
/// Pairing takes seconds. Failing within this, Windows never got as far as the phone.
const AT_ONCE: Duration = Duration::from_secs(2);
/// Seconds to connect in, and when pairing failed first: it's unlikely by then, and the phone could be trying again.
const OPEN: u64 = 20;
const OPEN_UNPAIRED: u64 = 8;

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

/// The channel this computer's own WiFi is on, if it's on any, for the diary. A card nearly always puts its second line on the same one.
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

/// How the connection that has this address of ours is doing.
fn link_at(ours: Ipv4Addr) -> Option<LinkNow> {
    let flags = GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST | GAA_FLAG_SKIP_DNS_SERVER;
    // Eight at a time, as what's in it has to be lined up that way.
    let mut size = 32 * 1024u32;
    for _ in 0..3 {
        let mut room = vec![0u64; size.div_ceil(8) as usize];
        let first = room.as_mut_ptr().cast::<IP_ADAPTER_ADDRESSES_LH>();
        match unsafe { GetAdaptersAddresses(u32::from(AF_INET.0), flags, None, Some(first), &mut size) } {
            0 => {}
            // It needs more room, and has said how much.
            111 => continue,
            _ => return None,
        }
        let mut next = first.cast_const();
        // Everything it points to is in `room`.
        while let Some(card) = unsafe { next.as_ref() } {
            let mut address = card.FirstUnicastAddress.cast_const();
            while let Some(one) = unsafe { address.as_ref() } {
                let place = one.Address.lpSockaddr.cast_const().cast::<SOCKADDR_IN>();
                if let Some(place) = unsafe { place.as_ref() }.filter(|place| place.sin_family == AF_INET) {
                    if Ipv4Addr::from(u32::from_be(unsafe { place.sin_addr.S_un.S_addr })) == ours {
                        let mut row = MIB_IF_ROW2 { InterfaceLuid: card.Luid, ..Default::default() };
                        return (unsafe { GetIfEntry2(&mut row) }.0 == 0).then(|| LinkNow {
                            mbps_there: row.TransmitLinkSpeed / 1_000_000,
                            mbps_back: row.ReceiveLinkSpeed / 1_000_000,
                            went: row.OutOctets,
                            came: row.InOctets,
                        });
                    }
                }
                address = one.Next.cast_const();
            }
            next = card.Next.cast_const();
        }
        return None;
    }
    None
}

impl Radio for Windows {
    fn unable(&self) -> Option<String> {
        (!has_wifi()).then(|| "This computer has no WiFi of its own".into())
    }

    fn host(&self, note: Note) -> io::Result<Arc<dyn Hosted>> {
        Ok(Arc::new(On::start(note)?))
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
    group: Arc<Group>,
}

/// What this computer has on the air, and what hears a phone answer it.
struct Advert {
    publisher: WiFiDirectAdvertisementPublisher,
    /// Kept so that it goes on hearing.
    _listener: WiFiDirectConnectionListener,
}

impl Drop for Advert {
    fn drop(&mut self) {
        let _ = self.publisher.Stop();
    }
}

struct Group {
    advert: Mutex<Option<Advert>>,
    /// Its link lasts for as long as this is held on to.
    phone: Mutex<Option<WiFiDirectDevice>>,
    /// The phone's name on WiFi Direct, once it has said.
    guest: Mutex<Option<String>>,
    /// The phone wants to run the network itself, in the try that's under way.
    phone_runs: AtomicBool,
    /// Someone's being let in.
    busy: AtomicBool,
    closed: AtomicBool,
    owner: AtomicBool,
    /// The phone got as far as asking, in the try that's under way.
    heard: AtomicBool,
    /// Tries that came to nothing since it last changed which way round it is.
    missed: AtomicU32,
    /// See `Hosted::refused`.
    refused: AtomicBool,
    note: Note,
}

/// Which way round a phone got in last, so that's tried first: whether it was with a network of this computer's own.
static WORKED: Mutex<Option<bool>> = Mutex::new(None);

/// What Windows called the phone last time. It goes by the phone's address on WiFi Direct, which Android may change between connections.
static LAST: Mutex<Option<String>> = Mutex::new(None);

impl Hosted for On {
    fn called(&self) -> String {
        std::env::var("COMPUTERNAME").unwrap_or_default()
    }

    fn expect(&self, guest: &str, runs: bool) {
        *lock(&self.group.guest) = Some(guest.into());
        self.group.phone_runs.store(runs, Ordering::SeqCst);
    }

    fn missed(&self) {
        if !self.group.busy.load(Ordering::SeqCst) && !self.group.is_linked() {
            self.group.renew();
        }
    }

    fn refused(&self) -> bool {
        self.group.refused.swap(false, Ordering::SeqCst)
    }

    fn link(&self) -> Option<LinkNow> {
        let ours = lock(&self.group.phone).as_ref()?.GetConnectionEndpointPairs().ok()?.into_iter().find_map(|pair| pair.LocalHostName().ok()?.ToString().ok()?.to_string().parse().ok())?;
        link_at(ours)
    }

    fn joined(&self) -> Vec<IpAddr> {
        let places = |phone: &WiFiDirectDevice| -> windows::core::Result<Vec<IpAddr>> {
            Ok(phone.GetConnectionEndpointPairs()?.into_iter().filter_map(|pair| pair.RemoteHostName().ok()?.ToString().ok()?.to_string().parse().ok()).collect())
        };
        lock(&self.group.phone).iter().filter_map(|phone| places(phone).ok()).flatten().filter(IpAddr::is_ipv4).collect()
    }
}

impl On {
    fn start(note: Note) -> io::Result<Self> {
        note(own_channel().map_or_else(|| "this computer’s own WiFi isn’t on a network".into(), |channel| format!("this computer’s own WiFi is on channel {channel}")));
        let group = Arc::new(Group {
            advert: Mutex::default(),
            phone: Mutex::default(),
            guest: Mutex::default(),
            phone_runs: AtomicBool::new(false),
            busy: AtomicBool::new(false),
            closed: AtomicBool::new(false),
            owner: AtomicBool::new(false),
            heard: AtomicBool::new(false),
            missed: AtomicU32::new(0),
            refused: AtomicBool::new(false),
            note,
        });
        let first = lock(&WORKED).unwrap_or(false);
        let advert = Advert::start(&group, first)?;
        *lock(&group.advert) = Some(advert);
        Ok(Self { group })
    }
}

impl Drop for On {
    fn drop(&mut self) {
        self.group.closed.store(true, Ordering::SeqCst);
        if let Some(phone) = lock(&self.group.phone).take() {
            let _ = phone.Close();
        }
        // What hears the phone holds on to the group, so neither would go by itself.
        let advert = lock(&self.group.advert).take();
        drop(advert);
    }
}

impl Advert {
    fn start(group: &Arc<Group>, owner: bool) -> io::Result<Self> {
        let publisher = WiFiDirectAdvertisementPublisher::new()?;
        let advert = publisher.Advertisement()?;
        advert.SetIsAutonomousGroupOwnerEnabled(owner)?;
        advert.SetListenStateDiscoverability(Discoverability::Intensive)?;

        let listener = WiFiDirectConnectionListener::new()?;
        let its = group.clone();
        listener.ConnectionRequested(&TypedEventHandler::new(move |_, args: Ref<WiFiDirectConnectionRequestedEventArgs>| {
            let request = args.ok()?.GetConnectionRequest()?;
            let group = its.clone();
            // Waiting here would keep Windows from getting on with it.
            thread::spawn(move || {
                if group.busy.swap(true, Ordering::SeqCst) {
                    (group.note)("something asks to connect while one is being let in, so it’s turned away".into());
                    let _ = request.Close();
                    return;
                }
                let ended = group.let_in(&request);
                if let Err(No::Stranger(why) | No::Failed(why)) = &ended {
                    (group.note)(why.clone());
                    // Unanswered, Windows would keep the phone's next tries waiting too.
                    let _ = request.Close();
                }
                group.busy.store(false, Ordering::SeqCst);
                if matches!(ended, Err(No::Failed(_))) {
                    // After a failure Windows may hear nothing more from the phone on the same one.
                    group.renew();
                    group.refused.store(true, Ordering::SeqCst);
                }
            });
            Ok(())
        }))?;

        let (say, said) = mpsc::channel();
        let note = group.note.clone();
        publisher.StatusChanged(&TypedEventHandler::new(move |_, args: Ref<WiFiDirectAdvertisementPublisherStatusChangedEventArgs>| {
            let args = args.ok()?;
            let (status, error) = (args.Status()?, args.Error()?);
            note(format!("Windows has {} looking for the phone, code {}", in_a_word(status), error.0));
            let _ = say.send((status, error));
            Ok(())
        }))?;
        // From here on it's put away however this ends.
        let started = Self { publisher, _listener: listener };
        started.publisher.Start()?;
        loop {
            match said.recv_timeout(START) {
                Ok((Status::Started, _)) => {
                    group.owner.store(owner, Ordering::SeqCst);
                    (group.note)(if owner { "this computer can be found, with a network of its own".into() } else { "this computer can be found".into() });
                    return Ok(started);
                }
                Ok((Status::Aborted | Status::Stopped, why)) => return Err(io::Error::other(in_words(why))),
                Ok(_) => {}
                Err(_) => return Err(io::Error::other("Windows didn’t start WiFi Direct. Try again")),
            }
        }
    }
}

/// Waits for Windows to finish something, and calls it off after that long: some of these are known to never end.
macro_rules! within {
    ($seconds:expr, $asked:expr) => {{
        let asked = $asked.map_err(code)?;
        let (say, said) = mpsc::channel();
        let waiting = asked.clone();
        thread::spawn(move || {
            let _ = say.send(waiting.join());
        });
        match said.recv_timeout(Duration::from_secs($seconds)) {
            Ok(done) => done.map_err(code),
            Err(_) => {
                let _ = asked.Cancel();
                Err("no answer in time".to_string())
            }
        }
    }};
}

/// The code alone: Windows' words may have a name in them.
fn code(e: windows::core::Error) -> String {
    format!("code {:#010x}", e.code().0)
}

/// Why someone wasn't let in, in words for the diary.
enum No {
    /// Not who's expected.
    Stranger(String),
    Failed(String),
}

impl From<String> for No {
    fn from(why: String) -> Self {
        Self::Failed(why)
    }
}

impl Group {
    /// Whether the phone is on it. One that has gone again is let go of, so it can come back.
    fn is_linked(&self) -> bool {
        let mut phone = lock(&self.phone);
        let Some(there) = phone.as_ref() else { return false };
        if there.ConnectionStatus().is_ok_and(|now| now == WiFiDirectConnectionStatus::Disconnected) {
            (self.note)("the phone had gone from it".into());
            let _ = there.Close();
            *phone = None;
        }
        phone.is_some()
    }

    /// Lets this computer be found afresh after a try that came to nothing, the other way round if this one isn't getting anywhere.
    fn renew(self: &Arc<Self>) {
        let mut advert = lock(&self.advert);
        *advert = None;
        // Started again at once, Windows sometimes ends the new one.
        thread::sleep(Duration::from_millis(400));
        // It says so again with each try.
        *lock(&self.guest) = None;
        if self.closed.load(Ordering::SeqCst) {
            return;
        }
        let now = self.owner.load(Ordering::SeqCst);
        let heard = self.heard.swap(false, Ordering::SeqCst);
        let missed = self.missed.fetch_add(1, Ordering::SeqCst) + 1;
        let owner = if swaps_way(heard, *lock(&WORKED) == Some(now), missed) {
            (self.note)("trying it the other way round".into());
            self.missed.store(0, Ordering::SeqCst);
            !now
        } else {
            now
        };
        *advert = Advert::start(self, owner).or_else(|_| Advert::start(self, !owner)).ok();
    }

    /// Lets the phone in, with no question from Windows. That gives it nothing but a link: it has to prove which phone it is before
    /// LeafDesk says a word to it, and the link closes with the rest if it can't.
    fn let_in(&self, request: &WiFiDirectConnectionRequest) -> Result<(), No> {
        let info = request.DeviceInformation().map_err(code)?;
        let name = info.Name().map_err(code)?.to_string();
        (self.note)("something asks to connect".into());
        if self.closed.load(Ordering::SeqCst) || self.is_linked() {
            return Err(No::Stranger("turned away, as nobody else is expected".into()));
        }
        let asked = Instant::now();
        while lock(&self.guest).is_none() && asked.elapsed() < SAY_SO && !self.closed.load(Ordering::SeqCst) {
            thread::sleep(Duration::from_millis(50));
        }
        if lock(&self.guest).as_ref().is_some_and(|guest| !is_same_name(guest, &name)) {
            return Err(No::Stranger("turned away, as it goes by another name than the phone does".into()));
        }
        self.heard.store(true, Ordering::SeqCst);
        // Only whether it's the same: the address itself has no place in the diary.
        let id = info.Id().map_err(code)?.to_string();
        if let Some(last) = lock(&LAST).replace(id.clone()) {
            (self.note)(if last == id { "it has the same address as last time".into() } else { "it has another address than last time".into() });
        }

        let wanted = WiFiDirectConnectionParameters::new().map_err(code)?;
        let owner = self.owner.load(Ordering::SeqCst);
        // The phone runs the network if it asked to, unless there's one here already. Otherwise this computer does.
        let phone_runs = !owner && self.phone_runs.load(Ordering::SeqCst);
        wanted.SetGroupOwnerIntent(if phone_runs { 0 } else { 15 }).map_err(code)?;
        wanted.PreferenceOrderedConfigurationMethods().and_then(|all| all.Append(Method::PushButton)).map_err(code)?;

        let pairing = info.Pairing().map_err(code)?;
        let mut patience = OPEN;
        if pairing.IsPaired().map_err(code)? {
            (self.note)("Windows is still paired with it".into());
        } else {
            let began = Instant::now();
            let mut ended = self.pair(&pairing, &wanted);
            // Said this soon, it hasn't asked the phone: something of an earlier connection is in the way, so once more without that.
            if !owner && !matches!(ended, Ok(Paired::Paired | Paired::AlreadyPaired)) && began.elapsed() < AT_ONCE {
                (self.note)(format!("Windows wouldn’t pair with it, {}, so once more", ended.map_or_else(|why| why, |status| format!("code {}", status.0))));
                self.forget(&info);
                thread::sleep(Duration::from_millis(500));
                ended = self.pair(&pairing, &wanted);
            }
            match ended {
                Ok(Paired::Paired | Paired::AlreadyPaired) => (self.note)("Windows paired with it".into()),
                // Windows may say it failed and connect all the same. Back on a network it has been on, a phone even skips this step.
                Ok(other) => {
                    (self.note)(format!("Windows didn’t pair with it, code {}, going on", other.0));
                    if !owner {
                        patience = OPEN_UNPAIRED;
                    }
                }
                Err(why) => {
                    self.forget(&info);
                    return Err(No::Failed(format!("Windows didn’t pair with it, {why}")));
                }
            }
        }
        let phone = self.open(&info, &wanted, patience).map_err(|why| {
            // What Windows remembers of it may be out of date.
            self.forget(&info);
            format!("Windows didn’t connect, {why}")
        })?;
        (self.note)(if phone_runs { "Windows has connected to it, on the phone’s network".into() } else { "Windows has connected to it, on this computer’s network".into() });
        *lock(&WORKED) = Some(owner);
        self.missed.store(0, Ordering::SeqCst);
        *lock(&self.phone) = Some(phone);
        // It closed in the meantime.
        if self.closed.load(Ordering::SeqCst) {
            if let Some(phone) = lock(&self.phone).take() {
                let _ = phone.Close();
            }
        }
        Ok(())
    }

    fn pair(&self, pairing: &DeviceInformationPairing, wanted: &WiFiDirectConnectionParameters) -> Result<Paired, String> {
        let custom = pairing.Custom().map_err(code)?;
        let token = custom.PairingRequested(&TypedEventHandler::new(|_, args: Ref<DevicePairingRequestedEventArgs>| args.ok()?.Accept())).map_err(code)?;
        let asked = || within!(25, custom.PairWithProtectionLevelAndSettingsAsync(DevicePairingKinds::ConfirmOnly, DevicePairingProtectionLevel::Default, wanted))?.Status().map_err(code);
        let ended = asked();
        let _ = custom.RemovePairingRequested(token);
        ended
    }

    fn open(&self, info: &DeviceInformation, wanted: &WiFiDirectConnectionParameters, seconds: u64) -> Result<WiFiDirectDevice, String> {
        let id = info.Id().map_err(code)?;
        within!(seconds, WiFiDirectDevice::FromIdAsync2(&id, wanted))
    }

    /// Has Windows forget a pairing that didn't work out, which would be in the way of the next.
    fn forget(&self, info: &DeviceInformation) {
        let gone = || -> Result<String, String> {
            let id = info.Id().map_err(code)?;
            let now = within!(5, DeviceInformation::CreateFromIdAsync(&id))?;
            let pairing = now.Pairing().map_err(code)?;
            if !pairing.IsPaired().map_err(code)? {
                return Ok("Windows had no pairing with it to forget".into());
            }
            let status = within!(5, pairing.UnpairAsync())?.Status().map_err(code)?;
            Ok(format!("Windows was asked to forget its pairing with it, code {}", status.0))
        };
        (self.note)(gone().unwrap_or_else(|why| format!("Windows couldn’t look up its pairing with it, {why}")));
    }
}

fn in_a_word(status: Status) -> &'static str {
    match status {
        Status::Started => "started",
        Status::Stopped => "stopped",
        Status::Aborted => "given up on",
        _ => "got ready for",
    }
}

fn in_words(why: WiFiDirectError) -> &'static str {
    match why {
        WiFiDirectError::RadioNotAvailable => "Turn on WiFi on this computer. It doesn’t have to join a network",
        WiFiDirectError::ResourceInUse => "This computer’s WiFi is busy. If its mobile hotspot is on, turn that off",
        _ => "This computer couldn’t start WiFi Direct",
    }
}
