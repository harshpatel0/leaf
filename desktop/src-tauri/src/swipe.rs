//! Three fingers moving up or down a touchpad, from where each finger is. Which way the system says it is in touchpad.rs.

use std::collections::BTreeMap;

/// This much of the touchpad's height is a swipe.
const FAR: f64 = 0.15;
const FINGERS: usize = 3;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Way {
    Up,
    Down,
}

#[derive(Default)]
pub struct Swipe {
    /// Where each finger was when the third came down.
    from: BTreeMap<u32, (f64, f64)>,
    /// One swipe says one thing.
    done: bool,
}

impl Swipe {
    /// Every finger that's down now, by its number, with `x` and `y` from 0 to 1 across the touchpad.
    pub fn moved(&mut self, down: &[(u32, f64, f64)]) -> Option<Way> {
        if down.is_empty() {
            *self = Self::default();
            return None;
        }
        if down.len() < FINGERS || self.done {
            return None;
        }
        if self.from.is_empty() {
            self.from = down.iter().map(|&(id, x, y)| (id, (x, y))).collect();
            return None;
        }
        let moved: Vec<(f64, f64)> = down.iter().filter_map(|&(id, x, y)| self.from.get(&id).map(|&(from_x, from_y)| (x - from_x, y - from_y))).collect();
        if moved.len() < FINGERS {
            return None;
        }
        let count = moved.len() as f64;
        let (x, y) = moved.iter().fold((0.0, 0.0), |sum, one| (sum.0 + one.0 / count, sum.1 + one.1 / count));
        // Sideways is the system's, for moving between windows.
        if y.abs() < FAR || y.abs() < x.abs() {
            return None;
        }
        self.done = true;
        Some(if y < 0.0 { Way::Up } else { Way::Down })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn three(y: f64) -> [(u32, f64, f64); 3] {
        [(0, 0.3, y), (1, 0.5, y), (2, 0.7, y)]
    }

    #[test]
    fn three_fingers_up_or_down_once() {
        let mut swipe = Swipe::default();
        assert_eq!(swipe.moved(&three(0.8)), None);
        assert_eq!(swipe.moved(&three(0.75)), None);
        assert_eq!(swipe.moved(&three(0.5)), Some(Way::Up));
        assert_eq!(swipe.moved(&three(0.1)), None);
        assert_eq!(swipe.moved(&[]), None);
        swipe.moved(&three(0.2));
        assert_eq!(swipe.moved(&three(0.6)), Some(Way::Down));
    }

    #[test]
    fn two_fingers_scroll_and_sideways_is_left_alone() {
        let mut swipe = Swipe::default();
        swipe.moved(&[(0, 0.3, 0.8), (1, 0.5, 0.8)]);
        assert_eq!(swipe.moved(&[(0, 0.3, 0.1), (1, 0.5, 0.1)]), None);
        swipe.moved(&[]);
        swipe.moved(&[(0, 0.1, 0.5), (1, 0.2, 0.5), (2, 0.3, 0.5)]);
        assert_eq!(swipe.moved(&[(0, 0.7, 0.3), (1, 0.8, 0.3), (2, 0.9, 0.3)]), None);
    }
}
