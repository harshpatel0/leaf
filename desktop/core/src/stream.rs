//! Frames over Bluetooth, which carries a few hundred bytes at a time: each has its length in front (four bytes, big-endian), and the
//! lot is cut wherever it has to be. The other half is DeskStream.kt in modules/desk-module.

use std::{
    collections::{HashMap, VecDeque},
    io,
    time::Duration,
};

use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpStream,
    sync::mpsc,
    time::{timeout_at, Instant},
};

use crate::channel::{bad, FRAME};

/// How long a piece may be late before it's asked for again, and how long before that is asked again.
const LATE: Duration = Duration::from_millis(300);
const ASK_AGAIN: Duration = Duration::from_secs(1);
/// Without it for this long, there's no going on.
const LOST: Duration = Duration::from_secs(20);
/// Pieces that came before their turn. The phone doesn't remember more than this either (`REMEMBERED` in DeskNearby.kt).
const MOST_EARLY: usize = 2048;
/// Gaps asked about in one go.
const MOST_GAPS: usize = 32;

/// What came next.
pub(crate) enum Next {
    Frame(Vec<u8>),
    /// These pieces haven't come, and the phone should send them again: for each gap the first, and how many.
    Missing(Vec<(u16, u16)>),
}

/// The phone numbers its pieces, two bytes in front, as Windows doesn't promise to hand them over in order, once each, or at all.
#[derive(Default)]
struct Numbers {
    /// Whose turn it is.
    next: u16,
    early: HashMap<u16, Vec<u8>>,
    /// Since when that one's been missed, and when to ask for it.
    missed: Option<(Instant, Instant)>,
    odd: Odd,
}

/// How often something was the matter with the pieces.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) struct Odd {
    /// Came before their turn.
    pub early: u32,
    pub twice: u32,
    /// Had to be asked for.
    pub asked: u32,
}

/// Both directions of a connection made of pieces. Whoever made it carries them, in order.
pub(crate) struct Pieces {
    out: mpsc::Sender<Vec<u8>>,
    heard: mpsc::Receiver<Vec<u8>>,
    /// The longest piece that can go out.
    most: usize,
    arriving: Vec<u8>,
    frames: VecDeque<Vec<u8>>,
    numbers: Option<Numbers>,
}

impl Pieces {
    pub fn new(out: mpsc::Sender<Vec<u8>>, heard: mpsc::Receiver<Vec<u8>>, most: usize) -> Self {
        Self { out, heard, most, arriving: Vec::new(), frames: VecDeque::new(), numbers: None }
    }

    pub async fn send(&mut self, frame: &[u8]) -> io::Result<()> {
        let length = u32::try_from(frame.len()).map_err(bad)?;
        let whole = [&length.to_be_bytes()[..], frame].concat();
        for piece in whole.chunks(self.most) {
            self.out.send(piece.to_vec()).await.map_err(|_| io::ErrorKind::ConnectionAborted)?;
        }
        Ok(())
    }

    /// From the next piece on, they're numbered.
    pub fn number(&mut self) {
        self.numbers = Some(Numbers::default());
    }

    pub fn odd(&self) -> Odd {
        self.numbers.as_ref().map(|numbers| numbers.odd).unwrap_or_default()
    }

    /// Safe to stop waiting for at any point.
    pub async fn next(&mut self) -> io::Result<Next> {
        loop {
            if let Some(frame) = self.frames.pop_front() {
                return Ok(Next::Frame(frame));
            }
            let piece = match self.numbers.as_ref().and_then(|numbers| numbers.missed) {
                None => self.heard.recv().await,
                // Not left to the wait below, which never looks at the time while more keeps coming.
                Some((_, ask)) if ask <= Instant::now() => return self.miss(),
                Some((_, ask)) => match timeout_at(ask, self.heard.recv()).await {
                    Ok(piece) => piece,
                    Err(_) => return self.miss(),
                },
            };
            let piece = piece.ok_or(io::ErrorKind::ConnectionAborted)?;
            self.sort(piece)?;
        }
    }

    fn miss(&mut self) -> io::Result<Next> {
        let numbers = self.numbers.as_mut().ok_or(io::ErrorKind::InvalidData)?;
        let now = Instant::now();
        let since = numbers.missed.map_or(now, |(since, _)| since);
        if now - since > LOST {
            return Err(bad("a piece never came"));
        }
        numbers.missed = Some((since, now + ASK_AGAIN));
        let mut here: Vec<u16> = numbers.early.keys().map(|n| n.wrapping_sub(numbers.next)).collect();
        here.sort_unstable();
        let (mut gaps, mut turn) = (Vec::new(), 0);
        for ahead in here {
            if ahead > turn && gaps.len() < MOST_GAPS {
                gaps.push((numbers.next.wrapping_add(turn), ahead - turn));
            }
            turn = ahead + 1;
        }
        numbers.odd.asked += gaps.iter().map(|(_, count)| u32::from(*count)).sum::<u32>();
        Ok(Next::Missing(gaps))
    }

    /// Adds a piece when it's its turn, and those that were waiting for it.
    fn sort(&mut self, piece: Vec<u8>) -> io::Result<()> {
        let Some(numbers) = self.numbers.as_mut() else { return self.add(&piece) };
        let (number, piece) = piece.split_first_chunk::<2>().ok_or_else(|| bad("not a piece"))?;
        let number = u16::from_be_bytes(*number);
        let ahead = number.wrapping_sub(numbers.next);
        if ahead > u16::MAX / 2 || numbers.early.contains_key(&number) {
            numbers.odd.twice += 1;
            return Ok(());
        }
        if ahead > 0 {
            if numbers.early.len() >= MOST_EARLY {
                return Err(bad("a piece never came"));
            }
            numbers.odd.early += 1;
            numbers.early.insert(number, piece.to_vec());
            let now = Instant::now();
            numbers.missed.get_or_insert((now, now + LATE));
            return Ok(());
        }
        let mut turn = vec![piece.to_vec()];
        numbers.next = numbers.next.wrapping_add(1);
        while let Some(piece) = numbers.early.remove(&numbers.next) {
            turn.push(piece);
            numbers.next = numbers.next.wrapping_add(1);
        }
        let now = Instant::now();
        // Another may be missing further on.
        numbers.missed = (!numbers.early.is_empty()).then_some((now, now + LATE));
        turn.iter().try_for_each(|piece| self.add(piece))
    }

    fn add(&mut self, piece: &[u8]) -> io::Result<()> {
        self.arriving.extend_from_slice(piece);
        while let Some(frame) = take(&mut self.arriving)? {
            self.frames.push_back(frame);
        }
        Ok(())
    }
}

/// The first frame in there, once all of it is.
fn take(arriving: &mut Vec<u8>) -> io::Result<Option<Vec<u8>>> {
    let Some((length, rest)) = arriving.split_first_chunk::<4>() else { return Ok(None) };
    let length = u32::from_be_bytes(*length) as usize;
    if length == 0 || length > FRAME {
        return Err(bad("not a frame"));
    }
    if rest.len() < length {
        return Ok(None);
    }
    let frame = rest[..length].to_vec();
    arriving.drain(..4 + length);
    Ok(Some(frame))
}

/// By cable: the same frames, on a connection that adb carries.
pub(crate) struct Cable {
    stream: TcpStream,
    arriving: Vec<u8>,
}

impl Cable {
    pub fn new(stream: TcpStream) -> Self {
        Self { stream, arriving: Vec::new() }
    }

    pub async fn send(&mut self, frame: &[u8]) -> io::Result<()> {
        let length = u32::try_from(frame.len()).map_err(bad)?;
        self.stream.write_all(&[&length.to_be_bytes()[..], frame].concat()).await
    }

    /// Safe to stop waiting for at any point.
    pub async fn next(&mut self) -> io::Result<Vec<u8>> {
        loop {
            if let Some(frame) = take(&mut self.arriving)? {
                return Ok(frame);
            }
            if self.stream.read_buf(&mut self.arriving).await? == 0 {
                return Err(io::ErrorKind::ConnectionAborted.into());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn frame(pieces: &mut Pieces) -> Vec<u8> {
        match pieces.next().await.unwrap() {
            Next::Frame(frame) => frame,
            Next::Missing(gaps) => panic!("missing {gaps:?}"),
        }
    }

    /// As the phone cuts one: each piece with its number.
    fn numbered(first: u16, frame: &[u8]) -> Vec<Vec<u8>> {
        let whole = [&u32::try_from(frame.len()).unwrap().to_be_bytes()[..], frame].concat();
        whole.chunks(18).zip(0..).map(|(piece, n)| [&first.wrapping_add(n).to_be_bytes()[..], piece].concat()).collect()
    }

    fn by_number() -> (mpsc::Sender<Vec<u8>>, Pieces) {
        let (say, heard) = mpsc::channel(100);
        let mut pieces = Pieces::new(mpsc::channel(1).0, heard, 20);
        pieces.number();
        (say, pieces)
    }

    #[tokio::test]
    async fn pieces_are_put_in_order_and_taken_once() {
        let (say, mut to) = by_number();
        // Past the last number there is.
        to.numbers.as_mut().unwrap().next = u16::MAX - 1;
        let (content, mut sent) = (vec![7; 100], numbered(u16::MAX - 1, &[7; 100]));
        sent.swap(0, 1);
        sent.swap(3, 5);
        sent.insert(4, sent[1].clone());
        sent.push(sent[2].clone());
        sent.extend(numbered(4, &[8; 3]));
        for piece in sent {
            say.send(piece).await.unwrap();
        }
        assert_eq!(frame(&mut to).await, content);
        assert_eq!(frame(&mut to).await, [8; 3]);
        assert_eq!((to.odd().twice, to.odd().asked), (2, 0));
        assert!(to.odd().early >= 2);
    }

    #[tokio::test(start_paused = true)]
    async fn a_lost_piece_is_asked_for() {
        let (say, mut to) = by_number();
        let sent = numbered(0, &[9; 100]);
        for (n, piece) in sent.iter().enumerate() {
            if n != 1 && n != 2 && n != 4 {
                say.send(piece.clone()).await.unwrap();
            }
        }
        for _ in 0..2 {
            assert!(matches!(to.next().await.unwrap(), Next::Missing(gaps) if gaps == [(1, 2), (4, 1)]));
        }
        say.send(sent[1].clone()).await.unwrap();
        assert!(matches!(to.next().await.unwrap(), Next::Missing(gaps) if gaps == [(2, 1), (4, 1)]));
        say.send(sent[2].clone()).await.unwrap();
        say.send(sent[4].clone()).await.unwrap();
        assert_eq!(frame(&mut to).await, [9; 100]);
        // One that never comes ends it.
        say.send(numbered(20, &[1])[0].clone()).await.unwrap();
        while to.next().await.is_ok() {}
        drop(say);
    }

    #[tokio::test]
    async fn frames_survive_being_cut_up() {
        let (out, carried) = mpsc::channel(10_000);
        let (_keep, silent) = mpsc::channel(1);
        let (unused, _unheard) = mpsc::channel(1);
        let mut from = Pieces::new(out, silent, 20);
        let mut to = Pieces::new(unused, carried, 20);
        let frames = [vec![1], vec![2; 15], vec![3; 16], vec![4; 17], vec![5; FRAME]];
        for frame in &frames {
            from.send(frame).await.unwrap();
        }
        for sent in &frames {
            assert_eq!(&frame(&mut to).await, sent);
        }
        drop(from);
        assert!(to.next().await.is_err());
    }

    #[tokio::test]
    async fn frames_go_by_cable() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let (near, far) = tokio::join!(TcpStream::connect(listener.local_addr().unwrap()), listener.accept());
        let (mut from, mut to) = (Cable::new(near.unwrap()), Cable::new(far.unwrap().0));
        let frames = [vec![1], vec![2; 5000], vec![3; FRAME]];
        for frame in &frames {
            from.send(frame).await.unwrap();
        }
        for frame in &frames {
            assert_eq!(&to.next().await.unwrap(), frame);
        }
        drop(from);
        assert!(to.next().await.is_err());
    }

    #[tokio::test]
    async fn nonsense_ends_it() {
        for wrong in [[0, 0, 0, 0], [0, 1, 0, 0]] {
            let (say, heard) = mpsc::channel(1);
            let (out, _unheard) = mpsc::channel(1);
            say.send(wrong.to_vec()).await.unwrap();
            assert!(Pieces::new(out, heard, 20).next().await.is_err());
        }
    }
}
