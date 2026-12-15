//! Typed read operations exposed by the application layer.
//!
//! The N-API adapter serializes these results for the existing Electron contract. Rust callers
//! work with domain and read-model types rather than JSON text.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{SystemTime, UNIX_EPOCH};

use es_backup::Backups;
use rb_library::{Guard, Library as Database, TrackEdit, Tx};
use serde::Serialize;
use serde_json::{json, Value};

use crate::Result;

/// One selected library and its current read snapshot.
pub struct LibrarySession {
    database: Database,
    live: Option<Database>,
    source: PathBuf,
    writable: bool,
    backed_up: bool,
    guard: Guard,
    snapshot_refresh_pending: bool,
}

pub struct LibraryService {
    session: Option<LibrarySession>,
    backups: Arc<Backups>,
    /// Held while a backup is made or restored, so only one runs at a time. Backup jobs hold it
    /// without the service, so reads carry on; anything that also needs the service takes the
    /// service first, then this.
    backup_gate: Arc<Mutex<()>>,
}

/// A backup to make without holding the library service, so the library stays readable while
/// the archive is written.
pub struct BackupJob {
    backups: Arc<Backups>,
    gate: Arc<Mutex<()>>,
    source: PathBuf,
    reason: &'static str,
}

impl BackupJob {
    /// Waits for any backup already running, then makes this one. An automatic backup is
    /// skipped when the one it waited for made it unnecessary.
    pub fn run(self, emit: &impl Fn(ServiceEvent)) -> Result<Option<Value>> {
        let _gate = lock_gate(&self.gate);
        if self.reason == "daily" && !(auto_enabled(&self.backups) && auto_due(&self.backups)) {
            return Ok(None);
        }
        back_up(&self.backups, &self.source, self.reason, emit)
    }
}

fn lock_service(service: &Mutex<LibraryService>) -> Result<MutexGuard<'_, LibraryService>> {
    service.lock().map_err(|_| crate::Error::Other("the library lock was poisoned".into()))
}

struct Unlocked<'a>(&'a Mutex<LibraryService>);

impl crate::convert::ConversionLibrary for Unlocked<'_> {
    fn source_file(&mut self, id: &str) -> Result<PathBuf> {
        crate::convert::source_file(lock_service(self.0)?.open_session()?.database(), id)
    }

    fn record(&mut self, id: &str, encoded: &crate::convert::Encoded, mode: crate::convert::Mode) -> Result<String> {
        let mut service = lock_service(self.0)?;
        let session = service.open_session_mut()?;
        let share = session.database().share_dir();
        session.with_live(|database| crate::convert::record(database, &share, id, encoded, mode))
    }
}

fn lock_gate(gate: &Mutex<()>) -> MutexGuard<'_, ()> {
    gate.lock().unwrap_or_else(PoisonError::into_inner)
}

fn auto_enabled(backups: &Backups) -> bool {
    backups.settings()["auto"].as_bool().unwrap_or(true)
}

fn auto_due(backups: &Backups) -> bool {
    let profile = std::env::var_os("EXPORTSTUDIO_PROFILE_LIBRARY_OPEN").is_some();
    let settings_started = SystemTime::now();
    let settings = backups.settings();
    let interval = settings["interval"].as_i64().unwrap_or(12) as f64 * 3600.0;
    let settings_ms = settings_started.elapsed().map_or(0.0, |duration| duration.as_secs_f64() * 1000.0);
    let lookup_started = SystemTime::now();
    let created = backups.latest_automatic_created();
    let lookup_ms = lookup_started.elapsed().map_or(0.0, |duration| duration.as_secs_f64() * 1000.0);
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0.0, |duration| duration.as_secs_f64());
    let due = match created {
        None => true,
        Some(created) => now - created >= interval,
    };
    if profile {
        eprintln!(
            "[library-profile] backup.auto_due settings_ms={settings_ms:.1} latest_lookup_ms={lookup_ms:.1} interval_hours={:.1} latest_age_hours={:.2} due={due}",
            interval / 3600.0,
            created.map_or(-1.0, |created| (now - created) / 3600.0),
        );
    }
    due
}

fn back_up(backups: &Backups, source: &Path, reason: &str, emit: &impl Fn(ServiceEvent)) -> Result<Option<Value>> {
    let made = backups.create(source, reason, &|progress| emit(ServiceEvent::BackupProgress(progress)));
    emit(ServiceEvent::BackupProgress(json!({ "stage": "done", "reason": reason })));
    let made = made?;
    if made.is_some() {
        emit(ServiceEvent::BackupChanged);
    }
    Ok(made)
}

#[derive(Debug)]
pub enum ServiceEvent {
    BackupProgress(Value),
    BackupChanged,
    LibraryReloaded,
    ConvertProgress { done: usize, total: usize, id: Option<String> },
    UsbImportProgress { done: usize, total: usize, name: String },
    UsbSyncProgress(crate::sync::Progress),
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryInfo {
    pub db_path: String,
    pub snapshot_time: f64,
    pub rekordbox_running: bool,
    pub source_changed: bool,
    pub writable: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackCues {
    pub id: String,
    pub cues: Vec<es_index::detail::Cue>,
}

#[derive(Debug)]
pub struct RemovedTracks {
    pub ids: Vec<String>,
    pub playlists: Vec<es_index::Node>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackUpdateResult {
    pub tracks: Vec<es_index::TrackRow>,
    pub tag_errors: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct TrackFileSync {
    /// Only the tracks whose rows changed.
    pub tracks: Vec<es_index::TrackRow>,
    pub failed: Vec<TrackImportFailure>,
}

#[derive(Debug, Serialize)]
pub struct TrackImportFailure {
    pub path: String,
    pub error: String,
}

#[derive(Debug, Serialize)]
pub struct TrackImportResult {
    pub tracks: Vec<es_index::TrackRow>,
    pub ids: Vec<String>,
    pub skipped: usize,
    pub failed: Vec<TrackImportFailure>,
    pub playlist: Option<Vec<String>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BeatgridResult {
    pub beatgrid: Option<es_index::detail::Grid>,
    pub cues: Vec<es_index::detail::Cue>,
    pub bpm: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct TrackConvertFailure {
    pub id: String,
    pub error: String,
}

#[derive(Debug, Serialize)]
pub struct TrackConvertResult {
    pub tracks: Vec<es_index::TrackRow>,
    pub ids: Vec<String>,
    pub originals: Vec<String>,
    pub failed: Vec<TrackConvertFailure>,
}

#[derive(Debug, Clone)]
pub struct InspectionRequest {
    pub id: String,
    pub cached_size: Option<i64>,
    pub cached_mtime: Option<String>,
    pub has_cache: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackInspection {
    pub id: String,
    pub size: u64,
    pub mtime: Option<String>,
    pub same: bool,
    pub issues: Vec<crate::inspect::Issue>,
    pub audio: Option<crate::inspect::Audio>,
}

fn tag_edit(change: &TrackEdit) -> es_tags::Edit {
    es_tags::Edit {
        title: change.title.clone(),
        artist: change.artist.clone(),
        album: change.album.clone(),
        genre: change.genre.clone(),
        label: change.label.clone(),
        remixer: change.remixer.clone(),
        original_artist: change.original_artist.clone(),
        composer: change.composer.clone(),
        comment: change.comment.clone(),
        year: change.year.map(|year| u32::try_from(year).unwrap_or(0)),
        track_no: change.track_no.map(|number| u32::try_from(number).unwrap_or(0)),
    }
}

/// Only the fields the track has a value for.
fn tags_of(track: &es_index::TrackRow) -> es_tags::Edit {
    let text = |value: &String| (!value.is_empty()).then(|| value.clone());
    let number = |value: i64| u32::try_from(value).ok().filter(|number| *number > 0);
    es_tags::Edit {
        title: text(&track.title),
        artist: text(&track.artist),
        album: text(&track.album),
        genre: text(&track.genre),
        label: text(&track.label),
        remixer: text(&track.remixer),
        original_artist: text(&track.original_artist),
        composer: text(&track.composer),
        comment: text(&track.comment),
        year: number(track.year),
        track_no: number(track.track_no),
    }
}

impl LibraryService {
    #[must_use]
    pub fn new() -> Self {
        let root = std::env::var_os("HOME")
            .or_else(|| std::env::var_os("USERPROFILE"))
            .map_or_else(|| PathBuf::from("."), PathBuf::from)
            .join(".exportstudio")
            .join("backups");
        Self::with_backup_root(root)
    }

    fn with_backup_root(root: PathBuf) -> Self {
        let verify = |path: &Path| {
            rb_library::verify(path)
                .map(|counts| es_backup::Counts { tracks: counts.tracks, playlists: counts.playlists })
                .map_err(|error| es_backup::Error::Message(error.to_string()))
        };
        Self {
            session: None,
            backups: Arc::new(Backups::new(root, verify, rb_library::rekordbox_running)),
            backup_gate: Arc::new(Mutex::new(())),
        }
    }

    pub fn open(&mut self, source: PathBuf, writable: bool, backed_up: bool) -> Result<()> {
        self.session = None;
        self.session = Some(LibrarySession::open(source, writable, backed_up)?);
        Ok(())
    }

    pub fn reload(&mut self) -> Result<()> {
        let (source, writable, backed_up) = self
            .session
            .as_ref()
            .map(|session| {
                (
                    session.source().to_path_buf(),
                    session.is_writable() && !rb_library::rekordbox_running(),
                    session.backed_up(),
                )
            })
            .ok_or_else(|| crate::Error::Other("Library not open".into()))?;
        self.open(source, writable, backed_up)
    }

    pub fn close(&mut self) -> Option<LibrarySession> {
        self.session.take()
    }

    #[must_use]
    pub fn session(&self) -> Option<&LibrarySession> {
        self.session.as_ref()
    }

    pub fn session_mut(&mut self) -> Option<&mut LibrarySession> {
        self.session.as_mut()
    }

    fn open_session(&self) -> Result<&LibrarySession> {
        self.session.as_ref().ok_or_else(|| crate::Error::Other("Library not open".into()))
    }

    fn open_session_mut(&mut self) -> Result<&mut LibrarySession> {
        self.session.as_mut().ok_or_else(|| crate::Error::Other("Library not open".into()))
    }

    fn read_model(&self) -> Result<LibraryRead<'_>> {
        let session = self.session.as_ref().ok_or_else(|| crate::Error::Other("Library not open".into()))?;
        Ok(LibraryRead::new(session.database()))
    }

    pub fn info(&self) -> Result<LibraryInfo> {
        let session = self.session.as_ref().ok_or_else(|| crate::Error::Other("Library not open".into()))?;
        Ok(LibraryInfo {
            db_path: session.source().to_string_lossy().into_owned(),
            snapshot_time: session.snapshot_time(),
            rekordbox_running: rb_library::rekordbox_running(),
            source_changed: session.source_changed(),
            writable: session.is_writable(),
        })
    }

    pub fn tracks(&self) -> Result<Vec<es_index::TrackRow>> {
        self.read_model()?.tracks()
    }

    pub fn tracks_by_id(&self, ids: &[String]) -> Result<Vec<es_index::TrackRow>> {
        self.read_model()?.tracks_by_id(ids)
    }

    pub fn playlists(&self) -> Result<Vec<es_index::Node>> {
        self.read_model()?.playlists()
    }

    pub fn histories(&self) -> Result<Vec<es_index::Node>> {
        self.read_model()?.histories()
    }

    pub fn my_tags(&self) -> Result<Vec<es_index::Node>> {
        self.read_model()?.my_tags()
    }

    pub fn playlist_members(&self) -> Result<Vec<String>> {
        self.read_model()?.playlist_members()
    }

    pub fn playlist_tracks(&self, playlist_id: &str) -> Result<Vec<String>> {
        self.read_model()?.playlist_tracks(playlist_id)
    }

    pub fn history_tracks(&self, history_id: &str) -> Result<Vec<String>> {
        self.read_model()?.history_tracks(history_id)
    }

    pub fn track_detail(&self, id: &str) -> Result<es_index::detail::Detail> {
        self.read_model()?.track_detail(id)
    }

    pub fn cues(&self, id: &str) -> Result<Vec<es_index::detail::Cue>> {
        self.read_model()?.cues(id)
    }

    pub fn beatgrid(&self, id: &str) -> Result<Option<es_index::detail::Grid>> {
        self.read_model()?.beatgrid(id)
    }

    pub fn previews(&self, ids: &[String]) -> Result<Vec<es_index::detail::Preview>> {
        self.read_model()?.previews(ids)
    }

    pub fn resolve_media(&self, kind: &str, id: &str, size: &str) -> Result<Option<PathBuf>> {
        self.read_model()?.resolve_media(kind, id, size)
    }

    pub fn find_missing(&self, ids: &[String], directory: &Path) -> Result<crate::relocate::Found> {
        self.read_model()?.find_missing(ids, directory)
    }

    pub fn playlist_selection(&self) -> Result<(Vec<String>, u64)> {
        let database = self.session.as_ref().ok_or_else(|| crate::Error::Other("Library not open".into()))?.database();
        let ids = database.playlists()?.into_iter().map(|playlist| playlist.id).collect();
        Ok((ids, u64::try_from(database.db_id()?).unwrap_or(0)))
    }

    pub fn inspect_tracks(&self, requests: &[InspectionRequest]) -> Result<Vec<TrackInspection>> {
        let database = self.session.as_ref().ok_or_else(|| crate::Error::Other("Library not open".into()))?.database();
        let mut inspected = Vec::new();
        for request in requests.iter().take(80) {
            let files = database
                .track_files(&request.id)?
                .ok_or_else(|| crate::Error::Other(format!("Unknown track {}", request.id)))?;
            if !crate::relocate::is_local(&files.folder_path) {
                inspected.push(TrackInspection {
                    id: request.id.clone(),
                    size: 0,
                    mtime: None,
                    same: false,
                    issues: Vec::new(),
                    audio: None,
                });
                continue;
            }
            let path = Path::new(&files.folder_path);
            if request.has_cache {
                if let Some((size, mtime)) =
                    crate::inspect::same_fingerprint(path, request.cached_size, request.cached_mtime.as_deref())
                {
                    inspected.push(TrackInspection {
                        id: request.id.clone(),
                        size,
                        mtime,
                        same: true,
                        issues: Vec::new(),
                        audio: None,
                    });
                    continue;
                }
            }
            let inspection = crate::inspect::inspect_file(path);
            inspected.push(TrackInspection {
                id: request.id.clone(),
                size: inspection.size,
                mtime: inspection.mtime,
                same: false,
                issues: inspection.issues,
                audio: inspection.audio,
            });
        }
        Ok(inspected)
    }

    fn edit<T>(&mut self, change: impl FnOnce(&mut Tx<'_>) -> rb_library::Result<T>) -> Result<T> {
        let session = self.session.as_mut().ok_or_else(|| crate::Error::Other("Library not open".into()))?;
        session.with_live(|database| Ok(database.write(change)?))
    }

    pub fn playlist_add(&mut self, id: &str, track_ids: &[String]) -> Result<Vec<String>> {
        self.edit(|tx| tx.add_to_playlist(id, track_ids))?;
        self.playlist_tracks(id)
    }

    pub fn playlist_remove(&mut self, id: &str, track_ids: &[String]) -> Result<Vec<String>> {
        self.edit(|tx| tx.remove_from_playlist(id, track_ids))?;
        self.playlist_tracks(id)
    }

    pub fn playlist_move(&mut self, id: &str, track_ids: &[String], index: usize) -> Result<Vec<String>> {
        self.edit(|tx| tx.move_in_playlist(id, track_ids, index))?;
        self.playlist_tracks(id)
    }

    pub fn playlist_tree_move(&mut self, id: &str, parent: &str, index: usize) -> Result<Vec<es_index::Node>> {
        self.edit(|tx| tx.move_playlist(id, parent, index))?;
        self.playlists()
    }

    pub fn playlist_create(
        &mut self,
        name: &str,
        parent: Option<&str>,
        folder: bool,
        track_ids: &[String],
    ) -> Result<(String, Vec<es_index::Node>)> {
        let fallback = if folder { "New folder" } else { "New playlist" };
        let name = if name.trim().is_empty() { fallback } else { name.trim() };
        let parent = parent.filter(|parent| *parent != "root");
        let id = self.edit(|tx| tx.create_playlist(name, parent, folder, track_ids))?;
        Ok((id, self.playlists()?))
    }

    pub fn playlist_rename(&mut self, id: &str, name: &str) -> Result<Vec<es_index::Node>> {
        let name = name.trim();
        if name.is_empty() {
            return Err(crate::Error::Other("A playlist needs a name".into()));
        }
        self.edit(|tx| tx.rename_playlist(id, name))?;
        self.playlists()
    }

    pub fn playlist_delete(&mut self, id: &str) -> Result<Vec<es_index::Node>> {
        self.edit(|tx| tx.delete_playlist(id))?;
        self.playlists()
    }

    pub fn tag_add(&mut self, tag_id: &str, track_ids: &[String]) -> Result<Vec<es_index::TrackRow>> {
        self.edit(|tx| tx.add_tag(tag_id, track_ids))?;
        self.tracks_by_id(track_ids)
    }

    pub fn tag_remove(&mut self, tag_id: &str, track_ids: &[String]) -> Result<Vec<es_index::TrackRow>> {
        self.edit(|tx| tx.remove_tag(tag_id, track_ids))?;
        self.tracks_by_id(track_ids)
    }

    pub fn cue_set_hot(
        &mut self,
        id: &str,
        kind: i64,
        ms: i64,
        end_ms: Option<i64>,
    ) -> Result<Vec<es_index::detail::Cue>> {
        self.edit(|tx| tx.set_hot_cue(id, kind, ms, end_ms))?;
        self.cues(id)
    }

    pub fn cue_add_memory(&mut self, id: &str, ms: i64, end_ms: Option<i64>) -> Result<Vec<es_index::detail::Cue>> {
        self.edit(|tx| tx.add_memory_cue(id, ms, end_ms))?;
        self.cues(id)
    }

    /// Replace every one of the track's memory cues, or hot cues with `hot`, with automatic `cues`.
    pub fn cue_place_auto(
        &mut self,
        id: &str,
        hot: bool,
        cues: &[rb_library::AutoCue],
    ) -> Result<Vec<es_index::detail::Cue>> {
        let sort = if hot { rb_library::CueSort::Hot } else { rb_library::CueSort::Memory };
        self.edit(|tx| {
            tx.clear_cues(id, sort)?;
            tx.replace_auto_cues(id, hot, cues)
        })?;
        self.cues(id)
    }

    pub fn cue_clear(&mut self, ids: &[String], sorts: &[rb_library::CueSort]) -> Result<Vec<TrackCues>> {
        self.edit(|tx| {
            for id in ids {
                for &sort in sorts {
                    tx.clear_cues(id, sort)?;
                }
            }
            Ok(())
        })?;
        self.track_cues(ids)
    }

    pub fn track_cues(&self, ids: &[String]) -> Result<Vec<TrackCues>> {
        ids.iter().map(|id| Ok(TrackCues { id: id.clone(), cues: self.cues(id)? })).collect()
    }

    pub fn cue_delete(&mut self, id: &str, cue_id: &str) -> Result<Vec<es_index::detail::Cue>> {
        self.edit(|tx| tx.delete_cue(id, cue_id))?;
        self.cues(id)
    }

    pub fn cue_set_color(&mut self, id: &str, cue_id: &str, color: Option<i64>) -> Result<Vec<es_index::detail::Cue>> {
        self.edit(|tx| tx.set_cue_color(id, cue_id, color))?;
        self.cues(id)
    }

    pub fn remove_tracks(&mut self, ids: &[String]) -> Result<RemovedTracks> {
        let removed = self.edit(|tx| tx.remove_tracks(ids))?;
        let share =
            self.session.as_ref().ok_or_else(|| crate::Error::Other("Library not open".into()))?.database().share_dir();
        for item in &removed {
            if let Some(path) = &item.analysis_path {
                if let Err(error) = rb_anlz::discard(&rb_anlz::files(&share, path)) {
                    eprintln!("[es-engine] could not delete analysis files for {}: {error}", item.id);
                }
            }
        }
        let mut ids: Vec<String> = removed.into_iter().map(|item| item.id).collect();
        ids.sort_unstable();
        Ok(RemovedTracks { ids, playlists: self.playlists()? })
    }

    pub fn track_update(&mut self, ids: &[String], change: &TrackEdit, write_tags: bool) -> Result<TrackUpdateResult> {
        let mut unique = ids.to_vec();
        unique.dedup();
        if change != &TrackEdit::default() && !unique.is_empty() {
            self.edit(|tx| tx.update_tracks(&unique, change))?;
        }

        let mut tag_errors = Vec::new();
        if write_tags {
            let rows = self.tracks_by_id(&unique)?;
            let file_edit = tag_edit(change);
            let failed = self.write_tags(&rows.iter().map(|row| (row, file_edit.clone())).collect::<Vec<_>>())?;
            tag_errors.extend(failed.into_iter().map(|failure| {
                let name = Path::new(&failure.path).file_name().map(|name| name.to_string_lossy().into_owned());
                format!("{}: {}", name.unwrap_or(failure.path), failure.error)
            }));
        }

        Ok(TrackUpdateResult { tracks: self.tracks_by_id(&unique)?, tag_errors })
    }

    fn write_tags(&mut self, edits: &[(&es_index::TrackRow, es_tags::Edit)]) -> Result<Vec<TrackImportFailure>> {
        let mut sizes = Vec::new();
        let mut failed = Vec::new();
        for (track, edit) in edits.iter().filter(|(track, edit)| !track.streaming && edit != &es_tags::Edit::default())
        {
            let path = Path::new(&track.path);
            match es_tags::write(path, edit) {
                Ok(()) => {
                    if let Ok(metadata) = path.metadata() {
                        sizes.push((track.id.as_str(), i64::try_from(metadata.len()).unwrap_or(0)));
                    }
                }
                Err(error) => failed.push(TrackImportFailure { path: track.path.clone(), error: error.to_string() }),
            }
        }
        if !sizes.is_empty() {
            self.edit(|tx| sizes.iter().try_for_each(|(id, size)| tx.set_file_size(id, *size)))?;
        }
        Ok(failed)
    }

    /// Write track fields into their audio files. A field the track leaves out stays as it is in the file.
    pub fn track_write_to_files(&mut self, ids: &[String]) -> Result<TrackFileSync> {
        self.session.as_ref().ok_or_else(|| crate::Error::Other("Library not open".into()))?.ensure_editable()?;
        let rows = self.tracks_by_id(ids)?;
        let failed = self.write_tags(&rows.iter().map(|row| (row, tags_of(row))).collect::<Vec<_>>())?;
        self.changed_since(&rows, failed)
    }

    fn changed_since(&self, before: &[es_index::TrackRow], failed: Vec<TrackImportFailure>) -> Result<TrackFileSync> {
        let ids: Vec<String> = before.iter().map(|row| row.id.clone()).collect();
        let mut tracks = self.tracks_by_id(&ids)?;
        tracks.retain(|track| !before.contains(track));
        Ok(TrackFileSync { tracks, failed })
    }

    /// Replace track fields with the ones in their audio files. A field the file leaves out stays as it is.
    pub fn track_update_from_files(
        &mut self,
        ids: &[String],
        separator: es_tags::ArtistSeparator,
    ) -> Result<TrackFileSync> {
        let before = self.tracks_by_id(ids)?;
        let mut edits = Vec::new();
        let mut failed = Vec::new();
        for track in before.iter().filter(|track| !track.streaming) {
            match es_tags::read(Path::new(&track.path)) {
                Ok(info) => edits.push((track.id.clone(), crate::import::edit_from_tags(&info, separator))),
                Err(error) => failed.push(TrackImportFailure { path: track.path.clone(), error: error.to_string() }),
            }
        }
        self.edit(|tx| edits.iter().try_for_each(|(id, edit)| tx.update_tracks(std::slice::from_ref(id), edit)))?;
        self.changed_since(&before, failed)
    }

    pub fn track_import(
        &mut self,
        paths: &[String],
        playlist: Option<String>,
        artwork: bool,
        artist_separator: es_tags::ArtistSeparator,
    ) -> Result<TrackImportResult> {
        let session = self.session.as_ref().ok_or_else(|| crate::Error::Other("Library not open".into()))?;
        let share = session.database().share_dir();
        let options = crate::import::Options { artwork, playlist: playlist.clone(), artist_separator };
        let outcome = self
            .session
            .as_mut()
            .ok_or_else(|| crate::Error::Other("Library not open".into()))?
            .with_live(|database| crate::import::import_files(database, &share, paths, &options))?;
        let playlist = playlist.map(|id| self.playlist_tracks(&id)).transpose()?;
        let failed = outcome
            .failed
            .into_iter()
            .map(|failure| TrackImportFailure { path: failure.path, error: failure.error })
            .collect();
        Ok(TrackImportResult {
            tracks: self.tracks_by_id(&outcome.added)?,
            ids: outcome.ids,
            skipped: outcome.skipped,
            failed,
            playlist,
        })
    }

    pub fn track_relocate(&mut self, moves: &[(String, String)]) -> Result<Vec<es_index::TrackRow>> {
        let session = self.session.as_mut().ok_or_else(|| crate::Error::Other("Library not open".into()))?;
        let share = session.database().share_dir();
        let ids = session.with_live(|database| crate::relocate::relocate(database, &share, moves))?;
        self.tracks_by_id(&ids)
    }

    pub fn beatgrid_set(
        &mut self,
        id: &str,
        grid: &crate::analysis::Grid,
        cues: &[rb_library::CueMove],
    ) -> Result<BeatgridResult> {
        let session = self.session.as_mut().ok_or_else(|| crate::Error::Other("Library not open".into()))?;
        let share = session.database().share_dir();
        let bpm = session.with_live(|database| crate::analysis::set_beatgrid(database, &share, id, grid, cues))?;
        let reads = self.read_model()?;
        Ok(BeatgridResult { beatgrid: reads.beatgrid(id)?, cues: reads.cues(id)?, bpm })
    }

    pub fn track_set_phrases(
        &mut self,
        id: &str,
        sections: &[crate::analysis::SectionStart],
    ) -> Result<Vec<es_index::detail::Phrase>> {
        let session = self.session.as_mut().ok_or_else(|| crate::Error::Other("Library not open".into()))?;
        let share = session.database().share_dir();
        session.with_live(|database| crate::analysis::set_phrases(database, &share, id, sections))?;
        self.read_model()?.phrases(id)
    }

    pub fn track_apply_analysis(
        &mut self,
        id: &str,
        analysis: &crate::analysis::Analysis,
        options: crate::analysis::Options,
    ) -> Result<Option<es_index::TrackRow>> {
        let session = self.session.as_mut().ok_or_else(|| crate::Error::Other("Library not open".into()))?;
        let share = session.database().share_dir();
        session.with_live(|database| crate::analysis::apply_analysis(database, &share, id, analysis, options))?;
        Ok(self.tracks_by_id(&[id.to_owned()])?.into_iter().next())
    }

    /// Takes the service only to read and record each track, so the library stays usable while ffmpeg runs.
    pub fn track_convert(
        service: &Mutex<LibraryService>,
        ids: &[String],
        preset: &crate::convert::Preset,
        mode: crate::convert::Mode,
        emit: &impl Fn(ServiceEvent),
    ) -> Result<TrackConvertResult> {
        lock_service(service)?.open_session()?.ensure_editable()?;
        let outcome =
            crate::convert::convert_tracks_in(&mut Unlocked(service), ids, preset, mode, &|done, total, id| {
                emit(ServiceEvent::ConvertProgress { done, total, id: id.map(str::to_owned) });
            });
        Ok(TrackConvertResult {
            tracks: lock_service(service)?.tracks_by_id(&outcome.ids)?,
            ids: outcome.ids,
            originals: outcome.originals,
            failed: outcome.failed.into_iter().map(|(id, error)| TrackConvertFailure { id, error }).collect(),
        })
    }

    pub fn device_import(
        &mut self,
        volume: &Path,
        device: &rb_device::Device,
        options: &crate::device_import::Options,
        emit: &impl Fn(ServiceEvent),
    ) -> Result<crate::device_import::Outcome> {
        let session = self.session.as_mut().ok_or_else(|| crate::Error::Other("Library not open".into()))?;
        let share = session.database().share_dir();
        session.with_live(|database| {
            crate::device_import::import_device(database, &share, volume, device, options, &|progress| {
                emit(ServiceEvent::UsbImportProgress {
                    done: progress.done,
                    total: progress.total,
                    name: progress.name,
                });
            })
        })
    }

    /// A sync to publish without holding the service, so the library stays readable while the
    /// stick is written.
    pub fn usb_sync_job(
        &self,
        volume: &Path,
        playlist_ids: &[String],
        decisions: Option<&rb_model::conflict::Decisions>,
        convert: Option<&crate::convert::Preset>,
    ) -> Result<crate::sync::SyncJob> {
        let database = self.session.as_ref().ok_or_else(|| crate::Error::Other("Library not open".into()))?.database();
        crate::sync::prepare_sync(database, volume, playlist_ids, decisions, convert)
    }

    pub fn usb_sync_review(
        &self,
        volume: &Path,
        playlist_ids: &[String],
        convert: Option<&crate::convert::Preset>,
    ) -> Result<rb_model::conflict::Inspection> {
        let database = self.session.as_ref().ok_or_else(|| crate::Error::Other("Library not open".into()))?.database();
        crate::sync::inspect_volume(database, volume, playlist_ids, convert)
    }

    pub fn usb_recovery_required(&self, volume: &Path) -> bool {
        crate::sync::recovery_required(volume)
    }

    pub fn usb_recover(&self, volume: &Path) -> Result<()> {
        crate::sync::recover_volume(volume)
    }

    fn backups(&self) -> &Backups {
        &self.backups
    }

    fn source(&self) -> Option<PathBuf> {
        self.session.as_ref().map(|session| session.source().to_path_buf()).or_else(Database::installed_path)
    }

    pub fn backup_list(&self) -> Vec<Value> {
        let source = self.source();
        self.backups().list(source.as_deref())
    }

    #[must_use]
    pub fn backup_settings(&self) -> Value {
        self.backups().settings()
    }

    pub fn backup_set_settings(&self, auto: Option<bool>, keep: Option<i64>, interval: Option<i64>) -> Result<Value> {
        Ok(self.backups().set_settings(auto, keep, interval)?)
    }

    pub fn backup_create(&self, emit: &impl Fn(ServiceEvent)) -> Result<Option<Value>> {
        self.backup_create_job()?.run(emit)
    }

    /// A manual backup, to run without holding the service.
    pub fn backup_create_job(&self) -> Result<BackupJob> {
        let source =
            self.source().ok_or_else(|| crate::Error::Other("No rekordbox library found on this computer".into()))?;
        Ok(self.job(source, "manual"))
    }

    fn job(&self, source: PathBuf, reason: &'static str) -> BackupJob {
        BackupJob { backups: Arc::clone(&self.backups), gate: Arc::clone(&self.backup_gate), source, reason }
    }

    pub fn backup_delete(&self, id: &str) -> Result<Vec<Value>> {
        self.backups().delete(id)?;
        Ok(self.backup_list())
    }

    pub fn backup_restore(&mut self, id: &str, emit: &impl Fn(ServiceEvent)) -> Result<Value> {
        let source =
            self.source().ok_or_else(|| crate::Error::Other("No rekordbox library found on this computer".into()))?;
        let backed_up = self.session.as_ref().is_some_and(LibrarySession::backed_up);
        let gate = Arc::clone(&self.backup_gate);
        let _gate = lock_gate(&gate);
        self.close();
        let restored = self.backups().restore(id, &source, &|progress| emit(ServiceEvent::BackupProgress(progress)));
        emit(ServiceEvent::BackupProgress(json!({ "stage": "done", "reason": "restore" })));
        emit(ServiceEvent::BackupChanged);
        let _ = self.open(source, false, backed_up);
        emit(ServiceEvent::LibraryReloaded);
        Ok(restored?)
    }

    pub fn daily_backup(&self, emit: &impl Fn(ServiceEvent)) -> Result<bool> {
        let Some(job) = self.daily_backup_job() else {
            return Ok(false);
        };
        job.run(emit)?;
        Ok(true)
    }

    /// The daily backup when one is due, to run without holding the service.
    pub fn daily_backup_job(&self) -> Option<BackupJob> {
        let session = self.session.as_ref()?;
        let due = auto_enabled(self.backups()) && auto_due(self.backups());
        (due && !rb_library::rekordbox_running()).then(|| self.job(session.source().to_path_buf(), "daily"))
    }

    pub fn set_writable(&mut self, writable: bool, emit: &impl Fn(ServiceEvent)) -> Result<()> {
        let Some(session) = self.session.as_ref() else {
            return Err(crate::Error::Other("Library not open".into()));
        };
        if writable && !session.backed_up() && auto_enabled(self.backups()) {
            if rb_library::rekordbox_running() {
                return Err(crate::Error::Other("Close rekordbox before editing the library".into()));
            }
            // Wait for a daily backup already running; it may make this one unnecessary.
            let gate = Arc::clone(&self.backup_gate);
            let _gate = lock_gate(&gate);
            if auto_due(self.backups()) {
                back_up(self.backups(), session.source(), "before-edit", emit)?;
            }
            self.session.as_mut().expect("session checked above").mark_backed_up();
        }
        self.session.as_mut().expect("session checked above").set_writable(writable)
    }
}

impl Default for LibraryService {
    fn default() -> Self {
        Self::new()
    }
}

fn open_snapshot(source: &Path) -> rb_library::Result<Database> {
    let started = std::time::Instant::now();
    let result = Database::open_snapshot(source);
    if std::env::var_os("EXPORTSTUDIO_PROFILE_LIBRARY_OPEN").is_some() {
        eprintln!(
            "[library-profile] snapshot source={} total_ms={:.1}",
            source.display(),
            started.elapsed().as_secs_f64() * 1000.0
        );
    }
    result
}

impl LibrarySession {
    pub fn open(source: PathBuf, writable: bool, backed_up: bool) -> Result<Self> {
        let database = open_snapshot(&source)?;
        let live = if writable { Some(Database::open_live(&source, Guard::RefuseWhileRunning)?) } else { None };
        Ok(Self {
            database,
            live,
            source,
            writable,
            backed_up,
            guard: Guard::RefuseWhileRunning,
            snapshot_refresh_pending: false,
        })
    }

    #[must_use]
    pub fn database(&self) -> &Database {
        self.live.as_ref().unwrap_or(&self.database)
    }

    #[must_use]
    pub fn snapshot_time(&self) -> f64 {
        self.database.snapshot_time()
    }

    #[must_use]
    pub fn source_changed(&self) -> bool {
        !self.writable && (self.snapshot_refresh_pending || self.database.source_changed())
    }

    #[must_use]
    pub fn source(&self) -> &Path {
        &self.source
    }

    #[must_use]
    pub fn is_writable(&self) -> bool {
        self.writable
    }

    pub fn set_writable(&mut self, writable: bool) -> Result<()> {
        if self.writable == writable && (writable || !self.snapshot_refresh_pending) {
            return Ok(());
        }
        if writable {
            if self.snapshot_refresh_pending {
                self.database = open_snapshot(&self.source)?;
                self.snapshot_refresh_pending = false;
            }
            let live = Database::open_live(&self.source, self.guard)?;
            self.live = Some(live);
            self.writable = true;
        } else {
            self.live = None;
            self.writable = false;
            self.snapshot_refresh_pending = true;
            self.database = open_snapshot(&self.source)?;
            self.snapshot_refresh_pending = false;
        }
        Ok(())
    }

    #[must_use]
    pub fn backed_up(&self) -> bool {
        self.backed_up
    }

    pub fn mark_backed_up(&mut self) {
        self.backed_up = true;
    }

    pub fn ensure_editable(&self) -> Result<()> {
        if !self.writable {
            return Err(crate::Error::Other("Unlock editing to make changes to the library".into()));
        }
        if self.guard == Guard::RefuseWhileRunning && rb_library::rekordbox_running() {
            return Err(rb_library::Error::RekordboxRunning.into());
        }
        Ok(())
    }

    /// Run an edit against the guarded live database, then refresh the read snapshot.
    pub fn with_live<T>(&mut self, work: impl FnOnce(&mut Database) -> Result<T>) -> Result<T> {
        self.ensure_editable()?;
        let live = self
            .live
            .as_mut()
            .ok_or_else(|| crate::Error::Other("The writable library connection is unavailable".into()))?;
        work(live)
    }
}

pub struct LibraryRead<'a> {
    database: &'a Database,
    share: std::path::PathBuf,
}

impl<'a> LibraryRead<'a> {
    #[must_use]
    pub fn new(database: &'a Database) -> Self {
        Self { database, share: database.share_dir() }
    }

    pub fn tracks(&self) -> Result<Vec<es_index::TrackRow>> {
        Ok(es_index::track_rows(self.database, &self.share, None)?)
    }

    pub fn tracks_by_id(&self, ids: &[String]) -> Result<Vec<es_index::TrackRow>> {
        Ok(es_index::track_rows(self.database, &self.share, Some(ids))?)
    }

    pub fn playlists(&self) -> Result<Vec<es_index::Node>> {
        Ok(es_index::playlist_nodes(self.database)?)
    }

    pub fn histories(&self) -> Result<Vec<es_index::Node>> {
        Ok(es_index::history_nodes(self.database)?)
    }

    pub fn my_tags(&self) -> Result<Vec<es_index::Node>> {
        Ok(es_index::tag_nodes(self.database)?)
    }

    pub fn playlist_members(&self) -> Result<Vec<String>> {
        Ok(self.database.playlist_member_ids()?)
    }

    pub fn playlist_tracks(&self, playlist_id: &str) -> Result<Vec<String>> {
        Ok(self.database.playlist_track_ids(playlist_id)?)
    }

    pub fn history_tracks(&self, history_id: &str) -> Result<Vec<String>> {
        Ok(self.database.history_track_ids(history_id)?)
    }

    pub fn track_detail(&self, id: &str) -> Result<es_index::detail::Detail> {
        Ok(es_index::detail::track_detail(self.database, &self.share, id)?)
    }

    pub fn cues(&self, id: &str) -> Result<Vec<es_index::detail::Cue>> {
        Ok(es_index::detail::cues(self.database, id)?)
    }

    pub fn beatgrid(&self, id: &str) -> Result<Option<es_index::detail::Grid>> {
        Ok(es_index::detail::beatgrid_for(self.database, &self.share, id)?)
    }

    pub fn phrases(&self, id: &str) -> Result<Vec<es_index::detail::Phrase>> {
        Ok(es_index::detail::phrases_for(self.database, &self.share, id)?)
    }

    pub fn previews(&self, ids: &[String]) -> Result<Vec<es_index::detail::Preview>> {
        Ok(es_index::detail::previews(self.database, &self.share, ids)?)
    }

    pub fn resolve_media(&self, kind: &str, id: &str, size: &str) -> Result<Option<PathBuf>> {
        Ok(es_index::media::resolve_media(self.database, &self.share, kind, id, size)?)
    }

    pub fn find_missing(&self, ids: &[String], directory: &Path) -> Result<crate::relocate::Found> {
        crate::relocate::find_missing(self.database, ids, directory)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rb_library::fixture::{self, Rows};

    fn writable_fixture_service(directory: &Path, path: &Path) -> LibraryService {
        let mut service = LibraryService::with_backup_root(directory.join("backups"));
        service.session = Some(LibrarySession {
            database: Database::open_snapshot(path).unwrap(),
            live: Some(Database::open_live(path, Guard::Off).unwrap()),
            source: path.to_path_buf(),
            writable: true,
            backed_up: true,
            guard: Guard::Off,
            snapshot_refresh_pending: false,
        });
        service
    }

    #[test]
    fn reads_return_typed_library_projections() {
        let directory = tempfile::tempdir().unwrap();
        let path = fixture::build(directory.path(), 1).unwrap();
        {
            let connection = fixture::connect(&path).unwrap();
            Rows(&connection).track("track-1", "Test track").unwrap();
            Rows(&connection).playlist("playlist-1", "Test playlist", 0).unwrap();
        }

        let mut service = LibraryService::with_backup_root(directory.path().join("backups"));
        service.open(path.clone(), false, false).unwrap();
        let tracks = service.tracks().unwrap();
        let playlists = service.playlists().unwrap();
        let info = service.info().unwrap();

        assert_eq!(tracks.len(), 1);
        assert_eq!(tracks[0].title, "Test track");
        assert_eq!(playlists.len(), 1);
        assert_eq!(playlists[0].name, "Test playlist");
        assert_eq!(info.db_path, path.to_string_lossy());
        assert!(!info.writable);
    }

    /// A FLAC header and padding, with no audio frames.
    fn flac_with(path: &Path, tags: &es_tags::Edit) -> String {
        let mut bytes = b"fLaC\0\0\0\x22\x10\0\x10\0\0\0\0\0\0\0\x0a\xc4\x42\xf0\0\0\xac\x44".to_vec();
        bytes.extend([0u8; 16]);
        bytes.extend([0x81, 0, 0, 4, 0, 0, 0, 0]);
        std::fs::write(path, bytes).unwrap();
        es_tags::write(path, tags).unwrap();
        path.to_string_lossy().into_owned()
    }

    #[test]
    fn every_artist_is_imported_and_joined_with_the_chosen_separator() {
        use es_tags::ArtistSeparator::{Semicolon, Space};
        let directory = tempfile::tempdir().unwrap();
        let path = fixture::build(directory.path(), 1).unwrap();
        let mut service = writable_fixture_service(directory.path(), &path);
        let tags = es_tags::Edit { artist: Some("A; B".into()), ..es_tags::Edit::default() };
        for (name, separator, expected) in [("a.flac", Space, "A B"), ("b.flac", Semicolon, "A; B")] {
            let file = flac_with(&directory.path().join(name), &tags);
            let imported = service.track_import(&[file], None, false, separator).unwrap();
            assert_eq!(imported.tracks[0].artist, expected);
        }
    }

    #[test]
    fn updating_from_files_replaces_only_the_fields_they_have() {
        use es_tags::ArtistSeparator::Semicolon;
        let directory = tempfile::tempdir().unwrap();
        let path = fixture::build(directory.path(), 1).unwrap();
        let mut service = writable_fixture_service(directory.path(), &path);
        let tags = es_tags::Edit { artist: Some("A; B".into()), ..es_tags::Edit::default() };
        let tagged = flac_with(&directory.path().join("tagged.flac"), &tags);
        let removed = flac_with(&directory.path().join("removed.flac"), &tags);
        let imported = service.track_import(&[tagged, removed.clone()], None, false, Semicolon).unwrap();
        let removed_in_collection = imported.tracks.iter().find(|t| t.path.ends_with("removed.flac")).unwrap();
        let ids = &imported.ids;
        let edited = TrackEdit {
            title: Some("Mine".into()),
            artist: Some("A".into()),
            genre: Some("House".into()),
            rating: Some(4),
            color: Some(2),
            ..TrackEdit::default()
        };
        service.track_update(ids, &edited, false).unwrap();
        std::fs::remove_file(&removed).unwrap();

        let updated = service.track_update_from_files(ids, Semicolon).unwrap();

        assert_eq!(updated.tracks.len(), 1);
        let track = &updated.tracks[0];
        assert_eq!((track.title.as_str(), track.artist.as_str(), track.genre.as_str()), ("Mine", "A; B", "House"));
        assert_eq!((track.rating, track.color), (4, 2));
        assert_eq!(updated.failed.iter().map(|f| f.path.as_str()).collect::<Vec<_>>(), [&removed_in_collection.path]);
        assert!(service.track_update_from_files(ids, Semicolon).unwrap().tracks.is_empty());
    }

    #[test]
    fn writing_to_files_keeps_what_rekordbox_cannot_hold() {
        use es_tags::ArtistSeparator::Space;
        let directory = tempfile::tempdir().unwrap();
        let path = fixture::build(directory.path(), 1).unwrap();
        let mut service = writable_fixture_service(directory.path(), &path);
        let audio = directory.path().join("a.flac");
        let tags = es_tags::Edit {
            title: Some("Old".into()),
            artist: Some("A; B".into()),
            album: Some("Only in the file".into()),
            ..es_tags::Edit::default()
        };
        let file = flac_with(&audio, &tags);
        let ids = service.track_import(&[file], None, false, Space).unwrap().ids;
        let edited = TrackEdit { title: Some("New".into()), album: Some(String::new()), ..TrackEdit::default() };
        service.track_update(&ids, &edited, false).unwrap();

        assert!(service.track_write_to_files(&ids).unwrap().failed.is_empty());

        let fields = es_tags::read(&audio).unwrap().fields;
        assert_eq!((fields.title.as_str(), fields.album.as_str()), ("New", "Only in the file"));
        assert_eq!(fields.artists, ["A", "B"], "artists joined with a space must stay separate in the file");

        std::fs::remove_file(&audio).unwrap();
        assert_eq!(service.track_write_to_files(&ids).unwrap().failed.len(), 1);
    }

    #[test]
    fn read_only_session_rejects_live_work() {
        let directory = tempfile::tempdir().unwrap();
        let path = fixture::build(directory.path(), 1).unwrap();
        let mut session = LibrarySession::open(path, false, false).unwrap();

        let error = session.with_live(|_| Ok(())).unwrap_err();

        assert_eq!(error.to_string(), "Unlock editing to make changes to the library");
    }

    #[test]
    fn service_reload_preserves_session_policy() {
        let directory = tempfile::tempdir().unwrap();
        let path = fixture::build(directory.path(), 1).unwrap();
        let mut service = LibraryService::with_backup_root(directory.path().join("backups"));

        service.open(path.clone(), true, true).unwrap();
        service.reload().unwrap();

        let session = service.session().unwrap();
        assert_eq!(session.source(), path);
        assert!(session.is_writable());
        assert!(session.backed_up());
        assert!(service.close().is_some());
        assert!(service.session().is_none());
    }

    #[test]
    fn failed_open_clears_the_previous_session() {
        let directory = tempfile::tempdir().unwrap();
        let path = fixture::build(directory.path(), 1).unwrap();
        let mut service = LibraryService::with_backup_root(directory.path().join("backups"));
        service.open(path, false, false).unwrap();

        assert!(service.open(directory.path().join("missing.db"), false, false).is_err());
        assert!(service.session().is_none());
    }

    #[test]
    fn daily_backup_without_a_session_is_a_noop() {
        let directory = tempfile::tempdir().unwrap();
        let service = LibraryService::with_backup_root(directory.path().join("backups"));

        assert!(!service.daily_backup(&|_| {}).unwrap());
        assert!(!directory.path().join("backups").exists());
    }

    #[test]
    fn daily_backup_job_runs_while_the_service_keeps_reading() {
        if rb_library::rekordbox_running() {
            return;
        }
        let directory = tempfile::tempdir().unwrap();
        let path = fixture::build(directory.path(), 1).unwrap();
        let service = std::sync::Mutex::new(LibraryService::with_backup_root(directory.path().join("backups")));
        service.lock().unwrap().open(path, false, false).unwrap();

        let job = service.lock().unwrap().daily_backup_job().expect("first backup is due");
        let reader = service.lock().unwrap();
        let made = std::thread::scope(|scope| scope.spawn(|| job.run(&|_| {})).join().unwrap()).unwrap();
        reader.tracks().unwrap();
        drop(reader);

        assert!(made.is_some());
        assert!(service.lock().unwrap().daily_backup_job().is_none());
    }

    #[test]
    fn queued_daily_backup_is_skipped_once_another_has_run() {
        if rb_library::rekordbox_running() {
            return;
        }
        let directory = tempfile::tempdir().unwrap();
        let path = fixture::build(directory.path(), 1).unwrap();
        let mut service = LibraryService::with_backup_root(directory.path().join("backups"));
        service.open(path, false, false).unwrap();

        let first = service.daily_backup_job().unwrap();
        let second = service.daily_backup_job().unwrap();

        assert!(first.run(&|_| {}).unwrap().is_some());
        assert!(second.run(&|_| {}).unwrap().is_none());
        assert_eq!(service.backup_list().len(), 1);
    }

    #[test]
    #[ignore = "profiles startup reads from the installed library without writing to it"]
    fn profile_installed_library_open_and_initial_reads() {
        let source = Database::installed_path().expect("no home directory");
        let directory = tempfile::tempdir().unwrap();
        let mut service = LibraryService::with_backup_root(directory.path().join("backups"));
        let total = std::time::Instant::now();

        let stage = std::time::Instant::now();
        service.open(source, false, false).unwrap();
        eprintln!("[library-profile] service.open_ms={:.1}", stage.elapsed().as_secs_f64() * 1000.0);

        let stage = std::time::Instant::now();
        let tracks = service.tracks().unwrap();
        eprintln!("[library-profile] tracks_ms={:.1} rows={}", stage.elapsed().as_secs_f64() * 1000.0, tracks.len());

        let stage = std::time::Instant::now();
        let playlists = service.playlists().unwrap();
        eprintln!(
            "[library-profile] playlists_ms={:.1} rows={}",
            stage.elapsed().as_secs_f64() * 1000.0,
            playlists.len()
        );

        let stage = std::time::Instant::now();
        let histories = service.histories().unwrap();
        eprintln!(
            "[library-profile] histories_ms={:.1} rows={}",
            stage.elapsed().as_secs_f64() * 1000.0,
            histories.len()
        );

        let stage = std::time::Instant::now();
        let tags = service.my_tags().unwrap();
        eprintln!("[library-profile] my_tags_ms={:.1} rows={}", stage.elapsed().as_secs_f64() * 1000.0, tags.len());

        let stage = std::time::Instant::now();
        let members = service.playlist_members().unwrap();
        eprintln!(
            "[library-profile] playlist_members_ms={:.1} rows={}",
            stage.elapsed().as_secs_f64() * 1000.0,
            members.len()
        );

        let stage = std::time::Instant::now();
        let volumes = rb_device::volumes::list(None);
        eprintln!(
            "[library-profile] usb_list_ms={:.1} volumes={}",
            stage.elapsed().as_secs_f64() * 1000.0,
            volumes.len()
        );

        let stage = std::time::Instant::now();
        let backup_created = service.daily_backup(&|_| {}).unwrap();
        eprintln!(
            "[library-profile] daily_backup_ms={:.1} due={backup_created}",
            stage.elapsed().as_secs_f64() * 1000.0
        );
        eprintln!("[library-profile] open_and_hydration_total_ms={:.1}", total.elapsed().as_secs_f64() * 1000.0);
    }

    #[test]
    fn playlist_service_write_commits_and_refreshes_its_snapshot() {
        let directory = tempfile::tempdir().unwrap();
        let path = fixture::build(directory.path(), 1).unwrap();
        {
            let connection = fixture::connect(&path).unwrap();
            Rows(&connection).track("track-1", "Test track").unwrap();
            Rows(&connection).playlist("playlist-1", "Test playlist", 0).unwrap();
        }
        let mut service = writable_fixture_service(directory.path(), &path);

        let ids = service.playlist_add("playlist-1", &["track-1".into()]).unwrap();

        assert_eq!(ids, ["track-1"]);
        assert_eq!(service.playlist_tracks("playlist-1").unwrap(), ["track-1"]);
    }

    #[test]
    fn playlist_tree_move_refreshes_the_tree() {
        let directory = tempfile::tempdir().unwrap();
        let path = fixture::build(directory.path(), 1).unwrap();
        {
            let connection = fixture::connect(&path).unwrap();
            Rows(&connection).playlist("playlist-1", "Test playlist", 0).unwrap();
            Rows(&connection).playlist("folder-1", "Folder", 1).unwrap();
        }
        let mut service = writable_fixture_service(directory.path(), &path);

        let nodes = service.playlist_tree_move("playlist-1", "folder-1", 0).unwrap();

        assert_eq!(nodes.iter().find(|node| node.id == "playlist-1").unwrap().parent_id, "folder-1");
    }

    #[test]
    fn track_update_service_returns_the_refreshed_row() {
        let directory = tempfile::tempdir().unwrap();
        let path = fixture::build(directory.path(), 1).unwrap();
        {
            let connection = fixture::connect(&path).unwrap();
            Rows(&connection).track("track-1", "Original").unwrap();
        }
        let mut service = writable_fixture_service(directory.path(), &path);
        let change = TrackEdit { title: Some("Updated".into()), ..TrackEdit::default() };

        let result = service.track_update(&["track-1".into()], &change, false).unwrap();

        assert_eq!(result.tracks[0].title, "Updated");
        assert!(result.tag_errors.is_empty());
    }

    #[test]
    fn memory_cue_write_uses_live_session_until_relocked() {
        let directory = tempfile::tempdir().unwrap();
        let path = fixture::build(directory.path(), 1).unwrap();
        {
            let connection = fixture::connect(&path).unwrap();
            let journal_mode: String = connection.query_row("PRAGMA journal_mode = WAL", [], |row| row.get(0)).unwrap();
            assert_eq!(journal_mode.to_ascii_lowercase(), "wal");
            Rows(&connection).track("track-1", "Test track").unwrap();
        }
        let mut service = writable_fixture_service(directory.path(), &path);
        let snapshot_time = service.session().unwrap().snapshot_time();

        let cues = service.cue_add_memory("track-1", 500, None).unwrap();

        assert_eq!(cues.len(), 1);
        assert_eq!(service.session().unwrap().snapshot_time(), snapshot_time);
        assert!(!service.session().unwrap().source_changed());

        service.set_writable(false, &|_| {}).unwrap();
        assert_eq!(service.cues("track-1").unwrap().len(), 1);
        assert!(!service.session().unwrap().source_changed());
    }

    #[test]
    fn cues_set_with_an_end_read_back_as_loops() {
        let directory = tempfile::tempdir().unwrap();
        let path = fixture::build(directory.path(), 1).unwrap();
        {
            let connection = fixture::connect(&path).unwrap();
            Rows(&connection).track("track-1", "Test track").unwrap();
        }
        let mut service = writable_fixture_service(directory.path(), &path);

        service.cue_add_memory("track-1", 500, Some(2500)).unwrap();
        let cues = service.cue_set_hot("track-1", 1, 4000, Some(8000)).unwrap();

        let mut ranges: Vec<_> = cues.iter().map(|cue| (cue.kind, cue.slot, cue.start, cue.end)).collect();
        ranges.sort_unstable();
        assert_eq!(ranges, [("hot", 1, 4000, Some(8000)), ("memory", 0, 500, Some(2500))]);
    }

    #[test]
    fn failed_relock_snapshot_refresh_can_be_retried() {
        let directory = tempfile::tempdir().unwrap();
        let path = fixture::build(directory.path(), 1).unwrap();
        {
            let connection = fixture::connect(&path).unwrap();
            Rows(&connection).track("track-1", "Test track").unwrap();
        }
        let mut service = writable_fixture_service(directory.path(), &path);
        let missing_path = directory.path().join("temporarily-missing.db");
        service.session.as_mut().unwrap().source = missing_path;

        assert!(service.session_mut().unwrap().set_writable(false).is_err());
        assert!(service.session().unwrap().source_changed());
        assert!(!service.session().unwrap().is_writable());

        service.session.as_mut().unwrap().source = path;
        service.session_mut().unwrap().set_writable(false).unwrap();
        assert!(!service.session().unwrap().source_changed());
        assert_eq!(service.tracks().unwrap().len(), 1);
    }
}
