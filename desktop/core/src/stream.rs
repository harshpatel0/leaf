//! Frames over Bluetooth, which carries a few hundred bytes at a time: each has its length in front (four bytes, big-endian), and the
//! lot is cut wherever it has to be. The other half is DeskStream.kt in modules/desk-module.

use std::{collections::VecDeque, io};

use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpStream,
    sync::mpsc,
};

use crate::channel::{bad, FRAME};

/// Both directions of a connection made of pieces. Whoever made it carries them, in order.
pub(crate) struct Pieces {
    out: mpsc::Sender<Vec<u8>>,
    heard: mpsc::Receiver<Vec<u8>>,
    /// The longest piece that can go out.
    most: usize,
    arriving: Vec<u8>,
    frames: VecDeque<Vec<u8>>,
}

impl Pieces {
    pub fn new(out: mpsc::Sender<Vec<u8>>, heard: mpsc::Receiver<Vec<u8>>, most: usize) -> Self {
        Self { out, heard, most, arriving: Vec::new(), frames: VecDeque::new() }
    }

    pub async fn send(&mut self, frame: &[u8]) -> io::Result<()> {
        let length = u32::try_from(frame.len()).map_err(bad)?;
        let whole = [&length.to_be_bytes()[..], frame].concat();
        for piece in whole.chunks(self.most) {
            self.out.send(piece.to_vec()).await.map_err(|_| io::ErrorKind::ConnectionAborted)?;
        }
        Ok(())
    }

    /// Safe to stop waiting for at any point.
    pub async fn next(&mut self) -> io::Result<Vec<u8>> {
        loop {
            if let Some(frame) = self.frames.pop_front() {
                return Ok(frame);
            }
            let piece = self.heard.recv().await.ok_or(io::ErrorKind::ConnectionAborted)?;
            self.add(&piece)?;
        }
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
        for frame in &frames {
            assert_eq!(&to.next().await.unwrap(), frame);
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
