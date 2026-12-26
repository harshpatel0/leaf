//! Makes a PDF of a page of HTML: for a note, the same page the phone prints (src/root/widgets/notes/noteHtml.ts). Android prints with
//! Chromium, so a Chromium browser prints it here too, out of sight, and the two come out the same. Windows comes with Edge.

use std::{
    env, fs,
    path::{Path, PathBuf},
    process::Stdio,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use tokio::{process::Command, time::timeout};
use url::Url;

/// A browser that has never been started with this profile takes a few seconds.
const PRINTING: Duration = Duration::from_secs(60);

type Outcome<T> = Result<T, String>;

/// A folder that's gone again afterwards, whatever happens: your note is in it.
struct Passing(PathBuf);

impl Passing {
    fn new(cache: &Path) -> Outcome<Self> {
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();
        let folder = cache.join(format!("print-{now}"));
        fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
        Ok(Self(folder))
    }
}

impl Drop for Passing {
    fn drop(&mut self) {
        // Windows may keep the browser's files a moment longer than the browser.
        for _ in 0..10 {
            if fs::remove_dir_all(&self.0).is_ok() || !self.0.exists() {
                return;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    }
}

pub async fn print(browser: &Path, cache: &Path, page: &str) -> Outcome<Vec<u8>> {
    let folder = Passing::new(cache)?;
    let (from, to) = (folder.0.join("note.html"), folder.0.join("note.pdf"));
    fs::write(&from, page).map_err(|e| e.to_string())?;
    let address = Url::from_file_path(&from).map_err(|()| "The note couldn’t be opened")?;
    let mut start = Command::new(browser);
    start
        .args(["--headless", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-sync", "--no-pdf-header-footer"])
        // Its own profile, or it would hand this to the browser you have open.
        .arg(format!("--user-data-dir={}", folder.0.join("profile").display()))
        .arg(format!("--print-to-pdf={}", to.display()))
        .arg(address.as_str())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    // No black window.
    #[cfg(windows)]
    start.creation_flags(0x0800_0000);
    let done = timeout(PRINTING, start.status()).await;
    let made = fs::read(&to).unwrap_or_default();
    match done {
        Ok(Ok(_)) if made.starts_with(b"%PDF") => Ok(made),
        Ok(Err(e)) => Err(e.to_string()),
        Err(_) => Err("The browser that makes it took too long".into()),
        _ => Err("The browser that makes it couldn’t".into()),
    }
}

/// A Chromium browser that's installed.
pub fn browser() -> Option<PathBuf> {
    candidates().into_iter().find(|path| path.is_file())
}

#[cfg(windows)]
fn candidates() -> Vec<PathBuf> {
    let places: Vec<PathBuf> = ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"].iter().filter_map(env::var_os).map(PathBuf::from).collect();
    [r"Microsoft\Edge\Application\msedge.exe", r"Google\Chrome\Application\chrome.exe", r"BraveSoftware\Brave-Browser\Application\brave.exe", r"Chromium\Application\chrome.exe"]
        .iter()
        .flat_map(|program| places.iter().map(move |place| place.join(program)))
        .collect()
}

#[cfg(target_os = "macos")]
fn candidates() -> Vec<PathBuf> {
    let places = [Some(PathBuf::from("/Applications")), env::var_os("HOME").map(|home| PathBuf::from(home).join("Applications"))];
    ["Google Chrome", "Microsoft Edge", "Chromium", "Brave Browser"]
        .iter()
        .flat_map(|name| places.iter().flatten().map(move |place| place.join(format!("{name}.app/Contents/MacOS/{name}"))))
        .collect()
}

#[cfg(not(any(windows, target_os = "macos")))]
fn candidates() -> Vec<PathBuf> {
    let places: Vec<PathBuf> = env::split_paths(&env::var_os("PATH").unwrap_or_default()).collect();
    ["google-chrome-stable", "google-chrome", "microsoft-edge-stable", "microsoft-edge", "chromium", "chromium-browser", "brave-browser"]
        .iter()
        .flat_map(|name| places.iter().map(move |place| place.join(name)))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// With `LEAFDESK_BROWSER` set to one: prints a page (`LEAFDESK_PAGE`, or a small one) and leaves it at `LEAFDESK_PDF`.
    #[tokio::test]
    async fn prints() {
        let Some(browser) = env::var_os("LEAFDESK_BROWSER") else { return };
        let cache = env::temp_dir().join("leafdesk-print-test");
        let page = env::var("LEAFDESK_PAGE").ok().and_then(|path| fs::read_to_string(path).ok()).unwrap_or_else(|| "<p>Hello</p>".into());
        let made = print(Path::new(&browser), &cache, &page).await.expect("a PDF");
        assert!(made.starts_with(b"%PDF"));
        assert_eq!(fs::read_dir(&cache).expect("the folder").count(), 0, "nothing's left behind");
        if let Ok(to) = env::var("LEAFDESK_PDF") {
            fs::write(to, made).expect("saved");
        }
    }
}
