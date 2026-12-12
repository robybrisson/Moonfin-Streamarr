// Watched state for seasons/episodes the library doesn't hold (e.g. SVU S1-27 when only S28 is
// downloaded). Jellyfin has no item to mark, so it lives in the synced settings map
// `virtualWatched`, keyed by TMDB id: { "<tmdbId>": { s: [seasonNumbers], e: ["season-episode"] } }.
import * as settings from '../state/settings.js'

export const parseVirtualWatched = (raw) => {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw
    return v && typeof v === 'object' ? v : {}
  } catch (e) {
    return {}
  }
}

const entryOf = (map, tmdbId) => map[String(tmdbId)] || { s: [], e: [] }

export const virtualSeasonWatched = (map, tmdbId, season) =>
  entryOf(map, tmdbId).s.indexOf(season) >= 0

export const virtualEpisodeWatched = (map, tmdbId, season, episode) =>
  virtualSeasonWatched(map, tmdbId, season) || entryOf(map, tmdbId).e.indexOf(`${season}-${episode}`) >= 0

export const withVirtualSeason = (map, tmdbId, season, watched) => {
  const next = { ...map }
  const cur = entryOf(map, tmdbId)
  const s = watched ? Array.from(new Set(cur.s.concat(season))) : cur.s.filter((n) => n !== season)
  next[String(tmdbId)] = { s, e: cur.e }
  return next
}

export const withVirtualEpisode = (map, tmdbId, season, episode, watched) => {
  const next = { ...map }
  const cur = entryOf(map, tmdbId)
  const key = `${season}-${episode}`
  const e = watched ? Array.from(new Set(cur.e.concat(key))) : cur.e.filter((k) => k !== key)
  next[String(tmdbId)] = { s: cur.s, e }
  return next
}

export const readVirtualWatched = () => parseVirtualWatched(settings.get('virtualWatched'))

export const saveVirtualWatched = (map) => settings.set('virtualWatched', JSON.stringify(map))
