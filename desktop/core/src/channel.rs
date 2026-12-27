use std::{io, io::Read, net::{Ipv4Addr, SocketAddr}, sync::{atomic::{AtomicU64, Ordering}, Arc}, time::{Duration, Instant}};

use flate2::read::ZlibDecoder;
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use snow::{Builder, HandshakeState, TransportState};
use tokio::{net::{TcpSocket, TcpStream}, time::timeout};
use tokio_tungstenite::{client_async_with_config, tungstenite::{protocol::WebSocketConfig, Message}, WebSocketStream};

use crate::stream::{Cable, Next, Odd, Pieces};

const NOISE: &str = "Noise_IK_25519_ChaChaPoly_SHA256";
/// Noise's own limit on one message, and what fits in it: 16 bytes of proof, and one of ours saying whether more follows.
pub(crate) const FRAME: usize = 65_535;
const PIECE: usize = FRAME - 16 - 1;
const LAST: u8 = 0;
const MORE: u8 = 1;
/// Part of a file: four bytes saying which, then what's in it. These come between other messages, or in the middle of one.
const FILE: u8 = 2;
/// As `LAST`, for a message that was made smaller (zlib) before it was cut up. Only from the phone, and only if it was asked to.
const PACKED: u8 = 3;
/// How much of a file fits in a frame.
pub(crate) const FILE_PIECE: usize = PIECE - 4;
/// Put back together. Files aren't one of these.
const LONGEST: usize = 16 * 1024 * 1024;
const CONNECT: Duration = Duration::from_secs(4);
const HANDSHAKE: Duration = Duration::from_secs(8);

type Socket = WebSocketStream<TcpStream>;

/// How a phone is reached. The later the better.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Way {
    Bluetooth,
    /// WiFi, but a network for just the two of them, only while it's needed (direct.rs).
    Direct,
    Wifi,
    Cable,
}

impl Way {
    /// Up to files, pictures and videos.
    pub fn is_fast(self) -> bool {
        self != Way::Bluetooth
    }
}

/// What carries frames to a phone and back, whole and in order. It knows nothing about what's in them.
pub enum Wire {
    /// Over the network, or WiFi Direct.
    Socket(Box<Socket>, Way),
    #[allow(private_interfaces)]
    Pieces(Pieces),
    #[allow(private_interfaces)]
    Cable(Cable),
}

impl Wire {
    /// Over the network. `way`: which kind it is.
    pub async fn dial(address: SocketAddr, mode: Mode, way: Way) -> io::Result<Self> {
        Self::dial_from(None, address, mode, way).await
    }

    /// The same, from this address of ours.
    pub(crate) async fn dial_from(from: Option<Ipv4Addr>, address: SocketAddr, mode: Mode, way: Way) -> io::Result<Self> {
        let caller = TcpSocket::new_v4()?;
        if let Some(from) = from {
            caller.bind((from, 0).into())?;
        }
        let socket = timeout(CONNECT, caller.connect(address)).await??;
        socket.set_nodelay(true)?;
        let config = WebSocketConfig::default().max_message_size(Some(FRAME)).max_frame_size(Some(FRAME));
        let url = format!("ws://{address}{}", mode.path());
        let made = timeout(HANDSHAKE, client_async_with_config(url, socket, Some(config))).await?;
        Ok(Self::Socket(Box::new(made.map_err(bad)?.0), way))
    }

    /// By cable, once adb has got through to Leaf.
    pub fn cable(stream: TcpStream) -> Self {
        Self::Cable(Cable::new(stream))
    }

    fn way(&self) -> Way {
        match self {
            Self::Socket(_, way) => *way,
            Self::Pieces(_) => Way::Bluetooth,
            Self::Cable(_) => Way::Cable,
        }
    }

    async fn feed(&mut self, frame: Vec<u8>) -> io::Result<()> {
        match self {
            Self::Socket(socket, _) => socket.feed(Message::Binary(frame.into())).await.map_err(bad),
            Self::Pieces(pieces) => pieces.send(&frame).await,
            Self::Cable(cable) => cable.send(&frame).await,
        }
    }

    async fn flush(&mut self) -> io::Result<()> {
        match self {
            Self::Socket(socket, _) => socket.flush().await.map_err(bad),
            Self::Pieces(_) | Self::Cable(_) => Ok(()),
        }
    }

    /// Safe to stop waiting for at any point.
    async fn next(&mut self) -> io::Result<Next> {
        match self {
            Self::Socket(socket, _) => next_binary(socket).await.map(Next::Frame),
            Self::Pieces(pieces) => pieces.next().await,
            Self::Cable(cable) => cable.next().await.map(Next::Frame),
        }
    }
}

/// What a connection is for. Part of the handshake itself, so one can't be passed off as the other.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    Pair,
    Session,
}

impl Mode {
    pub fn path(self) -> &'static str {
        match self {
            Mode::Pair => "/pair",
            Mode::Session => "/session",
        }
    }

    fn prologue(self) -> &'static [u8] {
        match self {
            Mode::Pair => b"leafdesk 1 pair",
            Mode::Session => b"leafdesk 1 session",
        }
    }
}

pub(crate) fn bad(what: impl Into<Box<dyn std::error::Error + Send + Sync>>) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, what)
}

fn builder(mode: Mode, key: &[u8]) -> Result<Builder<'_>, snow::Error> {
    Builder::new(NOISE.parse()?).local_private_key(key)?.prologue(mode.prologue())
}

pub(crate) fn new_keypair() -> io::Result<snow::Keypair> {
    let params = NOISE.parse().map_err(bad)?;
    Builder::new(params).generate_keypair().map_err(bad)
}

/// What a phone sent.
pub enum Heard {
    Message(Value),
    Piece(u32, Vec<u8>),
    /// Over Bluetooth, these pieces of frames got lost, and the phone has to be asked for them.
    Missing(Vec<(u16, u16)>),
}

/// How many bytes have come and gone.
#[derive(Default)]
pub(crate) struct Moved {
    pub came: AtomicU64,
    pub went: AtomicU64,
    /// What the messages that came were before they were packed.
    pub said: AtomicU64,
}

/// A proved, encrypted conversation with one phone.
pub struct Channel {
    wire: Wire,
    noise: TransportState,
    /// Pieces of a message still arriving. Kept here so that giving up a wait half-way loses nothing.
    arriving: Vec<u8>,
    /// When a frame last came. A long message is many, and the phone is there all the while.
    heard: Instant,
    moved: Arc<Moved>,
}

impl Channel {
    /// To a phone that has been paired. Only it can read the first message, and it answers only a computer it knows.
    pub async fn session(mut wire: Wire, key: &[u8], phone: &[u8]) -> io::Result<Self> {
        timeout(HANDSHAKE, async {
            let mut noise = builder(Mode::Session, key).and_then(|b| b.remote_public_key(phone)).and_then(|b| b.build_initiator()).map_err(bad)?;
            // A Leaf that can't doesn't read this, and says nothing back.
            let asks = if matches!(wire, Wire::Pieces(_)) { serde_json::to_vec(&json!({ "numbered": true, "packed": true }))? } else { Vec::new() };
            say(&mut wire, &mut noise, &asks).await?;
            let said = hear(&mut wire, &mut noise).await?;
            if let Wire::Pieces(pieces) = &mut wire {
                if serde_json::from_slice::<Value>(&said).is_ok_and(|said| said["numbered"] == true) {
                    pieces.number();
                }
            }
            Self::ready(wire, noise)
        })
        .await?
    }

    /// To a phone that has just read this computer's QR code. It speaks first: it knows our key, and we don't know its yet.
    /// Gives the channel, the phone's key and what it said, which must hold the QR code's secret.
    pub async fn pair(mut wire: Wire, key: &[u8], check: impl FnOnce(&Value) -> bool, answer: &Value) -> io::Result<(Self, Vec<u8>, Value)> {
        timeout(HANDSHAKE, async {
            let mut noise = builder(Mode::Pair, key).and_then(|b| b.build_responder()).map_err(bad)?;
            let said: Value = serde_json::from_slice(&hear(&mut wire, &mut noise).await?)?;
            if !check(&said) {
                return Err(io::Error::new(io::ErrorKind::PermissionDenied, "wrong secret"));
            }
            let phone = noise.get_remote_static().ok_or_else(|| bad("no key"))?.to_vec();
            say(&mut wire, &mut noise, &serde_json::to_vec(answer)?).await?;
            Ok((Self::ready(wire, noise)?, phone, said))
        })
        .await?
    }

    /// The phone's end of a session, to test against.
    #[cfg(test)]
    pub async fn answer(mut wire: Wire, key: &[u8]) -> io::Result<Self> {
        let mut noise = builder(Mode::Session, key).and_then(|b| b.build_responder()).map_err(bad)?;
        hear(&mut wire, &mut noise).await?;
        say(&mut wire, &mut noise, b"").await?;
        Self::ready(wire, noise)
    }

    fn ready(wire: Wire, noise: HandshakeState) -> io::Result<Self> {
        Ok(Self { wire, noise: noise.into_transport_mode().map_err(bad)?, arriving: Vec::new(), heard: Instant::now(), moved: Arc::default() })
    }

    pub fn way(&self) -> Way {
        self.wire.way()
    }

    pub fn quiet_for(&self) -> Duration {
        self.heard.elapsed()
    }

    pub(crate) fn moved(&self) -> Arc<Moved> {
        self.moved.clone()
    }

    pub(crate) fn odd(&self) -> Odd {
        if let Wire::Pieces(pieces) = &self.wire { pieces.odd() } else { Odd::default() }
    }

    pub async fn send(&mut self, message: &Value) -> io::Result<()> {
        let content = serde_json::to_vec(message)?;
        if content.len() > LONGEST {
            return Err(bad("message too big"));
        }
        let mut pieces = content.chunks(PIECE).peekable();
        while let Some(piece) = pieces.next() {
            let mut plain = Vec::with_capacity(piece.len() + 1);
            plain.push(if pieces.peek().is_some() { MORE } else { LAST });
            plain.extend_from_slice(piece);
            self.feed(&plain).await?;
        }
        self.wire.flush().await
    }

    /// Part of a file, at most `FILE_PIECE` long.
    pub async fn send_piece(&mut self, transfer: u32, piece: &[u8]) -> io::Result<()> {
        self.feed(&[&[FILE], &transfer.to_be_bytes()[..], piece].concat()).await?;
        self.wire.flush().await
    }

    async fn feed(&mut self, plain: &[u8]) -> io::Result<()> {
        let mut sealed = vec![0; plain.len() + 16];
        let length = self.noise.write_message(plain, &mut sealed).map_err(bad)?;
        sealed.truncate(length);
        self.moved.went.fetch_add(length as u64, Ordering::Relaxed);
        self.wire.feed(sealed).await
    }

    /// The next message or part of a file. Safe to stop waiting for at any point.
    pub async fn receive(&mut self) -> io::Result<Heard> {
        loop {
            let sealed = match self.wire.next().await? {
                Next::Frame(sealed) => sealed,
                Next::Missing(gaps) => return Ok(Heard::Missing(gaps)),
            };
            self.heard = Instant::now();
            self.moved.came.fetch_add(sealed.len() as u64, Ordering::Relaxed);
            let mut plain = vec![0; sealed.len()];
            // A frame changed, dropped, repeated or out of order fails here, and ends the connection.
            let length = self.noise.read_message(&sealed, &mut plain).map_err(bad)?;
            let Some((more, piece)) = plain[..length].split_first() else { return Err(bad("empty")) };
            if *more == FILE {
                let (transfer, piece) = piece.split_first_chunk().ok_or_else(|| bad("too short"))?;
                return Ok(Heard::Piece(u32::from_be_bytes(*transfer), piece.to_vec()));
            }
            if self.arriving.len() + piece.len() > LONGEST {
                return Err(bad("message too big"));
            }
            self.arriving.extend_from_slice(piece);
            if *more == LAST || *more == PACKED {
                let came = std::mem::take(&mut self.arriving);
                let said = if *more == PACKED { unpack(&came)? } else { came };
                self.moved.said.fetch_add(said.len() as u64, Ordering::Relaxed);
                // One that can't be read is no reason to hang up: it came whole, and from the phone.
                return Ok(Heard::Message(serde_json::from_slice(&said).unwrap_or_default()));
            }
        }
    }

    pub async fn close(self) {
        // The other kinds hang up by themselves once they're let go of and everything has gone out.
        if let Wire::Socket(mut socket, _) = self.wire {
            let _ = timeout(Duration::from_secs(1), WebSocketStream::close(&mut *socket, None)).await;
        }
    }
}

/// Never more than a message may be, however little it came as.
fn unpack(packed: &[u8]) -> io::Result<Vec<u8>> {
    let mut plain = Vec::new();
    ZlibDecoder::new(packed).take(LONGEST as u64 + 1).read_to_end(&mut plain).map_err(bad)?;
    if plain.len() > LONGEST { Err(bad("message too big")) } else { Ok(plain) }
}

async fn say(wire: &mut Wire, noise: &mut HandshakeState, payload: &[u8]) -> io::Result<()> {
    let mut message = vec![0; payload.len() + 256];
    let length = noise.write_message(payload, &mut message).map_err(bad)?;
    message.truncate(length);
    wire.feed(message).await?;
    wire.flush().await
}

async fn hear(wire: &mut Wire, noise: &mut HandshakeState) -> io::Result<Vec<u8>> {
    let Next::Frame(message) = wire.next().await? else { return Err(bad("a piece never came")) };
    let mut payload = vec![0; message.len()];
    let length = noise.read_message(&message, &mut payload).map_err(bad)?;
    payload.truncate(length);
    Ok(payload)
}

async fn next_binary(socket: &mut Socket) -> io::Result<Vec<u8>> {
    loop {
        match socket.next().await {
            Some(Ok(Message::Binary(content))) => return Ok(content.to_vec()),
            // Pings are answered by the library.
            Some(Ok(Message::Ping(_) | Message::Pong(_))) => {}
            Some(Ok(_)) | None => return Err(io::ErrorKind::ConnectionAborted.into()),
            // The link itself went, which isn't something wrong with what came over it.
            Some(Err(tokio_tungstenite::tungstenite::Error::Io(e))) => return Err(e),
            Some(Err(e)) => return Err(bad(e)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unpacks_no_more_than_a_message() {
        let pack = |plain: &[u8]| {
            let mut packed = Vec::new();
            flate2::read::ZlibEncoder::new(plain, flate2::Compression::default()).read_to_end(&mut packed).unwrap();
            packed
        };
        assert_eq!(unpack(&pack(b"hello")).unwrap(), b"hello");
        assert!(unpack(&pack(&vec![0; LONGEST])).is_ok() && unpack(&pack(&vec![0; LONGEST + 1])).is_err());
        assert!(unpack(b"not packed").is_err());
    }

    #[test]
    fn cable_then_wifi_then_direct_then_bluetooth() {
        assert!(Way::Cable > Way::Wifi && Way::Wifi > Way::Direct && Way::Direct > Way::Bluetooth);
        assert!(Way::Cable.is_fast() && Way::Wifi.is_fast() && Way::Direct.is_fast() && !Way::Bluetooth.is_fast());
        // As the window reads them (ui/link/host.ts).
        assert_eq!(serde_json::to_value([Way::Cable, Way::Wifi, Way::Direct, Way::Bluetooth]).unwrap(), serde_json::json!(["cable", "wifi", "direct", "bluetooth"]));
    }
}
