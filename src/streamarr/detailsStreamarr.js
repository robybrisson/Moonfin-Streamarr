// streamarr-fork: Details page additions — Seerr/TMDB seasons merged with the library's
// (virtual seasons/episodes with synced watched state), their episode titles fetched from
// Seerr, and the held-season menu. Moved verbatim out of Details.jsx.
import * as seerrApi from '../services/seerrApi.js'
import { readVirtualWatched, virtualEpisodeWatched, virtualSeasonWatched } from '../utils/virtualWatched.js'
import { createIndieActions } from './indieDetails.js'

export function createDetailsStreamarr({ m, store, modal, paintSoon }) {
  // Called from pickSeason with the season the viewer moved to.
  const loadVirtualSeason = (number) => {
    // A non-library season's episode titles/stills come from Seerr, once per season.
    // Debounced: scrubbing across seasons must not fetch/render each one passed, and a
    // fetch that lands after the viewer moved on is dropped instead of repainting.
    m.shownSeason = number
    if (m.seerr && m.seerr.indie) return // an Indiearr title's episodes all came with its page
    const tmdbId = m.seerr && m.seerr.mediaId
    const inLibrary = (m.lists.seasons || []).some((x) => x.IndexNumber === number)
    m.virtualInfo = m.virtualInfo || {}
    if (tmdbId && !inLibrary && number > 0 && !m.virtualInfo[number] && !m.virtualFetching?.[number]) {
      if (m.virtualPending !== number) {
        if (m.virtualTimer) clearTimeout(m.virtualTimer)
        m.virtualPending = number
        const token = (m.virtualToken = (m.virtualToken || 0) + 1)
        m.virtualTimer = setTimeout(() => {
          m.virtualTimer = null
          m.virtualPending = null
          if (token !== m.virtualToken || m.shownSeason !== number) return
          m.virtualFetching = m.virtualFetching || {}
          if (m.virtualInfo[number] || m.virtualFetching[number]) return
          m.virtualFetching[number] = true
          seerrApi.getTvSeason(tmdbId, number)
            .then((res) => {
              const eps = (res && res.episodes) || []
              if (eps.length) {
                m.virtualInfo[number] = eps
                if (m.shownSeason === number) paintSoon()
              }
            })
            .catch(() => {})
            .finally(() => { delete m.virtualFetching[number] })
        }, 500)
      }
    } else if (m.virtualPending != null && m.virtualPending !== number) {
      if (m.virtualTimer) clearTimeout(m.virtualTimer)
      m.virtualTimer = null
      m.virtualPending = null
      m.virtualToken = (m.virtualToken || 0) + 1
    }
  }
  // Holding a season pill opens that season's menu: mark season watched/unwatched, or every
  // library season up to it watched in bulk.
  // Every season Seerr/TMDB knows, library or not: non-library seasons/episodes are virtual
  // items whose watched state lives in the synced virtualWatched map.
  const mergedLists = (L) => {
    const details = m.seerr && m.seerr.details
    const tmdbId = m.seerr && m.seerr.mediaId
    if (!details || !tmdbId || !Array.isArray(details.seasons) || m.item.Type !== 'Series') return L
    const map = readVirtualWatched()
    const library = new Map((L.seasons || []).map((x) => [x.IndexNumber, x]))
    const seasons = []
    const virtualEpisodes = []
    details.seasons.filter((x) => x.seasonNumber > 0).forEach((x) => {
      const n = x.seasonNumber
      if (library.has(n)) { seasons.push(library.get(n)); return }
      seasons.push({
        Id: `virtual-season-${tmdbId}-${n}`, Type: 'Season', IndexNumber: n,
        Name: x.name || `Season ${n}`, ChildCount: x.episodeCount || 0,
        _virtual: true, _tmdbId: tmdbId,
        _externalPosterUrl: x.posterPath ? seerrApi.getImageUrl(x.posterPath, 'w342') : '',
        UserData: { Played: virtualSeasonWatched(map, tmdbId, n) },
      })
      const info = (details.indieSeasons && details.indieSeasons[n]) || (m.virtualInfo || {})[n]
      const count = info ? info.length : x.episodeCount || 0
      for (let e = 1; e <= count; e++) {
        const ep = info && info[e - 1]
        virtualEpisodes.push({
          Id: `virtual-episode-${tmdbId}-${n}-${e}`, Type: 'Episode',
          ParentIndexNumber: n, IndexNumber: e,
          Name: (ep && ep.name) || `Episode ${e}`,
          Overview: (ep && ep.overview) || '',
          RunTimeTicks: ep && ep.runtime ? ep.runtime * 600000000 : 0,
          _virtual: true, _tmdbId: tmdbId,
          _externalPosterUrl: ep && ep.stillPath ? (/^https?:/.test(ep.stillPath) ? ep.stillPath : seerrApi.getImageUrl(ep.stillPath, 'w500')) : '',
          _indie: Boolean(details.indieSeasons),
          UserData: { Played: virtualEpisodeWatched(map, tmdbId, n, e) },
        })
      }
    })
    ;(L.seasons || []).forEach((x) => { if (!seasons.some((y) => y.IndexNumber === x.IndexNumber)) seasons.push(x) })
    seasons.sort((a, b) => a.IndexNumber - b.IndexNumber)
    return { ...L, seasons, seriesEpisodes: (L.seriesEpisodes || []).concat(virtualEpisodes) }
  }
  const onSeasonLong = (number, onSelectSeason) => {
    const seasons = (mergedLists(m.lists).seasons || []).filter((x) => x.IndexNumber != null)
    const season = seasons.find((x) => x.IndexNumber === number)
    if (!season) return
    const user = store && store.user
    const isAdmin = !!(user && user.Policy && user.Policy.IsAdministrator)
    const bulk = seasons.filter((x) => x.IndexNumber <= number && x.IndexNumber > 0)
    modal('openItemMenu', season, { isAdmin, bulkSeasons: bulk.length > 1 ? bulk : null, bulkSeasonNumber: number, onSelectSeason })
  }
  const indie = createIndieActions({ m, paintSoon })
  return { loadVirtualSeason, mergedLists, onSeasonLong, indieAction: indie.action, indiePlayEpisode: indie.playEpisode }
}
