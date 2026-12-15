//! Track-shaped rows for files that are not in the collection.

use std::path::Path;

use es_tags::ArtistSeparator;
use serde_json::{json, Value};

use crate::{Error, Result};

/// The editable fields the file has a value for, under the names track rows use.
fn metadata_of(info: &es_tags::Info, separator: ArtistSeparator) -> Vec<(&'static str, Value)> {
    let edit = crate::import::edit_from_tags(info, separator);
    let texts = [
        ("title", edit.title),
        ("artist", edit.artist),
        ("album", edit.album),
        ("genre", edit.genre),
        ("label", edit.label),
        ("remixer", edit.remixer),
        ("originalArtist", edit.original_artist),
        ("composer", edit.composer),
        ("comment", edit.comment),
    ];
    let numbers = [("year", edit.year), ("trackNo", edit.track_no)];
    texts
        .into_iter()
        .filter_map(|(key, text)| Some((key, json!(text?))))
        .chain(numbers.into_iter().filter_map(|(key, number)| Some((key, json!(number?)))))
        .collect()
}

pub fn file_metadata(path: &Path, separator: ArtistSeparator) -> Result<Value> {
    let info = es_tags::read(path).map_err(|error| Error::Other(error.to_string()))?;
    Ok(metadata_of(&info, separator).into_iter().map(|(key, value)| (key.to_owned(), value)).collect())
}

/// A row for one file: its own tags when they read, and its name when they don't.
#[must_use]
pub fn file_row(path: &Path, separator: ArtistSeparator) -> Value {
    let stem = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let mut suffix = path.extension().map(|e| e.to_string_lossy().to_uppercase()).unwrap_or_default();
    if suffix == "AIF" {
        suffix = "AIFF".into();
    }
    let is_file = path.is_file();
    let size = if is_file { path.metadata().map_or(0, |m| m.len()) } else { 0 };
    let mut row = json!({
        "title": stem, "artist": "", "album": "", "genre": "", "label": "", "remixer": "", "originalArtist": "",
        "composer": "", "key": "", "bpm": 0, "duration": 0, "rating": 0, "color": 0, "comment": "", "year": 0,
        "dateAdded": "", "dateCreated": "", "playCount": 0, "bitrate": 0, "sampleRate": 0, "bitDepth": 0,
        "fileType": suffix, "storedType": null, "path": path.to_string_lossy().replace('\\', "/"),
        "missing": !is_file, "streaming": false, "fileSize": size, "hasArtwork": false, "trackNo": 0,
        "analysed": false, "myTags": [], "cueStars": 0, "cueCount": 0, "phrase": false, "collected": false,
    });
    let Ok(info) = es_tags::read(path) else { return row };
    let set = |row: &mut Value, key: &str, value: Value| row[key] = value;
    for (key, value) in metadata_of(&info, separator) {
        set(&mut row, key, value);
    }
    set(&mut row, "key", json!(info.key));
    set(&mut row, "bpm", if info.bpm == 0.0 { json!(0) } else { json!(info.bpm) });
    set(&mut row, "duration", json!(info.length));
    set(&mut row, "bitrate", json!(info.bitrate));
    set(&mut row, "sampleRate", json!(info.sample_rate));
    set(&mut row, "bitDepth", json!(info.bit_depth));
    row
}

/// Rows for up to 80 files.
#[must_use]
pub fn file_rows(paths: &[String], separator: ArtistSeparator) -> Vec<Value> {
    paths.iter().take(80).map(|p| file_row(Path::new(p), separator)).collect()
}
