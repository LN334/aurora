<p align="center"><img src="build/icon.png" width="104" height="104" alt="Aurora"></p>

<h1 align="center">Aurora</h1>

<p align="center">A desktop music player for Windows. Five streaming accounts, plus the folders on this PC, folded into one list.</p>

<p align="center">
  <a href="https://github.com/LN334/aurora/releases/latest"><img alt="release" src="https://img.shields.io/github/v/release/LN334/aurora?color=36aef3"></a>
  <img alt="platform" src="https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-2ad9c8">
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/github/license/LN334/aurora?color=8f5cf0"></a>
  <a href="https://github.com/LN334/aurora/releases"><img alt="downloads" src="https://img.shields.io/github/downloads/LN334/aurora/total?color=d9524e"></a>
</p>

<p align="center">
  <a href="README.md">中文</a> ·
  <a href="https://github.com/LN334/aurora/releases/latest">Download</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="docs/introduction.md">Overview</a> ·
  <a href="https://github.com/LN334/aurora/issues">Issues</a>
</p>

---

## Overview

Aurora is a Windows desktop music player built around one idea: a single library stitched from several services. It supports Netease Cloud Music, QQ Music, Kugou, Qishui, Bilibili and local folders — the accounts you sign into and the folders on your disk are merged into one list, where a song carried by three services still takes one row, colour dots on each card and detail page say which services have it, and playback follows the source order you set.

Beyond playback it offers a private radio-style roam, a full-screen lyric stage and desktop lyrics, group listening over the LAN or across networks, comments from four services, a glass interface tinted by the current cover, and dynamic wallpapers through Steam's Wallpaper Engine. Closing the window files it into the tray; taskbar thumbnails, the system media panel and hardware media keys are wired up.

It ships as an Electron desktop app: grab the installer from Releases, which installs into your user profile. The source builds with Node.js 22 or newer — `npm run dev` opens a development window, `npm run check` runs typecheck, tests and four audits, `npm run dist` produces the Windows installer.

Current version: **0.10.3** (2026-11-29).

> Experimental, a personal project, not a finished product. The interface and features change without notice; don't make it the only place your library lives.

## Install

Grab `Aurora-x.y.z-Setup.exe` from [Releases](https://github.com/LN334/aurora/releases/latest). It installs into your user profile and needs no administrator rights.

The installer is unsigned, so SmartScreen will stop it once: **More info** → **Run anyway**.

Windows 10 / 11, 64-bit.

On first launch it asks where recommendations should come from. Signing in is optional: without an account you can still search and play free tracks — just no daily mix, likes, saved albums or follows. A service you are not signed into shows an empty shelf rather than pretending otherwise.

## What it does

**Find.** Search five services at once and see the results side by side — songs, albums, artists. Anything you can open is a button; where a service has no such page (QQ and Kugou have no artist page, Qishui no album page), the name stays plain text.

**Play.** When several services carry the same song, Aurora follows your source order, with local files last. Quality is set per service, and changing it never interrupts the current track. Online tracks can be kept offline; everything played is cached anyway (2 GB by default, adjustable or off).

**Merge.** Saved albums and followed artists collapse into one card per release or per person, with colour dots telling you which services have it. Open it and the track list is merged too, each row marked with where that version comes from.

**Keep going.** Daily mix, pick-up-where-you-left-off, three recommendation shelves (playlists, albums, new songs) and recently played — each can be turned off, and every shelf can be reshuffled.

**Radio.** One track after another, no counts, no pages, always a next one. Opening a playlist or album leaves it.

**Together.** Start a room on your LAN and share an invite link; others can also join by typing the address and room code, optionally behind a password. Across networks, one button exposes the room over `wss://` through a Cloudflare quick tunnel — no account, no paperwork. Audio is fetched by each listener from their own services; only the current track and position are synced.

**Lyrics.** The full-screen stage enlarges the current line and sets the translation beneath it in a smaller size; click any line to jump there. Desktop lyrics live in a separate transparent always-on-top window that ignores the mouse while locked, yet can still be dragged and resized when you hover it.

**Comments.** Readable on all four services; posting works on Netease, QQ and Kugou, read-only on Qishui.

**Look.** Light and dark themes, optionally following the system; the accent colour comes from the cover. Dynamic backgrounds accept scenes, videos, web pages and stills.

**Behave like a desktop app.** Closing the window hides it to the tray; quitting is in the tray menu. Taskbar thumbnails, the system media panel and hardware media keys are all wired up. Backup exports a single JSON with settings, library, playlists, history and listening stats — credentials are not included.

Settings has four groups and seventeen pages.

## What it does not do

- **It is not a catalogue.** There are no rights to stream anything on its own; it stays a client for the services you already pay for.
- **It does not get around billing.** Only what your account may already play will play. Encrypted audio, member-only quality and paid albums are left alone, and the UI states the reason plainly: membership required / region locked / preview only / taken down.
- **It does not upload.** Library, playlists, history and stats stay on this machine. No telemetry, no crash reporting.

## Sources

| Source | Status |
| --- | --- |
| Local files | Works |
| Netease Cloud Music | Works; search and part of the catalogue work unsigned |
| QQ Music | Works; unsigned playback limited to free tracks |
| Kugou | Works (including concept-edition signing) |
| Qishui | Works |
| Bilibili | Works; videos as songs (DASH audio, up to 192k), no lyrics |
| Spotify / Apple Music / Navidrome / Jellyfin | Not implemented; the seams are there |

All five are **unofficial integrations with no authorisation**: Netease goes through the community reverse-engineered [NeteaseCloudMusicApiEnhanced](https://github.com/neteasecloudmusicapienhanced/api-enhanced), QQ Music through [@yakult-green-tea/qq-music-api](https://www.npmjs.com/package/@yakult-green-tea/qq-music-api) running as a local Koa service inside the main process, and Kugou and Qishui are wired up by hand against their web and app endpoints.

None of these companies offers an official API for a personal desktop client, so this is the only road. Which means: personal study only (such endpoints are unauthorised access and break the terms of service), it can break at any time (a redesign or a new risk-control rule is enough, and an account could be flagged), and less plays without signing in.

## Your data

Nothing is uploaded by default. Network access happens in a few places, mostly when you ask for it:

- **Music and index** — local only.
- **Credentials** — encrypted with Windows DPAPI and stored on this machine; no plaintext on disk, none in logs. One per profile, wiped on sign-out.
- **Online lyrics** — a sibling `.lrc` first; only when it is missing *and* "online lyrics" is on (off by default) does Aurora ask [lrclib.net](https://lrclib.net), caching the result locally.
- **Caches** — online audio in `%APPDATA%\aurora-player\media-cache` (2 GB, least-recently-played evicted first), covers in `cover-cache` (200 MB).
- **Update check** — reads a public GitHub endpoint; can be switched to manual.

The exception is the home page's recommendation shelves: opening home asks each service once for public recommendations, no sign-in needed. And of course online playback sends search terms and cookies to those services — the above describes what Aurora itself keeps, not a claim that it never uses the network.

## Troubleshooting

**Installer was blocked.** More info → Run anyway.

**Can I use it without an account?** Yes — free tracks search and play unsigned; paid items depend on your account.

**A dialog says this track cannot play.** It names the reason. That is the service's own permission check; Aurora does not bypass it.

**Closing the window did not quit.** By design — it hides to the tray. Quit from the tray menu, or switch it to close-to-quit in settings.

**Switched accounts but playlists did not change.** Switch profile under "Me" at the bottom of the sidebar. Each profile carries its own accounts, folders and playback preferences.

**No wallpapers found.** Steam's Wallpaper Engine is required, with at least one item downloaded from the Workshop.

## Known limits

- All five online sources rely on third-party endpoints and can break without notice.
- The installer is unsigned.
- Lyrics: four services provide them (Bilibili does not); translations are a separate track from the service and are merged under the original line; per-word timing applies to enhanced LRC only — the services return line-level timestamps.
- Artists followed on QQ and Kugou have no detail page, so those names are not links.
- The interface is Chinese-only for now; quality, appearance and shortcuts are device-level settings, not per profile.

## Development

Node.js 22 or newer (tests run TypeScript directly through `node --test`, using Node's built-in type stripping).

```bash
npm install
npm run dev        # dev mode: hot reload plus the Electron window
npm run check      # typecheck + tests + four audits
npm run dist       # build the Windows installer into release/
```

On mainland networks `npm install` often stalls while downloading the Electron binary. Create a `.npmrc` in the project root (deliberately not committed):

```ini
registry=https://registry.npmmirror.com
electron_mirror=https://npmmirror.com/mirrors/electron/
```

Process notes are in [CONTRIBUTING.md](CONTRIBUTING.md); per-release changes in [CHANGELOG.md](CHANGELOG.md); what comes next in [docs/roadmap.md](docs/roadmap.md); maintenance and rollback in [docs/maintenance.md](docs/maintenance.md); architecture and seams in [docs/architecture.md](docs/architecture.md); the long-form overview, including reproducible engineering figures, in [docs/introduction.md](docs/introduction.md) (Chinese).

## Credits

Interfaces were studied against these players; no code was taken from them.

- [Mineradio](https://github.com/XxHuberrr/Mineradio) (XxHuberrr, GPL-3.0, archived): cinematic camera, particle visuals, lyric stage. Aurora's lyric page took its direction from it; the visual system and playback core are independent.
- [folia](https://github.com/chthollyphile/folia-major) (chthollyphile, closed source): source tags on the search page, one card set shared by local and online.
- [QueMusic](https://github.com/bronekox/quemusic) (GPL-3.0): navigation and search as different things (search is an action, not a destination).
- [Rhine Music Database](https://github.com/MikeQu223/Rhine-Music-Database) (MIT): top-level navigation by intent, leaving services and sources out of it.
- [webwallgl](https://github.com/oneincase/webwallgl) (oneincase, MIT): WebGL renderer for Wallpaper Engine scenes.
- [Klang](https://github.com/gwj0323/klang) (GPL-3.0): how a design document should read, and the habit of leaving the process visible.

The lyrics in the demo library were written for this project; they are not the words of any published song.

## License

MIT, see [LICENSE](LICENSE).
