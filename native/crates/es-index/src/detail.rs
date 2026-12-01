//! One track's detail: its cues, beat grid and waveforms, as the interface draws them.

use std::path::Path;

use base64::engine::general_purpose::STANDARD;
use base64::Engine as _;
use rb_anlz::{decode, Anlz};
use rb_library::{Error, Library, Result};
use serde::Serialize;

/// The waveform sample rate the interface assumes, in columns per second.
const DETAIL_RATE: i64 = 150;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Cue {
    pub id: String,
    pub kind: &'static str,
    pub slot: i64,
    pub start: i64,
    pub end: Option<i64>,
    pub color: Option<i64>,
    pub color_index: Option<i64>,
    pub comment: String,
    pub shown_color: Option<String>,
}

/// `None` for a memory cue.
pub(crate) fn shown_hot_cue_color(
    kind: i64,
    start: i64,
    end: Option<i64>,
    colour_index: Option<i64>,
) -> Option<String> {
    let slot = u32::try_from(if kind >= 5 { kind - 1 } else { kind }).ok().filter(|slot| *slot > 0)?;
    let own_index = colour_index.and_then(|index| u8::try_from(index).ok()).unwrap_or_default();
    let is_loop = end.is_some_and(|end| end > start);
    let shown_index = Some(rb_anlz::hot_cue_colour_index(own_index, slot, is_loop)).filter(|index| *index != 0)?;
    let [r, g, b] = rb_anlz::cue_colour_drawn(shown_index)?;
    Some(format!("#{r:02x}{g:02x}{b:02x}"))
}

#[derive(Debug, Serialize)]
pub struct Grid {
    pub times: Vec<u32>,
    pub beats: Vec<u16>,
    pub bpms: Vec<f64>,
}

impl From<decode::Grid> for Grid {
    fn from(grid: decode::Grid) -> Self {
        Self { times: grid.times, beats: grid.beats, bpms: grid.bpms }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Phrase {
    /// 1-based, counting the beats of the grid.
    pub first_beat: u16,
    pub label: String,
}

/// The phrases in an analysis file, as rekordbox labels them.
pub(crate) fn phrases(ext: Option<&Anlz>) -> Vec<Phrase> {
    let structure = ext.and_then(rb_anlz::phrase::song_structure);
    let phrases = structure.map(|s| s.phrases).unwrap_or_default();
    phrases.iter().map(|phrase| Phrase { first_beat: phrase.first_beat, label: phrase.to_string() }).collect()
}

#[derive(Debug, Serialize)]
pub struct Colour {
    pub length: usize,
    pub heights: String,
    pub colors: String,
}

#[derive(Debug, Serialize)]
pub struct Bands {
    pub length: usize,
    pub bands: String,
}

#[derive(Debug, Serialize)]
pub struct Mono {
    pub length: usize,
    pub heights: String,
    pub whiteness: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Waveform {
    pub rate: i64,
    pub rgb: Option<Colour>,
    pub three_band: Option<Bands>,
    pub three_band_preview: Option<Bands>,
    pub mono: Option<Mono>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Detail {
    pub id: String,
    pub file_exists: bool,
    pub cues: Vec<Cue>,
    pub beatgrid: Option<Grid>,
    pub phrases: Vec<Phrase>,
    pub waveform: Waveform,
}

fn b64(bytes: &[u8]) -> String {
    STANDARD.encode(bytes)
}

fn analysis_file(share: &Path, relative: Option<&str>, suffix: &str) -> Option<Anlz> {
    Anlz::read(&rb_anlz::file(share, relative?, suffix)?).ok()
}

/// The waveforms the interface draws: three-band detail and preview, and the colour waveform or, without
/// one, the older monochrome one.
pub(crate) fn waveform(ext: Option<&Anlz>, ex2: Option<&Anlz>) -> Waveform {
    let rgb = ext.and_then(decode::rgb);
    let bands =
        |kind| ex2.and_then(|t| decode::bands(t, kind)).map(|b| Bands { length: b.length, bands: b64(&b.bands) });
    Waveform {
        rate: DETAIL_RATE,
        three_band: bands(b"PWV7"),
        three_band_preview: bands(b"PWV6"),
        mono: if rgb.is_some() {
            None
        } else {
            ext.and_then(decode::mono).map(|m| Mono {
                length: m.length,
                heights: b64(&m.heights),
                whiteness: b64(&m.whiteness),
            })
        },
        rgb: rgb.map(|r| Colour { length: r.length, heights: b64(&r.heights), colors: b64(&r.colors) }),
    }
}

/// Cues in the order the interface lists them: hot cues first, by slot then time.
pub(crate) fn listing_order(mut cues: Vec<Cue>) -> Vec<Cue> {
    cues.sort_by_key(|c| (c.kind != "hot", c.slot, c.start));
    cues
}

pub fn cues(lib: &Library, content_id: &str) -> Result<Vec<Cue>> {
    let cues = lib.cues(content_id)?.into_iter().map(|q| {
        let end = q.end_ms.filter(|e| *e >= 0);
        Cue {
            shown_color: shown_hot_cue_color(q.kind, q.start_ms, end, q.color_index),
            id: q.id,
            kind: if q.kind > 0 { "hot" } else { "memory" },
            slot: q.kind,
            start: q.start_ms,
            end,
            color: q.color.filter(|c| *c >= 0),
            color_index: q.color_index,
            comment: q.comment,
        }
    });
    Ok(listing_order(cues.collect()))
}

pub fn track_detail(lib: &Library, share: &Path, id: &str) -> Result<Detail> {
    let files = lib.track_files(id)?.ok_or_else(|| Error::NotFound(format!("track {id}")))?;
    let relative = files.analysis_path.as_deref();
    let dat = analysis_file(share, relative, "DAT");
    let ext = analysis_file(share, relative, "EXT");
    let ex2 = analysis_file(share, relative, "2EX");
    Ok(Detail {
        id: id.to_owned(),
        file_exists: Path::new(&files.folder_path).is_file(),
        cues: cues(lib, id)?,
        beatgrid: dat.as_ref().and_then(decode::beatgrid).map(Grid::from),
        phrases: phrases(ext.as_ref()),
        waveform: waveform(ext.as_ref(), ex2.as_ref()),
    })
}

/// A track's phrases as its analysis file holds them.
pub fn phrases_for(lib: &Library, share: &Path, id: &str) -> Result<Vec<Phrase>> {
    let files = lib.track_files(id)?.ok_or_else(|| Error::NotFound(format!("track {id}")))?;
    Ok(phrases(analysis_file(share, files.analysis_path.as_deref(), "EXT").as_ref()))
}

/// A track's beat grid as its analysis file holds it.
pub fn beatgrid_for(lib: &Library, share: &Path, id: &str) -> Result<Option<Grid>> {
    let files = lib.track_files(id)?.ok_or_else(|| Error::NotFound(format!("track {id}")))?;
    let dat = analysis_file(share, files.analysis_path.as_deref(), "DAT");
    Ok(dat.as_ref().and_then(decode::beatgrid).map(Grid::from))
}

/// A short waveform for a browser row.
#[derive(Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub band_length: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bands: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rgb_length: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub heights: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub colors: Option<String>,
}

/// Cue stars and a short waveform for a row on screen.
#[derive(Debug, Serialize)]
pub struct Preview {
    pub id: String,
    pub memory: bool,
    pub hot: bool,
    pub phrase: bool,
    pub cues: Vec<Cue>,
    pub waveform: Option<Overview>,
}

impl Preview {
    #[must_use]
    pub fn blank(id: &str) -> Self {
        Self { id: id.to_owned(), memory: false, hot: false, phrase: false, cues: Vec::new(), waveform: None }
    }

    #[must_use]
    pub fn build(id: &str, cues: Vec<Cue>, ext: Option<&Anlz>, ex2: Option<&Anlz>) -> Self {
        let hot = cues.iter().any(|c| (1..=9).contains(&c.slot) && c.slot != 4);
        let memory = cues.iter().any(|c| c.slot == 0);
        let waveform = decode::overview(ext, ex2).map(|o| Overview {
            band_length: o.band_length,
            bands: o.band_length.map(|_| b64(&o.bands)),
            rgb_length: o.colour_length,
            heights: o.colour_length.map(|_| b64(&o.heights)),
            colors: o.colour_length.map(|_| b64(&o.colors)),
        });
        Self {
            id: id.to_owned(),
            memory,
            hot,
            phrase: ext.is_some_and(|e| e.section(rb_anlz::PHRASE_TAG).is_some()),
            cues,
            waveform,
        }
    }
}

/// Previews for up to 80 distinct ids, in the order asked.
pub fn previews(lib: &Library, share: &Path, ids: &[String]) -> Result<Vec<Preview>> {
    let mut wanted: Vec<&String> = Vec::new();
    for id in ids {
        if !wanted.contains(&id) && wanted.len() < 80 {
            wanted.push(id);
        }
    }
    let mut out = Vec::new();
    for id in wanted {
        let Some(files) = lib.track_files(id)? else { continue };
        let ext = analysis_file(share, files.analysis_path.as_deref(), "EXT");
        let ex2 = analysis_file(share, files.analysis_path.as_deref(), "2EX");
        out.push(Preview::build(id, cues(lib, id)?, ext.as_ref(), ex2.as_ref()));
    }
    Ok(out)
}
