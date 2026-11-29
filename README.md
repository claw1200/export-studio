<p align="center">
  <img src="assets/brand/export-studio-header.webp" alt="Export Studio" width="512">
</p>
<p align="center">
  <img src="https://claw1200.dev/export-studio/full_app.webp" alt="Export Studio: the collection, playlists, and deck in one window." width="860">
</p>

# Export Studio

Export Studio is a free, open source library manager for rekordbox. Browse your collection, preview and mix tracks, fix beatgrids, edit tags and playlists, analyse new files, and sync playlists to a USB stick for the booth. Your library stays in rekordbox's own database, so rekordbox still sees every change.

Rather than stripping rekordbox down, Export Studio redesigns the library from the ground up around how DJs actually prepare their sets. See everything it does at [claw1200.dev/export-studio](https://claw1200.dev/export-studio).

## Download

Builds for macOS and Windows are on the [releases page](https://github.com/claw1200/export-studio/releases).

> [!WARNING]
> Export Studio is in alpha. It is not yet stable and anything may change. Backups of your library are taken automatically, but keep your own too.

## Development

### Prerequisites

- Node.js and npm
- Rust stable and Cargo (`rustup toolchain install stable`)
- Xcode Command Line Tools on macOS (`xcode-select --install`)

### Setup

From the repository root:

```sh
git submodule update --init --recursive
cd app
npm install
npm run dev
```

The SDK submodule is private. GitHub Actions requires an `SDK_REPO_TOKEN` repository
secret with read access to `claw1200/es-rekordbox-sdk`.

`npm run dev` builds the Rust Node addon and USB exporter, copies them into `app/resources/native`, then starts Electron. To run just the Rust tests, use `npm run test:native` from `app`.

### Build Options

- `npm run build:native` builds release native binaries.
- `npm run build:native:debug` builds debug native binaries.
- `ES_NATIVE_TARGET=<rust-target> npm run build:native` cross-compiles for the specified Rust target. The target must be installed with `rustup target add <rust-target>`.
- `npm run build:ffmpeg` builds the self-contained FFmpeg that track conversion uses. Packaging (`build:mac`, `build:win`, `build:unpack`) fails until it exists. On macOS it needs `brew install lame`; on Windows, run it from an MSYS2 UCRT64 shell with `make`, `nasm`, the toolchain and `lame` installed.

### Environment Variables

| Variable | Effect |
| --- | --- |
| `EXPORTSTUDIO_PROFILE_LIBRARY_OPEN=1` | Logs database snapshot stages, native service lock wait/operation time, and renderer startup stages. Use with `npm run dev`; native timings go to the terminal and renderer timings to DevTools. |
| `EXPORTSTUDIO_USB_EXPORT=/path/to/es-usb` | Uses a specific USB exporter binary instead of the app's default. |
| `EXPORTSTUDIO_FFMPEG=/path/to/ffmpeg` | Uses a specific FFmpeg binary for conversion. |
| `RB_LIBRARY_TEST=1` | SDK safety guard: refuses test writes to the installed Rekordbox library. |

```bash
EXPORTSTUDIO_PROFILE_LIBRARY_OPEN=1 npm run dev
```
