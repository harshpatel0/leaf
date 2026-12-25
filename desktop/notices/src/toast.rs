//! What a Windows toast is made of: https://learn.microsoft.com/windows/apps/design/shell/tiles-and-notifications/adaptive-interactive-toasts

use std::{fmt::Write, path::Path};

use crate::{name_of, Notice, OPEN, REPLY};

/// For between tags and inside quotes. XML has no way to write most control characters, so those go.
fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for letter in text.chars() {
        match letter {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            '\n' | '\t' => out.push(letter),
            c if c.is_control() || matches!(c, '\u{FFFE}' | '\u{FFFF}') => {}
            c => out.push(c),
        }
    }
    out
}

fn address(path: &Path) -> String {
    format!("file:///{}", path.to_string_lossy().replace('\\', "/").replace('%', "%25").replace('#', "%23"))
}

pub fn xml(notice: &Notice) -> String {
    let mut out = format!(r#"<toast launch="{OPEN}"><visual><binding template="ToastGeneric">"#);
    let title = if notice.title.is_empty() { &notice.app } else { &notice.title };
    let _ = write!(out, "<text>{}</text><text>{}</text>", escape(title), escape(&notice.body));
    if !notice.title.is_empty() {
        let _ = write!(out, r#"<text placement="attribution">{}</text>"#, escape(&notice.app));
    }
    if let Some(picture) = &notice.picture {
        let crop = if notice.person { r#" hint-crop="circle""# } else { "" };
        let _ = write!(out, r#"<image placement="appLogoOverride"{crop} src="{}"/>"#, escape(&address(picture)));
    }
    out.push_str("</binding></visual><actions>");
    if let Some(hint) = &notice.reply {
        let _ = write!(out, r#"<input id="{REPLY}" type="text" placeHolderContent="{}"/><action content="Send" arguments="{REPLY}" hint-inputId="{REPLY}"/>"#, escape(hint));
    }
    for action in &notice.actions {
        let _ = write!(out, r#"<action content="{}" arguments="{}"/>"#, escape(&action.title), name_of(action));
    }
    out.push_str("</actions></toast>");
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Action;

    #[test]
    fn a_chat_has_a_face_a_reply_box_and_buttons() {
        let notice = Notice {
            key: "k".into(),
            app: "Messages".into(),
            title: "Mia & Noah".into(),
            body: "\"Rotto?\" <b>\u{7}".into(),
            picture: Some(r"C:\Users\A B\mia#1.png".into()),
            person: true,
            reply: Some("Reply to Mia".into()),
            actions: vec![Action { index: 2, title: "Mark as read".into() }],
        };
        let is = xml(&notice);
        assert!(is.contains("<text>Mia &amp; Noah</text><text>&quot;Rotto?&quot; &lt;b&gt;</text>"), "{is}");
        assert!(is.contains(r#"hint-crop="circle" src="file:///C:/Users/A B/mia%231.png""#), "{is}");
        assert!(is.contains(r#"<action content="Send" arguments="reply" hint-inputId="reply"/><action content="Mark as read" arguments="action:2"/>"#), "{is}");
        let plain = xml(&Notice { reply: None, actions: vec![], picture: None, title: String::new(), ..notice });
        assert!(!plain.contains("<input") && !plain.contains("<image") && !plain.contains("attribution"), "{plain}");
    }
}
