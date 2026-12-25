//! What you do on the phone's screen, as scrcpy's server wants to hear it (its control/ControlMessageReader.java, for the version in screen.rs).

use serde::Deserialize;

/// Its ids for touches that aren't a mouse: one finger, and a second for pinching.
const FINGERS: [i64; 2] = [-2, -3];
const MOUSE: i64 = -1;
const LONGEST_NAME: usize = 255;
const LONGEST_TEXT: usize = 300;
const LONGEST_COPY: usize = 200_000;

#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Press {
    Down,
    Up,
    Move,
}

/// Where on the picture, and how big the picture is: a touch from before the phone turned means nothing after.
#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
pub struct At {
    pub x: i32,
    pub y: i32,
    pub width: u16,
    pub height: u16,
}

/// `ScreenInput` in ui/link/host.ts.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "do", rename_all = "camelCase")]
pub enum Input {
    Touch { press: Press, at: At, finger: u8 },
    /// A mouse as itself: the button this is about, and all that are down now, by Android's numbers. Moving with none down hovers.
    Mouse { press: Press, at: At, button: u32, buttons: u32 },
    /// In notches of a mouse's wheel.
    Scroll { at: At, across: f32, down: f32 },
    /// Android's own number for a key (`KeyEvent`).
    Key { press: Press, code: u32, repeat: u32, meta: u32 },
    Text { text: String },
    /// Back, or wakes the screen.
    Back { press: Press },
    /// Pastes this, by way of the phone's clipboard.
    Paste { text: String },
    Notifications,
    QuickSettings,
    Rotate,
    /// The phone's own screen, while its picture stays here.
    Light { on: bool },
    /// Only a desktop's: how big it is from here on.
    Size { width: u16, height: u16 },
    /// Opens an app: its package, or a question mark and how its name starts.
    App { name: String },
}

/// A string no longer than that, cut between letters.
fn cut(text: &str, most: usize) -> &str {
    let end = (0..=most.min(text.len())).rev().find(|end| text.is_char_boundary(*end)).unwrap_or(0);
    &text[..end]
}

impl Press {
    /// Android's numbers for them.
    fn number(self) -> u8 {
        match self {
            Press::Down => 0,
            Press::Up => 1,
            Press::Move => 2,
        }
    }
}

impl At {
    fn write(self, to: &mut Vec<u8>) {
        to.extend(self.x.to_be_bytes());
        to.extend(self.y.to_be_bytes());
        to.extend(self.width.to_be_bytes());
        to.extend(self.height.to_be_bytes());
    }
}

impl Input {
    pub fn write(&self, to: &mut Vec<u8>) {
        match self {
            Input::Key { press, code, repeat, meta } => {
                to.extend([0, press.number()]);
                for number in [code, repeat, meta] {
                    to.extend(number.to_be_bytes());
                }
            }
            Input::Text { text } => {
                let text = cut(text, LONGEST_TEXT);
                to.push(1);
                to.extend((text.len() as u32).to_be_bytes());
                to.extend(text.as_bytes());
            }
            Input::Touch { press, at, finger } => {
                to.extend([2, press.number()]);
                to.extend(FINGERS[usize::from(*finger).min(1)].to_be_bytes());
                at.write(to);
                // How hard.
                to.extend(if *press == Press::Up { [0, 0] } else { [0xff, 0xff] });
                // Which buttons: a finger has none.
                to.extend([0; 8]);
            }
            Input::Mouse { press, at, button, buttons } => {
                const HOVER: u8 = 7;
                to.extend([2, if *press == Press::Move && *buttons == 0 { HOVER } else { press.number() }]);
                to.extend(MOUSE.to_be_bytes());
                at.write(to);
                to.extend(if *buttons == 0 { [0, 0] } else { [0xff, 0xff] });
                to.extend(button.to_be_bytes());
                to.extend(buttons.to_be_bytes());
            }
            Input::Scroll { at, across, down } => {
                to.push(3);
                at.write(to);
                for by in [across, down] {
                    // A fraction of 16 notches, in 15 bits.
                    let part = (by / 16.0).clamp(-1.0, 1.0) * 32768.0;
                    to.extend((part.min(32767.0) as i16).to_be_bytes());
                }
                to.extend([0; 4]);
            }
            Input::Back { press } => to.extend([4, press.number()]),
            Input::Notifications => to.push(5),
            Input::QuickSettings => to.push(6),
            Input::Paste { text } => {
                let text = cut(text, LONGEST_COPY);
                // No number to answer to, and paste it.
                to.extend([9, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
                to.extend((text.len() as u32).to_be_bytes());
                to.extend(text.as_bytes());
            }
            Input::Light { on } => to.extend([10, u8::from(*on)]),
            Input::Rotate => to.push(11),
            Input::App { name } => {
                let name = cut(name, LONGEST_NAME);
                to.extend([16, name.len() as u8]);
                to.extend(name.as_bytes());
            }
            Input::Size { width, height } => {
                to.push(21);
                to.extend(width.to_be_bytes());
                to.extend(height.to_be_bytes());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn written(input: Input) -> Vec<u8> {
        let mut bytes = Vec::new();
        input.write(&mut bytes);
        bytes
    }

    /// As scrcpy's own test has them (app/tests/test_control_msg_serialize.c), but for the finger.
    #[test]
    fn as_scrcpy_writes_them() {
        let at = At { x: 260, y: 1026, width: 1080, height: 1920 };
        assert_eq!(written(Input::Key { press: Press::Up, code: 66, repeat: 5, meta: 0x41 }), [0, 1, 0, 0, 0, 0x42, 0, 0, 0, 5, 0, 0, 0, 0x41]);
        assert_eq!(written(Input::Text { text: "hello, world!".into() }), b"\x01\0\0\0\x0dhello, world!");
        let scroll = written(Input::Scroll { at, across: 16.0, down: -16.0 });
        assert_eq!(scroll, [3, 0, 0, 1, 4, 0, 0, 4, 2, 4, 0x38, 7, 0x80, 0x7f, 0xff, 0x80, 0, 0, 0, 0, 0]);
        let touch = written(Input::Touch { press: Press::Down, at, finger: 0 });
        assert_eq!(touch.len(), 32);
        assert_eq!(touch[..10], [2, 0, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xfe]);
        assert_eq!(touch[10..24], [0, 0, 1, 4, 0, 0, 4, 2, 4, 0x38, 7, 0x80, 0xff, 0xff]);
        assert_eq!(written(Input::Paste { text: "hi".into() }), [9, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 2, b'h', b'i']);
        assert_eq!(written(Input::Light { on: false }), [10, 0]);
        assert_eq!(written(Input::App { name: "?Clock".into() }), b"\x10\x06?Clock");
        assert_eq!(written(Input::Size { width: 1280, height: 720 }), [21, 5, 0, 2, 0xd0]);
        let right = written(Input::Mouse { press: Press::Down, at, button: 2, buttons: 2 });
        assert_eq!(right[..10], [2, 0, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
        assert_eq!(right[22..], [0xff, 0xff, 0, 0, 0, 2, 0, 0, 0, 2]);
        let hover = written(Input::Mouse { press: Press::Move, at, button: 0, buttons: 0 });
        assert_eq!((hover[1], &hover[22..]), (7, &[0; 10][..]));
    }

    #[test]
    fn cuts_between_letters() {
        assert_eq!(cut("ab😀", 4), "ab");
        assert_eq!(cut("ab", 9), "ab");
    }

    #[test]
    fn reads_what_the_window_says() {
        let read = |json: &str| serde_json::from_str::<Input>(json).unwrap();
        assert_eq!(read(r#"{"do":"quickSettings"}"#), Input::QuickSettings);
        let at = At { x: 1, y: 2, width: 3, height: 4 };
        assert_eq!(read(r#"{"do":"touch","press":"move","finger":0,"at":{"x":1,"y":2,"width":3,"height":4}}"#), Input::Touch { press: Press::Move, at, finger: 0 });
    }
}
