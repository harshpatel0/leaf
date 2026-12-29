//! Three-finger swipes, on Windows. A web page only ever sees a touchpad as a wheel, so where each finger is comes from the touchpad
//! itself (raw input from precision touchpads). Windows does its own thing with three fingers unless that's set to Nothing in its settings,
//! and can't be asked not to, so they're only used when it is. It's only listened to while the tray's window is up.

use std::{mem::size_of, sync::OnceLock, thread};

use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};
use windows::{
    core::w,
    Win32::{
        Devices::HumanInterfaceDevice::{
            HidP_GetCaps, HidP_GetUsageValue, HidP_GetUsages, HidP_GetValueCaps, HidP_Input, HIDP_CAPS, HIDP_STATUS_SUCCESS, HIDP_VALUE_CAPS,
            PHIDP_PREPARSED_DATA,
        },
        Foundation::{HANDLE, HWND, LPARAM, LRESULT, WPARAM},
        System::{
            LibraryLoader::GetModuleHandleW,
            Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD},
        },
        UI::{
            Input::{
                GetRawInputData, GetRawInputDeviceInfoW, RegisterRawInputDevices, HRAWINPUT, RAWINPUTDEVICE, RAWINPUTHEADER, RIDEV_INPUTSINK,
                RIDI_PREPARSEDDATA, RID_INPUT, RIM_TYPEHID,
            },
            WindowsAndMessaging::{
                CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, RegisterClassW, HWND_MESSAGE, MSG, WINDOW_EX_STYLE, WINDOW_STYLE,
                WM_INPUT, WNDCLASSW,
            },
        },
    },
};

use crate::swipe::{Swipe, Way};

/// The HID pages and usages a precision touchpad reports.
const GENERIC: u16 = 0x01;
const DIGITISER: u16 = 0x0D;
const TOUCHPAD: u16 = 0x05;
const X: u16 = 0x30;
const Y: u16 = 0x31;
const CONTACT_ID: u16 = 0x51;
const CONTACT_COUNT: u16 = 0x54;
/// The finger is on the touchpad.
const TIP: u16 = 0x42;

static APP: OnceLock<AppHandle> = OnceLock::new();

pub fn set_up(app: &AppHandle) {
    if APP.set(app.clone()).is_err() {
        return;
    }
    thread::spawn(|| {
        // Safety: the window and its messages stay on this thread.
        if let Err(why) = unsafe { listen() } {
            eprintln!("the touchpad: {why}");
        }
    });
}

unsafe fn listen() -> windows::core::Result<()> {
    let instance = GetModuleHandleW(None)?;
    let class = WNDCLASSW { lpfnWndProc: Some(heard), hInstance: instance.into(), lpszClassName: w!("LeafDeskTouchpad"), ..Default::default() };
    RegisterClassW(&class);
    let window = CreateWindowExW(WINDOW_EX_STYLE(0), class.lpszClassName, None, WINDOW_STYLE(0), 0, 0, 0, 0, Some(HWND_MESSAGE), None, Some(instance.into()), None)?;
    let touchpad = RAWINPUTDEVICE { usUsagePage: DIGITISER, usUsage: TOUCHPAD, dwFlags: RIDEV_INPUTSINK, hwndTarget: window };
    RegisterRawInputDevices(&[touchpad], size_of::<RAWINPUTDEVICE>() as u32)?;
    let mut message = MSG::default();
    while GetMessageW(&mut message, None, 0, 0).as_bool() {
        DispatchMessageW(&message);
    }
    Ok(())
}

unsafe extern "system" fn heard(window: HWND, message: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if message == WM_INPUT {
        input(HRAWINPUT(lparam.0 as _));
    }
    DefWindowProcW(window, message, wparam, lparam)
}

/// Whether Windows leaves three-finger swipes alone. It isn't a documented setting, so anything but a plain 0 counts as no.
fn free() -> bool {
    let (mut value, mut size) = (u32::MAX, size_of::<u32>() as u32);
    let key = w!("Software\\Microsoft\\Windows\\CurrentVersion\\PrecisionTouchPad");
    // Safety: a number is read into a number, and `size` says how big it is.
    let got = unsafe { RegGetValueW(HKEY_CURRENT_USER, key, w!("ThreeFingerSlideEnabled"), RRF_RT_REG_DWORD, None, Some((&raw mut value).cast()), Some(&mut size)) };
    got.is_ok() && value == 0
}

/// A frame of fingers can take more than one report: the first says how many there are.
#[derive(Default)]
struct Frame {
    expected: usize,
    seen: usize,
    down: Vec<(u32, f64, f64)>,
    swipe: Swipe,
}

thread_local! {
    static FRAME: std::cell::RefCell<Frame> = Default::default();
}

unsafe fn input(handle: HRAWINPUT) {
    let Some(app) = APP.get() else { return };
    if !app.get_webview_window("tray").is_some_and(|window| window.is_visible().unwrap_or(false)) {
        return;
    }
    let header = size_of::<RAWINPUTHEADER>() as u32;
    let mut size = 0;
    if GetRawInputData(handle, RID_INPUT, None, &mut size, header) != 0 || size < header + 8 {
        return;
    }
    // In 8s, so what's in it is lined up.
    let mut data = vec![0u64; (size as usize).div_ceil(8)];
    if GetRawInputData(handle, RID_INPUT, Some(data.as_mut_ptr().cast()), &mut size, header) != size {
        return;
    }
    let bytes = std::slice::from_raw_parts_mut(data.as_mut_ptr().cast::<u8>(), size as usize);
    let head = &*bytes.as_ptr().cast::<RAWINPUTHEADER>();
    if head.dwType != RIM_TYPEHID.0 {
        return;
    }
    let after = &bytes[header as usize..];
    let each = u32::from_ne_bytes([after[0], after[1], after[2], after[3]]) as usize;
    let count = u32::from_ne_bytes([after[4], after[5], after[6], after[7]]) as usize;
    let Some(parsed) = preparsed(head.hDevice) else { return };
    let fingers = fingers(PHIDP_PREPARSED_DATA(parsed.as_ptr() as isize));
    let reports = &mut bytes[header as usize + 8..];
    for report in reports.chunks_exact_mut(each.max(1)).take(count) {
        read(app, PHIDP_PREPARSED_DATA(parsed.as_ptr() as isize), &fingers, report);
    }
}

/// How the device's reports are laid out.
unsafe fn preparsed(device: HANDLE) -> Option<Vec<u64>> {
    let mut size = 0;
    GetRawInputDeviceInfoW(Some(device), RIDI_PREPARSEDDATA, None, &mut size);
    if size == 0 {
        return None;
    }
    let mut data = vec![0u64; (size as usize).div_ceil(8)];
    (GetRawInputDeviceInfoW(Some(device), RIDI_PREPARSEDDATA, Some(data.as_mut_ptr().cast()), &mut size) != u32::MAX).then_some(data)
}

/// A place in a report for one finger, and how far across and down it can say.
struct Finger {
    collection: u16,
    width: f64,
    height: f64,
}

unsafe fn fingers(parsed: PHIDP_PREPARSED_DATA) -> Vec<Finger> {
    let mut caps = HIDP_CAPS::default();
    if HidP_GetCaps(parsed, &mut caps) != HIDP_STATUS_SUCCESS {
        return Vec::new();
    }
    let mut length = caps.NumberInputValueCaps;
    let mut values = vec![HIDP_VALUE_CAPS::default(); length as usize];
    if HidP_GetValueCaps(HidP_Input, values.as_mut_ptr(), &mut length, parsed) != HIDP_STATUS_SUCCESS {
        return Vec::new();
    }
    values.truncate(length as usize);
    let usage = |cap: &HIDP_VALUE_CAPS| if cap.IsRange { cap.Anonymous.Range.UsageMin } else { cap.Anonymous.NotRange.Usage };
    let max = |collection: u16, wanted: u16| values.iter().find(|cap| cap.LinkCollection == collection && cap.UsagePage == GENERIC && usage(cap) == wanted).map(|cap| f64::from(cap.LogicalMax));
    values
        .iter()
        .filter(|cap| cap.UsagePage == GENERIC && usage(cap) == X)
        .filter_map(|cap| {
            let collection = cap.LinkCollection;
            Some(Finger { collection, width: max(collection, X)?, height: max(collection, Y)? })
        })
        .collect()
}

unsafe fn value(parsed: PHIDP_PREPARSED_DATA, page: u16, collection: u16, usage: u16, report: &[u8]) -> Option<u32> {
    let mut value = 0;
    (HidP_GetUsageValue(HidP_Input, page, Some(collection), usage, &mut value, parsed, report) == HIDP_STATUS_SUCCESS).then_some(value)
}

unsafe fn read(app: &AppHandle, parsed: PHIDP_PREPARSED_DATA, fingers: &[Finger], report: &mut [u8]) {
    let count = value(parsed, DIGITISER, 0, CONTACT_COUNT, report).unwrap_or(0) as usize;
    FRAME.with_borrow_mut(|frame| {
        if count > 0 {
            (frame.expected, frame.seen) = (count, 0);
            frame.down.clear();
        }
        for finger in fingers {
            if frame.seen >= frame.expected {
                break;
            }
            frame.seen += 1;
            let mut pressed = [0u16; 8];
            let mut length = pressed.len() as u32;
            let got = HidP_GetUsages(HidP_Input, DIGITISER, Some(finger.collection), pressed.as_mut_ptr(), &mut length, parsed, report);
            if got != HIDP_STATUS_SUCCESS || !pressed[..length as usize].contains(&TIP) {
                continue;
            }
            let (Some(id), Some(x), Some(y)) = (value(parsed, DIGITISER, finger.collection, CONTACT_ID, report), value(parsed, GENERIC, finger.collection, X, report), value(parsed, GENERIC, finger.collection, Y, report)) else {
                continue;
            };
            frame.down.push((id, f64::from(x) / finger.width, f64::from(y) / finger.height));
        }
        if frame.expected == 0 || frame.seen < frame.expected {
            return;
        }
        let way = match frame.swipe.moved(&frame.down) {
            Some(Way::Up) => "up",
            Some(Way::Down) => "down",
            None => return,
        };
        if !free() {
            return;
        }
        let _ = app.emit_to("tray", "desk", json!({ "event": "swipe", "way": way }));
    });
}
