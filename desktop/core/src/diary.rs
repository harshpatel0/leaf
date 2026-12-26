//! What happened to the connections lately, to find out what went wrong on a computer nobody else can look at. Only in memory, and
//! without names, keys or passwords, so it can be passed on.

use std::{
    collections::VecDeque,
    sync::{Arc, Mutex},
    time::Instant,
};

use crate::desk::lock;

const MOST: usize = 200;

#[derive(Clone, Default)]
pub(crate) struct Diary(Arc<Mutex<VecDeque<(Instant, String)>>>);

impl Diary {
    pub fn note(&self, what: impl Into<String>) {
        let mut all = lock(&self.0);
        if all.len() == MOST {
            all.pop_front();
        }
        all.push_back((Instant::now(), what.into()));
    }

    /// Oldest first, each with how long ago it was.
    pub fn text(&self) -> String {
        lock(&self.0).iter().map(|(at, what)| format!("{:>8.1} s ago  {what}\n", at.elapsed().as_secs_f32())).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_latest() {
        let diary = Diary::default();
        (0..MOST + 5).for_each(|n| diary.note(format!("no. {n}.")));
        let text = diary.text();
        assert_eq!(text.lines().count(), MOST);
        assert!(!text.contains("no. 4.") && text.contains("no. 5."));
    }
}
