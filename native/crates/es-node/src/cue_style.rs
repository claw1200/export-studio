//! Learning a DJ's cue style from tracks they have cued, and placing cues with it, off the main
//! thread. Sections are always found on the track's own grid, since that is what its cues sit on.

use std::collections::HashMap;
use std::path::Path;
use std::sync::{LazyLock, Mutex, PoisonError};
use std::time::SystemTime;

use es_analyse::cue_style::{CueStyle, Learning, TrainingTrack};
use es_analyse::structure::{sections_on, Section};
use es_analyse::{beat_of_cue, decode_mono, Beat, SAMPLE_RATE};
use napi::bindgen_prelude::*;
use napi::{Env, JsObject, Task};
use napi_derive::napi;
use rayon::prelude::*;

use crate::analysis_pool::spawn_analysis;
use crate::GridJs;

const MEMORY_KIND: u32 = 0;

#[napi(object)]
pub struct CueJs {
    /// 0 for a memory cue, otherwise the hot cue's slot as rekordbox numbers it.
    pub kind: u32,
    pub start_ms: f64,
}

#[napi(object)]
pub struct CuedTrackJs {
    pub path: String,
    pub grid: GridJs,
    pub cues: Vec<CueJs>,
}

#[napi(object)]
pub struct PlacedCueJs {
    /// 0 for a memory cue, otherwise the hot cue's slot as rekordbox numbers it.
    pub kind: u32,
    pub start_ms: u32,
}

#[derive(PartialEq, Eq, Hash)]
struct TrackOnGrid {
    path: String,
    modified: Option<SystemTime>,
    beats: Vec<(u8, u32)>,
}

/// Sections found this session, so learning again after one palette track changes decodes only that
/// track.
static SECTIONS: LazyLock<Mutex<HashMap<TrackOnGrid, Vec<Section>>>> = LazyLock::new(Mutex::default);

fn sections_of(path: &str, grid: &[Beat]) -> Result<Vec<Section>> {
    let track = TrackOnGrid {
        path: path.to_owned(),
        modified: std::fs::metadata(path).and_then(|metadata| metadata.modified()).ok(),
        beats: grid.iter().map(|beat| (beat.number, beat.time_ms)).collect(),
    };
    let known = || SECTIONS.lock().unwrap_or_else(PoisonError::into_inner);
    if let Some(sections) = known().get(&track) {
        return Ok(sections.clone());
    }
    let sections = sections_on(&decode_mono(Path::new(path)).map_err(failure)?, f64::from(SAMPLE_RATE), grid);
    known().insert(track, sections.clone());
    Ok(sections)
}

fn failure(error: impl std::fmt::Display) -> Error {
    Error::new(Status::GenericFailure, error.to_string())
}

fn training_track(track: &CuedTrackJs) -> Option<TrainingTrack> {
    let grid = track.grid.beats();
    let sections = sections_of(&track.path, &grid).ok()?;
    let cues = track
        .cues
        .iter()
        .filter_map(|cue| {
            let beat = beat_of_cue(&grid, cue.start_ms)?;
            let pad = (cue.kind != MEMORY_KIND).then(|| u8::try_from(cue.kind).ok()).flatten();
            Some((pad, beat))
        })
        .collect();
    Some(TrainingTrack { sections, beat_count: grid.len(), cues })
}

pub struct LearnCueStyle {
    tracks: Vec<CuedTrackJs>,
    hot: bool,
}

impl Task for LearnCueStyle {
    type Output = String;
    type JsValue = String;

    fn compute(&mut self) -> Result<Self::Output> {
        let training: Vec<TrainingTrack> = self.tracks.par_iter().filter_map(training_track).collect();
        if training.is_empty() {
            return Err(failure("None of the tracks to learn from could be read"));
        }
        serde_json::to_string(&CueStyle::learn(&training, self.hot, &Learning::default())).map_err(failure)
    }

    fn resolve(&mut self, _env: Env, style: Self::Output) -> Result<Self::JsValue> {
        Ok(style)
    }
}

/// The cue style of `tracks`, for hot cues with `hot` and memory cues otherwise, as JSON for
/// `placeCues`.
#[napi(ts_return_type = "Promise<string>")]
pub fn learn_cue_style(env: Env, tracks: Vec<CuedTrackJs>, hot: bool) -> Result<JsObject> {
    spawn_analysis(env, LearnCueStyle { tracks, hot })
}

pub struct PlaceCues {
    path: String,
    grid: GridJs,
    style: String,
}

impl Task for PlaceCues {
    type Output = Vec<PlacedCueJs>;
    type JsValue = Vec<PlacedCueJs>;

    fn compute(&mut self) -> Result<Self::Output> {
        let style: CueStyle = serde_json::from_str(&self.style).map_err(failure)?;
        let grid = self.grid.beats();
        let sections = sections_of(&self.path, &grid)?;
        Ok(style
            .place(&sections, grid.len())
            .into_iter()
            .map(|(pad, beat)| PlacedCueJs { kind: pad.map_or(MEMORY_KIND, u32::from), start_ms: grid[beat].time_ms })
            .collect())
    }

    fn resolve(&mut self, _env: Env, placed: Self::Output) -> Result<Self::JsValue> {
        Ok(placed)
    }
}

/// Where `style`, from `learnCueStyle`, puts cues on the track at `path` with this grid.
#[napi(ts_return_type = "Promise<PlacedCueJs[]>")]
pub fn place_cues(env: Env, path: String, grid: GridJs, style: String) -> Result<JsObject> {
    spawn_analysis(env, PlaceCues { path, grid, style })
}
