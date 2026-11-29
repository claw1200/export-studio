//! Reading the installed rekordbox library for the scoring examples: a playlist's tracks, their
//! analysis files and grids. Opens a snapshot, so nothing is changed.

#![allow(dead_code)]

use std::path::{Path, PathBuf};

use es_analyse::Beat;
use rb_anlz::decode::{self, Tags};
use rb_library::{Library, PlaylistKind, Track};

pub struct Snapshot {
    pub lib: Library,
    pub share: Share,
}

/// Where the library keeps analysis files; apart from the database so threads can share it.
pub struct Share(PathBuf);

impl Snapshot {
    pub fn open() -> Result<Self, Box<dyn std::error::Error>> {
        let path = Library::installed_path().ok_or("no installed rekordbox library")?;
        let lib = Library::open_snapshot(&path)?;
        Ok(Self { lib, share: Share(path.with_file_name("share")) })
    }

    /// The tracks in the app's cue palette, as it last saved its settings.
    pub fn cue_palette(&self) -> Result<Vec<Track>, Box<dyn std::error::Error>> {
        let path = app_settings().ok_or("can't tell where the app keeps its settings")?;
        let settings: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&path)?)?;
        let palette = settings["cuePalette"].as_str().ok_or("the app's settings have no cue palette")?;
        let ids: Vec<String> = serde_json::from_str(palette)?;
        Ok(self.lib.tracks(Some(&ids))?)
    }

    /// The tracks of the one playlist called `name`.
    pub fn playlist_tracks(&self, name: &str) -> Result<Vec<Track>, Box<dyn std::error::Error>> {
        let playlists: Vec<_> = self
            .lib
            .playlists()?
            .into_iter()
            .filter(|node| node.kind != PlaylistKind::Folder && node.name.trim().eq_ignore_ascii_case(name))
            .collect();
        let [playlist] = playlists.as_slice() else {
            return Err(format!("expected one playlist called \"{name}\", found {}", playlists.len()).into());
        };
        let ids = self.lib.playlist_track_ids(&playlist.id)?;
        Ok(self.lib.tracks(Some(&ids))?)
    }
}

impl Share {
    /// The track's analysis file with this suffix: "DAT", "EXT" or "2EX".
    pub fn analysis(&self, track: &Track, suffix: &str) -> Option<Tags> {
        let relative = track.analysis_path.as_deref()?;
        Tags::read(&rb_anlz::file(&self.0, relative, suffix)?).ok()
    }

    pub fn grid(&self, track: &Track) -> Option<Vec<Beat>> {
        let grid = decode::beatgrid(&self.analysis(track, "DAT")?)?;
        let beats = grid
            .times
            .iter()
            .zip(&grid.beats)
            .zip(&grid.bpms)
            .map(|((&time_ms, &number), &bpm)| Beat {
                number: u8::try_from(number).unwrap_or(0),
                tempo_x100: (bpm * 100.0).round() as u16,
                time_ms,
            })
            .collect();
        Some(beats)
    }
}

fn app_settings() -> Option<PathBuf> {
    const APP: &str = "Export Studio";
    #[cfg(target_os = "macos")]
    let base = std::env::var_os("HOME").map(|home| PathBuf::from(home).join("Library").join("Application Support"));
    #[cfg(windows)]
    let base = std::env::var_os("APPDATA").map(PathBuf::from);
    #[cfg(not(any(target_os = "macos", windows)))]
    let base = std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".config"));
    base.map(|base| base.join(APP).join("settings.json"))
}

pub fn title(track: &Track) -> String {
    format!("{} - {}", track.artist, track.title)
}

pub fn audio(track: &Track) -> &Path {
    Path::new(&track.folder_path)
}

/// Which of `folds` the track falls in, fixed by its id so adding tracks leaves the others put.
pub fn fold_of(id: &str, folds: u64) -> u64 {
    let fnv =
        id.bytes().fold(0xcbf2_9ce4_8422_2325u64, |hash, byte| (hash ^ u64::from(byte)).wrapping_mul(0x100_0000_01b3));
    fnv % folds
}
