# es-rekordbox-sdk

Export Studio will be the first consumer of an independently maintained, generic
Rekordbox SDK. Initially all crates remain in `native`; eventual extraction targets
one `es-rekordbox-sdk` repository containing multiple crates. Registry/package names
will be decided separately. No repository is created by the initial refresh.

## Phase 1 Status

Implemented on 2026-10-17 against rbxport commit
`7fb4dad3f88a2cc0cecec0e718b4dde408fd7448`. The source audit passes with only the
documented namespace substitutions. The combined native/exporter test runner
passes 1,231 tests (five ignored), including real-helper readback, legacy manifest
continuity and playlist revision handling. Application typechecking and production
build pass; the release native addon and helper both rebuild successfully.

Validation limits: application-wide ESLint has pre-existing errors outside the
new runner; the new runner passes lint. Strict Clippy on the exporter is blocked
by upstream documentation warnings and an inherited unknown lint on the local
toolchain. Windows CI is configured but has not been executed locally. Physical
devices and private firmware suites are unverified.

## Phase 2 Status

Completed on 2026-10-17. All ten imported crates and `es-usb`, including tests and
assets, now live in `native/crates`. The 23-member workspace uses one Cargo
manifest/lockfile; imported packages remain 1.9.0 and application packages remain
0.1.0. The old vendor workspace files are removed. Build scripts, CI caches,
application helper discovery and test fixtures use the native build paths.

Copyright and full license texts are retained in `licenses/rbxport`.
`upstream-sources.json` maps the original and current locations; `check-upstream.mjs`
verifies all imported files with only the recorded namespace substitutions and
explicit version declarations. No format algorithms or public API were rewritten.
The existing local and upstream ANLZ implementations remain separate pending the
layering phase's equivalence tests.

Validation: 1,231 tests pass (five ignored), including device-reader and import
fixtures that now require the current schema-v2 helper rather than quietly
skipping. The source/license audit, Cargo graph assertions, application typecheck
and production build, and combined release native build pass. Windows and physical
hardware remain unverified; the existing workspace-wide lint limitations noted
above are unchanged.

## Phase 3 Status

Implemented on 2026-10-18. The SDK has six application-independent entry packages:

| Package | Responsibility |
| --- | --- |
| `rb-model` | Shared values and caller-supplied source records; only serde dependencies |
| `rb-storage` | Existing durable publication and recovery implementation |
| `rb-anlz` | Analysis-file building, decoding and editing |
| `rb-library` | Snapshot reads and guarded master.db writes; explicit paths |
| `rb-device` | USB/volume discovery, paths and device-library reads |
| `rb-usb` | Source-record preparation and recoverable export, progress and results |

`rb-pdb`, `rb-onelibrary`, `rb-anlz`, `rb-audio` and `rb-usb`'s export engine
are the lower-level implementation crates. UI projections, session policy, playback/analysis workflows and
profiling stay outside the SDK. `rb-library::Library::open` uses the write guard
by default; explicit snapshot access and the existing fixture APIs are retained.

The USB service does not accept a database/session or expose preparation state.
Settings paths are explicit and settings are published with the recoverable
transaction. At Phase 3 completion the helper used schema v2; Phase 4 advances it
to schema v3 for typed inspection, decisions and explicit recovery. Existing
on-device manifest and journal names remain unchanged for media compatibility.

Validation: 1,236 tests pass (five ignored), including direct Rust USB use without
an application session, settings/cancellation regressions, guarded library/device
tests and ANLZ cross-parser coverage. Dependency gates enforce no SDK-to-app runtime
edges, a pure model, and independent USB/master-library access. Application and
release native builds pass. Provenance records unchanged moves and intentional
derived edits separately. Hardware/Windows coverage and existing workspace-wide
lint limits remain as above.

## Phase 4 Status

Completed. The generic USB service now exposes read-only inspection, export,
recovery status and explicit recovery. Inspection returns typed diagnostics with
stable IDs, severity, entity/format context, field evidence, supported resolutions
and a plan summary. The helper protocol is schema v3; the renderer displays the
same decisions and only submits backend-authorized actions.

Review tokens bind the canonical volume and filesystem-root fingerprint, request,
source revisions, database signatures, analysis revisions, settings, previous
manifest and reconciled plan. Export re-inspects while holding the publication
lock. Stale or incomplete decisions are rejected before staging. Accepted
resolutions are recorded in manifest version 3 with the recoverable generation;
manifest versions 1 and 2 remain readable. Inspection and verification never
recover implicitly; a pending publication requires the explicit recovery API.

Implemented actions are limited to library-wins changes, restoring known deleted
library items and discarding specific device edits. There is no universal force
operation or keep-deleted workflow. Ownership/identity uncertainty, unreconciled
cross-format data, history references, unsupported schema, integrity and unsafe
preflight conditions remain blockers. Information-only cases include device data
the plan demonstrably retains and expected missing-source skips. Diagnostic
coverage is behaviorally tested for implemented paths; enum membership alone does
not claim every possible Rekordbox conflict is detected.

Validation: `npm run test:native` passes 1,252 tests (five ignored), including
schema-v3 helper integration. The source provenance and layer gates pass. The
application typecheck/build and release native build are verified separately;
Windows CI, physical devices and private firmware tests remain unverified. Existing
workspace-wide lint limitations remain as documented above.

## Phase 5 Status

Completed. The SDK now lives in the independent repository
[`claw1200/es-rekordbox-sdk`](https://github.com/claw1200/es-rekordbox-sdk) and is
included here as the `es-rekordbox-sdk` Git submodule. The app's Rust crates use
the submodule's `rb-*` APIs directly; duplicate SDK sources and the `es-db`,
`es-device`, and `es-anlz` forwarding crates have been removed from the app tree.
The Electron/N-API application, orchestration, and schema-v3 `es-usb` transport
remain app-owned. No CLI was created, as requested.

The SDK repository has its own Cargo workspace, lockfile, licenses, upstream map,
layer/provenance checkers, README, and test suite. CI and the native test runner
fetch and validate the submodule and run SDK and app tests independently. Because
the SDK repository is private, Export Studio GitHub Actions requires the
`SDK_REPO_TOKEN` secret with read access to it.

Codec consolidation, a complete conflict taxonomy and externally published/stable
crate APIs are not claimed by this extraction. Standalone repository extraction
and a CLI/example remain Phase 5 work.

## Phase 6 Status

Completed on 2026-12-01. `rbl-anlz` is the only ANLZ codec. `rb-anlz` keeps what
upstream lacks and builds it on `rbl-anlz` sections: file location, waveform
interpretation, waveform tags from our analyser, `PSSI` reading and writing, and the
timeline shift. Upstream's legacy `PCOB` cue reader was ported (rbxport 33f66970,
23b948eb, 0346919f, 024ce470, and `library_kind` from bbd8a4d9).

Equivalence evidence, gathered before the old parser was deleted: both codecs read
all 3,005 analysis files of a real library with no differences in parsing, beat
grids, cues, phrases or section bytes, and every file round-tripped byte for byte.
Every `rb-anlz` write (new files, waveform tags, timeline shifts, path, grid,
extended-grid and phrase rewrites) produced byte-identical output across 600 real
files.

`rb-device` gained `AnalysisFiles` and `Device::cues`. A track takes its cues from
the stick's database when `exportLibrary.db` has some for it, otherwise from its
`.EXT`, or its `.DAT` when there is no `.EXT`, as players do. `export.pdb` has no cue
table, and rekordbox 7 left `exportLibrary.db`'s `cue` table empty on a real export
whose analysis files held four hot cues and eight memory cues; both now show.

Validation: the SDK gate passes 635 tests; the native app passes 230; the layer and
provenance checks pass. The codec equivalence run covered the library's share folder;
the cue fix was checked on a rekordbox 7 stick with both databases.

## SDK Boundary

The ownership table in `ARCHITECTURE.md` is the rule. The SDK owns anything
rekordbox requires for correctness: tag names, cue kind codes, which file or
database holds what, and how a stick or library is laid out. The app owns product
decisions: auto-cue labelling, backup schedules, file placement, review UX and
product names. When unsure, ask whether a second app using the SDK would need the
same rule; if it would, the rule belongs in the SDK.

## Phases

1. Refresh to pinned rbxport 1.9.0, preserve existing USB state names, adopt upstream
   sync semantics and validate the real app/helper integration. See
   `upstream-sources.json` and `UPSTREAM.md` for provenance and test commands.
2. Move imported implementations, assets, tests and the helper into the native
   workspace without behavioural changes. Update packaging and use one lockfile.
   Keep mechanical moves separate from renaming. Consolidate overlapping ANLZ
   implementations only after equivalence tests pass.
3. Extract generic models/formats/storage, guarded master-library access, device
   access and USB orchestration. Application state, UI projections, profiling,
   playback and analysis workflows remain outside the SDK. Core APIs take explicit
   paths/options; the USB engine accepts source records, not an application session.
4. Completed. Typed inspection/planning/execution/recovery contracts cover supported
   deletions, metadata, playlist changes, cues/grids, asset state and cross-format
   disagreement. Decisions are allowlisted and revalidated; receipts publish with
   the recoverable transaction. See Phase 4 Status and `UPSTREAM.md`.
5. Completed. Extracted the standalone SDK workspace, published the private GitHub
   repository, integrated it as an Export Studio submodule, removed duplicate and
   forwarding crates, and added independent SDK/app test gates. No CLI was built.

6. Completed. One ANLZ codec, and cues for sticks with only `export.pdb`. See Phase 6
   Status.
7. Move rekordbox rules out of the app. Each item replaces app code with an SDK
   operation the app calls; the app keeps the decision of when to call it.
   - Beat grid and phrase writes: `es-engine/analysis.rs` still chooses tags
     (`PQTZ`, `PQT2`, `PSSI`) and knows that editing the grid must clear the
     extended grid. Add whole operations (`set_beatgrid`, `set_phrases`,
     `apply_analysis`) to `rb-library`/`rb-anlz` and let `es-engine` call them.
   - Stick cue mapping: `es-engine/device_import.rs` has its own `library_kind`,
     which stores every memory loop as kind 4. `rb-anlz` uses kind 4 only for the
     Active Loop and stores other memory loops as kind 0. Decide which is right
     against rekordbox, then have `rb-device` return library-ready cues
     (`Device::cues` already does for the browser) and delete the app copy.
   - Cue kind rules: `es-index` decides hot versus memory with `kind > 0` and counts
     with `cue_counts`, so an Active Loop (kind 4) is drawn as a hot cue. Give the
     SDK cue types a typed kind (memory, hot slot, active loop) and have the app
     read that.
   - File type codes: `es-engine/import.rs` `file_type_code` and `rb-device`
     `file_type_of` are the same table. Keep one in the SDK.
   - Library file set: `es-backup` lists `master.db`, its WAL and the playlist XMLs.
     `rb-library` should name the files that make up a library; backup scheduling
     and retention stay in the app.
   - Auto cues: `AUTO_CUE_COMMENT` and `replace_auto_cues` in `rb-library` are the
     smart-cue feature. The SDK should take cues with a comment; the app chooses it.
   - Stop passing rekordbox file-type codes through to `app/src/renderer/src/lib/types.ts`.
   - Decide whether track rows on an `export.pdb` stick should count cues from
     analysis files. Upstream had to cap the reads (rbxport 74695232, c3b9696c), so
     measure before enabling it.
8. Own the SDK outright. The `rbl-*` crates are a modified fork of rbxport 1.9.0 that
   is no longer merged, so they are folded into the `rb-*` crates: one SDK whose
   boundary we define, with upstream as a reference we port fixes from (see the
   Maintenance Contract). Each step is a behaviour-neutral move with the full gate.
   1. Done 2026-12-01. Retired the checksum audit (`check-upstream.mjs`,
      `upstream-sources.json`); `UPSTREAM.md` records the origin and every ported
      upstream commit. Removed `rbl-db`, `rbl-index`, `rbl-analysis` and
      `rbl-devices`, which only supported rbxport's tests.
   2. Done 2026-12-01. Folded `rbl-anlz` into `rb-anlz`, with one phrase model.
   3. Done 2026-12-01. Removed `rbl-core`. Callers use `rb-model` and `rb-storage`
      directly, the MP3 timeline lead moved to `rb-audio`, and the export timestamps
      to `rbl-export`, their only user. Its unused ids, key, XML and settings-path
      modules were deleted.
   4. Done 2026-12-01. Folded `rbl-audio`'s conversion into `rb-audio`. Its mono
      decoding for analysis was removed: only tests used it, and the app decodes in
      `es-analyse`.
   5. Done 2026-12-01. Renamed `rbl-pdb` and `rbl-onelibrary` to `rb-pdb` and
      `rb-onelibrary`: the stick database formats, used by both device reading and
      export.
   6. Done 2026-12-01. Folded `rbl-export` into `rb-usb` as `rb_usb::engine`.
      `menu_rows` moved to `rb-device`'s settings first, so reading a stick no
      longer depends on the export engine. The SDK has no `rbl-*` crate left, every
      crate is formatted, and CI now requires `cargo fmt --check` and clippy with
      `-D warnings`.
   7. Prune public items nothing uses. Examples:
      - `rb-anlz`'s `encode::author`: rbxport's own waveform authoring, which
        Export Studio's analyser replaces.
      - Most of `rb_usb::engine`: it is public only because its tests drive it
        directly.

   Separately, decide whether the `es-usb` process still earns its place. The app
   already links the GPL crates through `rb-device`, so it isn't keeping licences
   apart; keep it only if it isolates crashes or cancellation.

Deferred: a vendor-neutral DJ model and backend traits, until a second SDK (for
example Serato) exists. Once the app only calls whole SDK operations (Phase 7), the
traits can be drawn from what it actually calls.

Each phase must pass independently before the next starts. The baseline refresh
does not reintroduce the closed deletion-only review PR.

## Maintenance Contract

Retain tested implementations rather than rewriting format compatibility. Preserve
copyright notices, full applicable license texts and GPL corresponding-source
obligations. Attribution alone does not replace those obligations, and renamed or
folded crates are not relicensed.

The SDK does not track upstream. Port the upstream fixes it needs one at a time,
with a regression test, naming the upstream commit in the commit message and in
`UPSTREAM.md`. Keep semantic comparison fixtures and enforce
dependency direction: SDK crates cannot depend on Export Studio application crates,
Electron, NAPI, application resource paths or UI state. Upstream private firmware
tests do not establish compatibility of the derived SDK.