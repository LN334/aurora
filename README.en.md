# Aurora

> **This repository is archived. Development continues in [aurora-next](https://github.com/LN334/aurora-next).** 0.16.1 is the last release here; older builds do not auto-update, so download 0.1.0 or later from the new repository.

<p align="center"><img src="build/icon.png" width="104" height="104" alt="Aurora"></p>

<p align="center">A Windows desktop music player. Four online platforms and local folders, merged into one library.</p>

<p align="center">
  <a href="https://github.com/LN334/aurora/releases/latest"><img alt="release" src="https://img.shields.io/github/v/release/LN334/aurora?color=36aef3"></a>
  <img alt="platform" src="https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-2ad9c8">
  <a href="https://github.com/LN334/aurora/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/LN334/aurora/ci.yml?label=CI&color=36aef3"></a>
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/github/license/LN334/aurora?color=8f5cf0"></a>
</p>

---

## Overview

Aurora is a desktop music player for Windows built around a single merged library. Sources are NetEase Cloud Music, QQ Music, Kugou Music, Qishui Music and local folders. A track available on several platforms occupies one row; source badges on the row indicate which platforms hold it, and playback tries each enabled platform in the order configured in settings.

The window is split into a sidebar, a content area and a playbar with a full-width progress line. The now-playing page and the desktop lyrics window share one line-by-line lyric track. Settings are grouped into appearance, playback, sources, shortcuts and about.

Current version: 0.11.2. The 0.11 line is a rewrite of the interface and playback layers and shares no code with 0.10.x.

## Install

Download `Aurora-x.y.z-Setup.exe` from Releases. The installer targets the current user directory and requires no administrator rights.

The installer is not code-signed, so Windows SmartScreen blocks it once: choose **More info**, then **Run anyway**.

Windows 10 / 11, 64-bit.

On first launch a platform selection page appears. Platforms left unticked do not participate in search, charts or playback, and can be enabled later under **Settings → Sources**.

## Features

**Search.** Enabled platforms are queried in parallel and results are interleaved. Songs, artists and albums are separate categories; entries within a category are deduplicated by title and lead artist, and the same track across platforms collapses into one row. The search box keeps the last twelve queries; ↑ ↓ move between results, Enter opens the first item of the active category, and "View all results" opens a dedicated results page.

**Playback.** The queue can be inspected and jumped through. Playback modes are sequential, repeat-all, repeat-one and shuffle; speed and volume are adjustable. Audio quality is configured per platform: NetEase has eight levels up to master, QQ reaches master, Kugou stops at lossless, and Qishui and Bilibili have their own sets. A platform that lacks the level degrades automatically; the playbar reports the level actually obtained and clicking that label switches levels for that platform without opening settings.

**Charts.** Platform charts are shown as published. The Aurora combined chart converts ranks from multiple charts into points, weighted by the configured platform priority, and covers ten categories: overall, new, rising, rap, electronic, guofeng, ACG, variety, classical and foreign.

**Roam.** Continuous playback sourced from platform private radio, with no total count and no paging. Without a login it falls back to popularity.

**Lyrics.** The now-playing page shows line-by-line lyrics with a per-line sweep and click-to-seek. Desktop lyrics run in a separate transparent, always-on-top window: the locked state passes mouse input through and reveals a control bar on hover; window position persists across restarts, and the window hides while the main window is fullscreen.

**Equalizer.** Ten bands spanning ±12 dB, five built-in presets and a live spectrum. Applies to all online and local audio once enabled.

**Downloads.** Any track can be downloaded from its context menu into the music folder; playback prefers the local file, so downloaded tracks keep working offline. Settings → Playback → Downloads shows progress, reveals files and removes entries.

**System media controls.** MediaSession integration: the Windows media flyout, keyboard media keys and Bluetooth headset buttons read the track, artwork and position, and can play, skip and seek.

**Playlists.** Create a playlist and add tracks to your own playlists on the same platform; the context menu offers add-to-playlist, download and copy title.

**Diagnostics.** Settings lists the disk usage of the online cache, cover cache and logs, and exports a diagnostics report that never includes credentials.

**Background.** Local images, video, and subscribed Wallpaper Engine scene packages (Steam edition). Overlay opacity and blur radius are adjustable.

**Local library.** Recursive scan of added folders, reading tags and embedded cover art, grouped by directory.

**Updates.** New versions are checked through GitHub Releases and installed after a restart.

## Scope

- Aurora is a client for the platforms above. It stores and distributes no audio.
- Paid content and regional restrictions are not bypassed. Playback depends on the permissions of the signed-in account, and the interface states the reason when a track cannot be played.
- Nothing is uploaded. Library, playlists, history and statistics stay on the local machine; there is no telemetry and no crash reporting.

## Platforms

| Source | State |
| --- | --- |
| Local folders | Available |
| NetEase Cloud Music | Available; search and part of the catalogue work without login |
| QQ Music | Available; playback requires QR login |
| Kugou Music | Available; playback requires QR login |
| Qishui Music | Available; playback requires QR login |
| Bilibili | Available; search and playback, no login needed |

All five online integrations are unofficial and unlicensed: NetEase through [NeteaseCloudMusicApiEnhanced](https://github.com/neteasecloudmusicapienhanced/api-enhanced), QQ Music through [@yakult-green-tea/qq-music-api](https://www.npmjs.com/package/@yakult-green-tea/qq-music-api) (run as a local service in the main process), and Kugou, Qishui and Bilibili through their web and client endpoints.

Official platform APIs are not offered to individual desktop applications, which leaves the approach above. Three consequences follow: personal study and use only (such endpoints constitute unauthorized access and breach platform terms); the endpoints may stop working at any time; accounts may be subject to risk control.

## Data

No data is uploaded by default. Network use is limited to the following:

- **Credentials**: encrypted at rest on the local machine and never written to logs.
- **Audio**: local files are read directly; online audio is streamed through a local proxy, and played audio is cached on the local machine by default (the limit is configurable, can be set to no caching, and the cache can be cleared).
- **Lyrics**: requested from the platform along with track metadata and cached in memory.
- **Update check**: reads public GitHub Releases metadata.

Search and streaming themselves still contact platform servers; the list above describes what Aurora stores.

## Limitations

- The five online integrations are third-party implementations and may break without notice.
- Bilibili offers search and audio playback only, with no lyrics, playlists or artist pages.
- The installer is not code-signed.
- The interface is Chinese only.
- Translated lyrics depend on platform data; some tracks provide the original text only.
- QQ Music, Kugou Music and Qishui Music cannot stream without a login.
- Master, surround and immersive are NetEase-only and require a matching membership; other platforms stop at lossless.
- Downloads keep the original file as delivered: no transcoding, and a failed download restarts from the beginning.
- Tracks can only be added to your own playlists on the same platform; cross-platform adds are not supported upstream.

## Security

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md). Do not disclose exploitable details in a public issue. Known risks — an unsigned installer and third-party reverse-engineered APIs — are listed there as well.

## Development

Node.js 22 or newer is required.

```bash
npm install
npm run dev        # dev mode: HMR plus Electron window
npm run typecheck  # type check
npm test           # unit tests
npm run dist       # build the Windows installer into release/
```

On slow networks, create `.npmrc` in the project root:

```ini
registry=https://registry.npmmirror.com
electron_mirror=https://npmmirror.com/mirrors/electron/
```

## Acknowledgements

Interface and interaction references; no code was used from these projects.

- [Mineradio](https://github.com/XxHuberrr/Mineradio) (XxHuberrr, GPL-3.0, unmaintained): lyric stage and overall visual direction.
- [folia](https://github.com/chthollyphile/folia-major) (chthollyphile, closed source): source badges on the search page and one card layout for local and online items.
- [QueMusic](https://github.com/bronekox/quemusic) (GPL-3.0): separation of search and navigation.
- [Rhine Music Database](https://github.com/MikeQu223/Rhine-Music-Database) (MIT): primary navigation grouped by intent.
- [webwallgl](https://github.com/oneincase/webwallgl) (oneincase, MIT): WebGL renderer for Wallpaper Engine scene packages.

## License

MIT, see [LICENSE](LICENSE).
