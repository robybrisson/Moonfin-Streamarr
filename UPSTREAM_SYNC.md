# Keeping this fork in sync with upstream

This repository is a fork of [Moonfin-Client/Smart-TV](https://github.com/Moonfin-Client/Smart-TV).
The fork's work lives on the `streamarr-fork` branch (the default branch).

The fork is laid out so that an upstream merge touches as little fork code as
possible: fork logic lives in fork-owned files, and upstream files only carry
thin hooks into them.

## Where the fork's code lives

Fork-owned (upstream never has these files, so they never conflict):

| Path | What it is |
| --- | --- |
| `src/streamarr/` | Fork logic pulled out of upstream files. Each file's header names the upstream file it hooks into (for example `playerStreamarr.js` ← `src/pages/Player/Player.jsx`, `homeRowsFork.js` ← `src/state/homeRows.js`, `defaultsFork.js` ← `src/context/defaultSettings.js` and `src/utils/homeLayout.js`). |
| `src/services/streamarrApi.js`, `src/state/streamarr.js`, `src/utils/streamarrJob.js`, `src/utils/streamarrLibrary.js` | Streamarr client and helpers. |
| `src/ui/components/modals/StreamarrSheets.jsx`, `src/ui/components/seerr/StreamarrDialogLayout.js` | The stream-options sheet. |
| `src/services/indiearrApi.js`, `src/utils/indieMerge.js`, `src/pages/Indie/Indie.jsx` | Indiearr (YouTube) client, Discover merge and title page. |
| `src/utils/virtualWatched.js` | Synced watched marks for seasons/episodes the library doesn't hold. |
| `src/utils/*.check.mjs` next to the files above | Fork checks. |
| `public/images/youtube-*.png`, `docs/screenshots/` | Fork assets. |
| `AGENTS.md`, `FORK_README.md`, `UPSTREAM_SYNC.md` | Fork docs. |

Hooks in upstream-owned files: every one is marked with a `streamarr-fork`
comment. List them all with:

```sh
git grep -n "streamarr-fork" -- ':!src/streamarr'
```

A hook is one of:

- an import from `src/streamarr/` (marked on the import line),
- a one-line call into a fork function, for example
  `if (streamarr.ownsAdjacent(item)) return streamarr.adjacent(item, step)`,
- a wrapper around an upstream value, for example
  `export const defaultSettings = withForkDefaults({ ... })`, which keeps
  upstream's list itself untouched,
- a small inline change that can't be moved (a changed constant, label, colour
  or condition), with the marker on the line or in a comment just above it.

Files that can't hold a comment, so they carry unmarked fork changes:

- `public/resources/strings.json`: the fork's English strings, appended at the
  end. On a conflict keep upstream's entries and re-add the fork's after them.
- `README.md`: the fork section at the top.

## Syncing with upstream

One-time setup in a clone:

```sh
git remote add upstream https://github.com/Moonfin-Client/Smart-TV.git
```

Each sync:

```sh
git fetch origin
git fetch upstream
git switch -c sync/upstream-YYYY-MM-DD origin/streamarr-fork
git merge upstream/main
```

Always merge; never rebase `streamarr-fork` onto upstream, and never squash the
merge. Keeping upstream's commits as ancestors is what lets the next sync only
bring in what is new.

### Resolving conflicts

Conflicts land only in upstream files that carry hooks. For each one:

1. Take upstream's version of the file (`git checkout --theirs <file>` is a good
   start when upstream rewrote the area).
2. Put the fork's hooks back: compare against `git show origin/streamarr-fork:<file>`
   and re-add each `streamarr-fork` line or block in the same place.
3. If upstream renamed or moved the code a hook sat in, move the hook with it.
   The fork function it calls does not change.
4. If upstream now does what a hook did, drop the hook and, if nothing else
   calls it, the fork function.

Things to check after a merge:

- Fork-owned files import upstream functions directly. If upstream renamed or
  removed an export, the build fails with `MISSING_EXPORT` naming the fork
  file. Point it at upstream's replacement (the last sync swapped
  `filterDiscoverItems` for upstream's `filterSeerrItems`).
- `src/state/settingsSync.js` builds `SYNCABLE_KEYS` through
  `forkSyncableKeys(...)`, which drops the fork's device-local keys
  (`showShuffleButton`, `stillWatchingBehavior`, `showSeerrButton`) and adds
  `virtualWatched`. New upstream keys need nothing.
- Home's Discover rows come from `addDiscoveryRows` and `withForkSeerrItems`
  in `src/streamarr/homeRowsFork.js`, and the Seerr row titles and New
  Movies/New Series rows from `src/streamarr/seerrRowsFork.js`. If upstream
  reworks `src/state/homeRows.js` or `src/utils/seerrHomeRows.js`, re-hook
  those there.
- The browse cache key is the fork's own (`browse_cache_streamarr_v4` in
  `src/state/browseCache.js`). If upstream bumps its key because a card's shape
  changed, bump the fork's to the next `browse_cache_streamarr_vN` and add the
  old one to `STALE_BROWSE_KEYS`.
- The one-time migrations in `src/streamarr/settingsSyncFork.js` must stay
  (see "Inherited-state pitfalls" in `AGENTS.md`).

### Verify

Mirror the upstream CI (`.github/workflows/checks.yml` and `build.yml`); it only
runs for pull requests into upstream's `main`, so run it locally:

```sh
npm ci
npm run check                      # every *.check.mjs, upstream's and the fork's
npm run build:webos                # legacy bundle
npm run build:webos:modern         # modern bundle
node scripts/check-legacy-js.mjs dist/webos-legacy
```

Compare against the same commands on `streamarr-fork` before the merge: a sync
should not add failures. Then package (`npm run package:webos`, see
`FORK_README.md`), install on a TV over the existing install, and smoke test:
Home's Discover rows and the YouTube tile, a Seerr title's Play and Add to
library, a stream's Try next stream and next episode, holding OK on a season,
and the Library's "Discover more" row.

### Version

The fork keeps upstream's version number in `package.json`; a merge brings in
upstream's.

### Open the pull request

Push the branch and open a pull request into `streamarr-fork`. Merge it with a
merge commit (not squash or rebase) so upstream's history stays an ancestor.
