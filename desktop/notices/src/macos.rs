//! Notification Centre. It only takes notifications from an app in a bundle, so there are none from `tauri dev`.

use std::{
    collections::HashMap,
    fs,
    path::Path,
    sync::{Arc, Mutex, MutexGuard, OnceLock},
};

use block2::{DynBlock, RcBlock};
use objc2::{define_class, msg_send, rc::Retained, runtime::{Bool, NSObject, NSObjectProtocol, ProtocolObject}, AnyThread, DefinedClass};
use objc2_foundation::{NSArray, NSBundle, NSError, NSSet, NSString, NSURL};
use objc2_user_notifications::{
    UNAuthorizationOptions, UNMutableNotificationContent, UNNotification, UNNotificationAction, UNNotificationActionOptions, UNNotificationAttachment, UNNotificationCategory,
    UNNotificationCategoryOptions, UNNotificationDefaultActionIdentifier, UNNotificationPresentationOptions, UNNotificationRequest, UNNotificationResponse, UNNotificationSound,
    UNTextInputNotificationAction, UNTextInputNotificationResponse, UNUserNotificationCenter, UNUserNotificationCenterDelegate,
};

use crate::{name_of, pressed, tag, Action, App, Listener, Notice, OPEN, REPLY};

/// Which notice each tag is.
type Shown = Arc<Mutex<HashMap<String, String>>>;

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

struct Ears {
    heard: Listener,
    shown: Shown,
}

define_class!(
    // SAFETY: NSObject has no rules for what's made from it, and this has no Drop of its own.
    #[unsafe(super(NSObject))]
    #[name = "LeafDeskNotices"]
    #[ivars = Ears]
    struct Delegate;

    unsafe impl NSObjectProtocol for Delegate {}

    unsafe impl UNUserNotificationCenterDelegate for Delegate {
        /// LeafDesk itself is in front: it's worth showing all the same, as the window decides which are news.
        #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
        fn will_present(&self, _: &UNUserNotificationCenter, _: &UNNotification, done: &DynBlock<dyn Fn(UNNotificationPresentationOptions)>) {
            done.call((UNNotificationPresentationOptions::Banner | UNNotificationPresentationOptions::List | UNNotificationPresentationOptions::Sound,));
        }

        #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
        fn did_receive(&self, _: &UNUserNotificationCenter, response: &UNNotificationResponse, done: &DynBlock<dyn Fn()>) {
            let name = response.actionIdentifier();
            // SAFETY: a constant of the system's.
            let clicked = &*name == unsafe { UNNotificationDefaultActionIdentifier };
            let typed = response.downcast_ref::<UNTextInputNotificationResponse>().map(|r| r.userText().to_string());
            let key = lock(&self.ivars().shown).get(&response.notification().request().identifier().to_string()).cloned();
            let name = name.to_string();
            let what = pressed(if clicked { OPEN } else { &name }, typed);
            if let (Some(key), Some(what)) = (key, what) {
                (self.ivars().heard)(&key, what);
            }
            done.call(());
        }
    }
);

impl Delegate {
    fn new(ears: Ears) -> Retained<Self> {
        let this = Self::alloc().set_ivars(ears);
        // SAFETY: how every NSObject is started.
        unsafe { msg_send![super(this), init] }
    }
}

pub struct Notices {
    heard: Listener,
    shown: Shown,
    ready: OnceLock<()>,
    /// The sets of buttons there have been so far, by name: macOS has to know them before one is shown.
    sets: Mutex<HashMap<String, (Option<String>, Vec<Action>)>>,
}

impl Notices {
    pub fn new(_: App, heard: Listener) -> Self {
        Self { heard, shown: Shown::default(), ready: OnceLock::new(), sets: Mutex::default() }
    }

    fn centre(&self) -> Result<Retained<UNUserNotificationCenter>, String> {
        // Without a bundle, asking for it ends the program.
        if NSBundle::mainBundle().bundleIdentifier().is_none() {
            return Err("macOS only shows notifications from an app".into());
        }
        let centre = UNUserNotificationCenter::currentNotificationCenter();
        self.ready.get_or_init(|| {
            let delegate = Delegate::new(Ears { heard: self.heard.clone(), shown: self.shown.clone() });
            centre.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
            // It's only held weakly there, and is wanted for as long as LeafDesk runs.
            std::mem::forget(delegate);
            // Those from an earlier run can't be answered.
            centre.removeAllDeliveredNotifications();
            centre.requestAuthorizationWithOptions_completionHandler(UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound, &RcBlock::new(|_: Bool, _: *mut NSError| {}));
        });
        Ok(centre)
    }

    pub async fn show(&self, notice: Notice) -> Result<(), String> {
        let centre = self.centre()?;
        let content = UNMutableNotificationContent::new();
        let title = if notice.title.is_empty() { &notice.app } else { &notice.title };
        content.setTitle(&NSString::from_str(title));
        if !notice.title.is_empty() {
            content.setSubtitle(&NSString::from_str(&notice.app));
        }
        content.setBody(&NSString::from_str(&notice.body));
        content.setSound(Some(&UNNotificationSound::defaultSound()));
        if let Some(picture) = notice.picture.as_deref().and_then(attachment) {
            content.setAttachments(&NSArray::from_retained_slice(&[picture]));
        }
        if notice.reply.is_some() || !notice.actions.is_empty() {
            content.setCategoryIdentifier(&NSString::from_str(&self.buttons(&centre, &notice)));
        }
        let name = tag(&notice.key);
        lock(&self.shown).insert(name.clone(), notice.key);
        // With the same name, it takes the other's place.
        let request = UNNotificationRequest::requestWithIdentifier_content_trigger(&NSString::from_str(&name), &content, None);
        centre.addNotificationRequest_withCompletionHandler(&request, None);
        Ok(())
    }

    /// The name of a set with these buttons.
    fn buttons(&self, centre: &UNUserNotificationCenter, notice: &Notice) -> String {
        let name = tag(&format!("{:?} {:?}", notice.reply, notice.actions));
        let mut sets = lock(&self.sets);
        if !sets.contains_key(&name) {
            sets.insert(name.clone(), (notice.reply.clone(), notice.actions.clone()));
            let all: Vec<_> = sets.iter().map(|(name, (reply, actions))| category(name, reply.as_deref(), actions)).collect();
            centre.setNotificationCategories(&NSSet::from_retained_slice(&all));
        }
        name
    }

    pub async fn withdraw(&self, key: &str) {
        let name = tag(key);
        if lock(&self.shown).remove(&name).is_some() {
            if let Ok(centre) = self.centre() {
                centre.removeDeliveredNotificationsWithIdentifiers(&NSArray::from_retained_slice(&[NSString::from_str(&name)]));
            }
        }
    }
}

fn category(name: &str, reply: Option<&str>, actions: &[Action]) -> Retained<UNNotificationCategory> {
    let text = NSString::from_str;
    let none = UNNotificationActionOptions::empty();
    let mut buttons: Vec<Retained<UNNotificationAction>> = Vec::new();
    if let Some(hint) = reply {
        buttons.push(Retained::into_super(UNTextInputNotificationAction::actionWithIdentifier_title_options_textInputButtonTitle_textInputPlaceholder(&text(REPLY), &text("Reply"), none, &text("Send"), &text(hint))));
    }
    buttons.extend(actions.iter().map(|action| UNNotificationAction::actionWithIdentifier_title_options(&text(&name_of(action)), &text(&action.title), none)));
    UNNotificationCategory::categoryWithIdentifier_actions_intentIdentifiers_options(&text(name), &NSArray::from_retained_slice(&buttons), &NSArray::new(), UNNotificationCategoryOptions::empty())
}

/// macOS moves the file away, so it's given a copy.
fn attachment(picture: &Path) -> Option<Retained<UNNotificationAttachment>> {
    let copy = picture.with_file_name(format!("shown-{}", picture.file_name()?.to_str()?));
    fs::copy(picture, &copy).ok()?;
    let url = NSURL::fileURLWithPath(&NSString::from_str(copy.to_str()?));
    // SAFETY: there are no options to get wrong.
    unsafe { UNNotificationAttachment::attachmentWithIdentifier_URL_options_error(&NSString::from_str("picture"), &url, None) }.ok()
}
