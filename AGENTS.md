# AGENTS.md — Moonfin-Streamarr fork

Instructions for AI coding/install agents working in this repository.

## What this is

A fork of [Moonfin-Client/Smart-TV](https://github.com/Moonfin-Client/Smart-TV)
(the Moonfin Jellyfin client for LG webOS TVs, SolidJS + Vite), branch
`streamarr-fork`. It layers two features onto stock Moonfin without
rebuilding its UI:

1. **Streamarr integration** — browse Seerr inside the app; a title page
   gets **Play** (stream options with quality/size/seeders, auto-pick
   "Best", buffering stats, try-next-stream) and one-click **Add to
   library**. Playback resolves per episode: library file if present,
   otherwise a stream. The backend is a separate project:
   [Streamarr](https://github.com/robybrisson/streamarr) — read its
   `AGENTS.md` and ecosystem guide for backend + surrounding-services
   setup (Jellyfin, Seerr, Sonarr/Radarr, qBittorrent, Prowlarr).
2. **Seerr Discover home screen** — Continue Watching / Next Up /
   Recently Added, then Trending, New, Popular, Genres, Networks,
   Studios, Upcoming last. This part works with just Jellyfin + Seerr +
   the Moonbase plugin, no Streamarr server required.

`FORK_README.md` is the human-facing feature/build/install doc. Read it
before changing behaviour.

## Prerequisites (runtime)

- Jellyfin server with the **Moonbase** server plugin installed.
- **Seerr** connected through the Moonbase plugin (discovery + requests).
- Optional: a **Streamarr** server for the Play features.
- Storage topology is irrelevant to this app: media can live on the
  Jellyfin host, a NAS, or a network mount. A single-box install is
  fully supported. The TV must reach the Jellyfin and Streamarr
  addresses directly on the LAN.

## Configuration

- **Settings → Account → Streamarr Address** (`streamarrBaseUrl`):
  base URL of the Streamarr API, e.g. `http://192.168.1.100:8902`.
  Read live on every call; empty falls back to the built-in
  placeholder default, so users must set their own.
- Jellyfin server address is entered on first launch (type it by hand
  if auto-discovery comes up empty).

## Key source areas

Fork logic lives in `src/streamarr/`; upstream files only carry thin hooks
marked `streamarr-fork` (`git grep -n streamarr-fork`). Keep it that way so
upstream merges stay easy — see `UPSTREAM_SYNC.md` before syncing or adding
a feature. New fork code goes in `src/streamarr/` (or another fork-owned
file), with only a marked hook in the upstream file.

- `src/streamarr/defaultsFork.js` — the fork's setting defaults (incl.
  `streamarrBaseUrl`) and default Home rows, applied over upstream's
  `src/context/defaultSettings.js` and `src/utils/homeLayout.js`.
- `src/streamarr/settingsSyncFork.js` — the fork's changes to Moonbase
  profile sync (`src/state/settingsSync.js`): device-local keys, the synced
  `virtualWatched` map, and the one-time inherited-state migrations (below).
- `src/streamarr/playerStreamarr.js` — stream playback inside the Player.
- Home rows / browse cache — the fork uses its own cache key
  (`browse_cache_streamarr_v4`); stock Moonfin's cache has no Discover
  rows and would hide them.
- Stream sheet / player — stream options list is windowed (only
  viewport rows drawn); do not regress to laying out the full list per
  focus move, it makes TV scrolling lag.
- Detail pages: the shared catalogue covers Stage/Modern/Premiere/
  Frost styles, not Classic. Play is ordered first; Stage caps at 5
  buttons.

## Inherited-state pitfalls (do not remove the fixes)

Installing the release flavor over stock Moonfin carries over the
user's stored profile and caches. Two bugs came from that and have
one-time migration fixes in the code:

1. Stored `cardFocusZoom: true` (stock default) re-enables focus-card
   growth; the fork migrates it off once (marker
   `streamarrForkZoomMigrated`) — the Settings toggle still works.
2. Stock's stored browse cache suppresses the Discover rows; the fork
   uses its own cache key and cleans the stock one up as stale.

Fresh-profile testing will not catch regressions here. Test upgrades
over an existing stock install, not just clean installs.

## Build, package, install

```sh
npm install
npm run check        # 240 checks — keep them green
npm run package:webos
```

- `ares-package` (webOS CLI) must exist on the packaging machine. If
  it doesn't, run the vite builds, copy `out/webos-release` +
  `packaging/webos/service` to a machine with the CLI, and run
  `ares-package --no-minify -o <dir> webos-release webos/service`
  there.
- **Test flavor**: app id `org.moonfin.solidtv`, installs beside
  stock, fresh profile, no Luna service.
- **Release flavor**: app id `org.moonfin.webos`, installs over stock
  (settings/login carry over), includes the Luna service
  (`org.moonfin.webos.service`) that renews Developer Mode on open.
- Install with `ares-install --device <tv> <ipk>`, launch with
  `ares-launch`. The Developer Mode pairing passphrase is
  case-sensitive.
- A stock Moonfin IPK of the same version is the rollback path.

## Developer Mode facts (LG webOS)

- A Developer Mode session lasts **1000 hours** (~6 weeks). Expiry —
  or 10 offline reboots — disables Developer Mode and **uninstalls
  sideloaded apps**. An expired session cannot be extended; renew
  before expiry (Extend in the Developer Mode app, Dev Manager,
  `ares-launch com.palmdts.devmode -p extend=true`, or simply opening
  the release flavor, whose Luna service renews it).
- Never toggle Developer Mode itself off — that removes sideloaded
  apps immediately.
- The fork sets no OTA update URL/key, so it never self-updates back
  to stock. Do not install a stock update over the fork unless
  rolling back deliberately.

## Safety rails for agents

- Never push to the upstream `origin` (Moonfin-Client/Smart-TV); work
  on the `streamarr-fork` branch of the fork.
- Sync with upstream by merging `upstream/main` into a branch off
  `streamarr-fork`, never by rebasing or squashing; follow
  `UPSTREAM_SYNC.md`.
- Never commit credentials, tokens, or personal setup details (real
  LAN IPs, hostnames, home paths). Use placeholders
  (`192.168.1.100`, `/srv/...`).
- Run `npm run check` before committing; verify on a real TV (or at
  least the desktop smoke test in `FORK_README.md`) before claiming a
  UI change works.
- Ask the user before destructive actions (uninstalling apps,
  toggling Developer Mode, wiping profiles).
