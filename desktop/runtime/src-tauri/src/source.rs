//! What you pointed it at, when it's on this computer: one XML file, a zip, or the folder a zip would be made from. It's only
//! read here; what a pack may be is checked by Leaf's own packFormat.ts. The names a pack takes are Leaf's (CardPacksModule.kt).

use std::{
    collections::BTreeMap,
    fs,
    io::Read as _,
    path::Path,
    time::SystemTime,
};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::Serialize;

const FILES: usize = 200;
const BYTES: u64 = 10 * 1024 * 1024;
const TOO_BIG: &str = "It’s too big for a card pack.";

#[derive(Debug, Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Source {
    Xml {
        text: String,
    },
    Pack {
        names: Vec<String>,
        /// What the text ones say.
        files: BTreeMap<String, String>,
        /// The pictures, in base64.
        pictures: BTreeMap<String, String>,
    },
}

#[derive(Default)]
struct Pack {
    names: Vec<String>,
    files: BTreeMap<String, String>,
    pictures: BTreeMap<String, String>,
    bytes: u64,
}

impl Pack {
    fn add(&mut self, name: String, from: impl std::io::Read) -> Result<(), String> {
        if !plain(&name) {
            return Err(format!("It has a file with a name Leaf doesn’t take: {}", name.chars().take(80).collect::<String>()));
        }
        if self.names.len() >= FILES {
            return Err("It has too many files.".into());
        }
        let mut data = Vec::new();
        // One more than there's room for, to know it didn't fit.
        from.take(BYTES - self.bytes + 1).read_to_end(&mut data).map_err(|_| "It couldn’t be read.")?;
        self.bytes += data.len() as u64;
        if self.bytes > BYTES {
            return Err(TOO_BIG.into());
        }
        let ends = |kinds: &[&str]| name.rsplit_once('.').is_some_and(|(_, end)| kinds.iter().any(|kind| end.eq_ignore_ascii_case(kind)));
        if ends(&["xml", "json", "js", "md", "txt"]) {
            self.files.insert(name.clone(), String::from_utf8_lossy(&data).into_owned());
        } else if ends(&["png", "jpg", "jpeg", "webp", "gif"]) {
            self.pictures.insert(name.clone(), STANDARD.encode(&data));
        }
        self.names.push(name);
        Ok(())
    }

    fn done(self) -> Source {
        Source::Pack { names: self.names, files: self.files, pictures: self.pictures }
    }
}

/// Letters, digits, `-`, `_` and `.`, and nothing that starts with a dot: so nothing can climb out.
fn plain(name: &str) -> bool {
    name.split('/').all(|part| !part.is_empty() && !part.starts_with('.') && part.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c)))
}

/// What zips and editors leave about.
fn left_over(name: &str) -> bool {
    name.starts_with('.') || name.ends_with('~') || name == "__MACOSX" || name == "Thumbs.db"
}

/// A folder's files, by the names a zip of it would have. Links aren't followed.
fn walk(folder: &Path, under: &str, found: &mut Vec<(String, std::path::PathBuf)>) -> Result<(), String> {
    for entry in fs::read_dir(folder).map_err(|_| "The folder couldn’t be opened.")?.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let Ok(kind) = entry.file_type() else { continue };
        if left_over(&name) {
            continue;
        }
        if kind.is_dir() && under.matches('/').count() < 4 {
            walk(&entry.path(), &format!("{under}{name}/"), found)?;
        } else if kind.is_file() {
            found.push((format!("{under}{name}"), entry.path()));
        }
        if found.len() > FILES {
            return Err("It has too many files.".into());
        }
    }
    Ok(())
}

pub fn read(path: &Path) -> Result<Source, String> {
    let missing = |_| "It isn’t there.".to_string();
    let meta = fs::metadata(path).map_err(missing)?;
    if meta.is_dir() {
        let mut found = Vec::new();
        walk(path, "", &mut found)?;
        found.sort();
        let mut pack = Pack::default();
        for (name, file) in found {
            pack.add(name, fs::File::open(file).map_err(missing)?)?;
        }
        return Ok(pack.done());
    }
    if meta.len() > BYTES {
        return Err(TOO_BIG.into());
    }
    let data = fs::read(path).map_err(missing)?;
    // Every zip starts "PK", whatever it's called.
    if !data.starts_with(b"PK") {
        return Ok(Source::Xml { text: String::from_utf8_lossy(&data).into_owned() });
    }
    let broken = |_| "That zip couldn’t be read.".to_string();
    let mut zip = zip::ZipArchive::new(std::io::Cursor::new(data)).map_err(broken)?;
    let mut pack = Pack::default();
    for i in 0..zip.len() {
        let entry = zip.by_index(i).map_err(broken)?;
        let name = entry.name().map_err(broken)?.into_owned();
        // What macOS adds to a zip.
        if entry.is_dir() || name.starts_with("__MACOSX/") || name.rsplit('/').next() == Some(".DS_Store") {
            continue;
        }
        pack.add(name, entry)?;
    }
    Ok(pack.done())
}

/// What changes when it's saved: how long each file is, and when it was written. None: it isn't there just now.
pub fn signature(path: &Path) -> Option<Vec<(String, u64, SystemTime)>> {
    let of = |name: String, file: &Path| fs::metadata(file).ok().and_then(|meta| Some((name, meta.len(), meta.modified().ok()?)));
    if !path.is_dir() {
        return of(String::new(), path).map(|one| vec![one]);
    }
    let mut found = Vec::new();
    // Too many files is for `read` to say.
    let _ = walk(path, "", &mut found);
    let mut all: Vec<_> = found.into_iter().filter_map(|(name, file)| of(name, &file)).collect();
    all.sort();
    Some(all)
}

#[cfg(test)]
mod tests {
    use std::io::Write as _;

    use super::*;

    fn scratch(name: &str) -> std::path::PathBuf {
        let at = std::env::temp_dir().join(format!("leaf-runtime-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&at);
        fs::create_dir_all(&at).unwrap();
        at
    }

    fn names(source: Source) -> Vec<String> {
        match source {
            Source::Pack { names, .. } => names,
            Source::Xml { .. } => vec![],
        }
    }

    fn zipped(at: &Path, files: &[(&str, &str)]) -> std::path::PathBuf {
        let to = at.join("a.zip");
        let mut zip = zip::ZipWriter::new(fs::File::create(&to).unwrap());
        for (name, text) in files {
            zip.start_file(*name, zip::write::SimpleFileOptions::default()).unwrap();
            zip.write_all(text.as_bytes()).unwrap();
        }
        zip.finish().unwrap();
        to
    }

    #[test]
    fn a_folder_is_read_as_its_zip_would_be() {
        let at = scratch("folder");
        fs::create_dir(at.join("parcels")).unwrap();
        for (name, text) in [("cards.xml", "<cards/>"), ("parcels/assistant.xml", "<a/>"), ("a.png", "x"), (".hidden", "x"), ("cards.xml~", "x")] {
            fs::write(at.join(name), text).unwrap();
        }
        assert_eq!(names(read(&at).unwrap()), ["a.png", "cards.xml", "parcels/assistant.xml"]);
        assert_eq!(signature(&at).unwrap().len(), 3);
        fs::remove_dir_all(at).unwrap();
    }

    #[test]
    fn a_zip_is_known_by_how_it_starts_and_cant_climb_out() {
        let at = scratch("zip");
        assert_eq!(names(read(&zipped(&at, &[("cards.xml", "<cards/>"), ("__MACOSX/x", "")])).unwrap()), ["cards.xml"]);
        assert!(read(&zipped(&at, &[("../out.xml", "x")])).unwrap_err().starts_with("It has a file with a name"));
        fs::write(at.join("one.cardpack"), "<card/>").unwrap();
        assert!(matches!(read(&at.join("one.cardpack")).unwrap(), Source::Xml { text } if text == "<card/>"));
        fs::remove_dir_all(at).unwrap();
    }
}
