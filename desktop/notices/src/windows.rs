//! Toasts. What's pressed is only heard while LeafDesk runs, so any from an earlier run go when the first new one comes.

use std::{
    collections::HashMap,
    sync::{Mutex, MutexGuard, Once},
};

use windows::{
    core::{h, Interface, HSTRING},
    Data::Xml::Dom::XmlDocument,
    Foundation::{IPropertyValue, TypedEventHandler},
    UI::Notifications::{ToastActivatedEventArgs, ToastNotification, ToastNotificationManager},
};

use crate::{pressed, tag, toast, App, Listener, Notice, OPEN, REPLY};

pub struct Notices {
    id: HSTRING,
    heard: Listener,
    cleared: Once,
    /// Kept, or Windows forgets who to tell.
    shown: Mutex<HashMap<String, ToastNotification>>,
}

impl Notices {
    pub fn new(app: App, heard: Listener) -> Self {
        Self { id: app.id.into(), heard, cleared: Once::new(), shown: Mutex::default() }
    }

    fn shown(&self) -> MutexGuard<'_, HashMap<String, ToastNotification>> {
        self.shown.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub async fn show(&self, notice: Notice) -> Result<(), String> {
        self.try_show(notice).map_err(|e| e.message())
    }

    fn try_show(&self, notice: Notice) -> windows::core::Result<()> {
        self.cleared.call_once(|| {
            let _ = ToastNotificationManager::History().and_then(|all| all.ClearWithId(&self.id));
        });
        let document = XmlDocument::new()?;
        document.LoadXml(&toast::xml(&notice).into())?;
        let toast = ToastNotification::CreateToastNotification(&document)?;
        toast.SetTag(&tag(&notice.key).into())?;
        toast.SetGroup(h!("phone"))?;
        let (heard, key) = (self.heard.clone(), notice.key.clone());
        toast.Activated(&TypedEventHandler::new(move |_, said: windows::core::Ref<windows::core::IInspectable>| {
            let said: ToastActivatedEventArgs = said.ok()?.cast()?;
            let name = said.Arguments()?.to_string();
            let typed = || said.UserInput()?.Lookup(h!("reply"))?.cast::<IPropertyValue>()?.GetString();
            let text = if name == REPLY { typed().ok().map(|text| text.to_string()) } else { None };
            if let Some(what) = pressed(if name.is_empty() { OPEN } else { &name }, text) {
                heard(&key, what);
            }
            Ok(())
        }))?;
        ToastNotificationManager::CreateToastNotifierWithId(&self.id)?.Show(&toast)?;
        self.shown().insert(notice.key, toast);
        Ok(())
    }

    pub async fn withdraw(&self, key: &str) {
        if self.shown().remove(key).is_some() {
            let _ = ToastNotificationManager::History().and_then(|all| all.RemoveGroupedTagWithId(&tag(key).into(), h!("phone"), &self.id));
        }
    }
}
