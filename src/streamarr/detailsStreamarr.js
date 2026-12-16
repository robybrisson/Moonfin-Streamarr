// streamarr-fork: Details page additions — Seerr/TMDB seasons merged with the library's
// (virtual seasons/episodes with synced watched state), their episode titles fetched from
// Seerr, and the held-season menu. Moved verbatim out of Details.jsx.
import * as seerrApi from '../services/seerrApi.js'
import * as userDataSync from '../services/userDataSync.js'
import { withoutBlockedItems } from '../services/parentalControls.js'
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
    m.virtualInfo = m.virtualInfo || {}
    // A library season is read too: the episodes it lacks show beside its own.
    if (tmdbId && number > 0 && !m.virtualInfo[number] && !m.virtualFetching?.[number]) {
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
    // A series, or an episode page showing the whole show with its seasons read (load.js)
    // While the record loads the page draws from the card that opened it, with no m.item yet.
    const it = m.item || m.card
    const wholeShow = !!it && (it.Type === 'Series' ||
      (it.Type === 'Episode' && (L.seriesEpisodes || []).length > 0 && (L.seasons || []).length > 0))
    if (!details || !tmdbId || !Array.isArray(details.seasons) || !wholeShow) return L
    const map = readVirtualWatched()
    const library = new Map((L.seasons || []).map((x) => [x.IndexNumber, x]))
    const seasons = []
    const virtualEpisodes = []
    const gapEpisodes = []
    const today = new Date().toISOString().slice(0, 10)
    details.seasons.filter((x) => x.seasonNumber > 0).forEach((x) => {
      const n = x.seasonNumber
      if (library.has(n)) {
        seasons.push(library.get(n))
        // Episodes Seerr lists that the library's season lacks, once they've aired
        const held = new Set()
        ;(L.seriesEpisodes || []).forEach((ep) => {
          if (ep.ParentIndexNumber !== n || ep.IndexNumber == null) return
          const last = ep.IndexNumberEnd != null && ep.IndexNumberEnd > ep.IndexNumber ? ep.IndexNumberEnd : ep.IndexNumber
          for (let k = ep.IndexNumber; k <= last; k++) held.add(k)
        })
        ;((m.virtualInfo || {})[n] || []).forEach((ep) => {
          const e = ep && ep.episodeNumber
          const aired = String((ep && ep.airDate) || '').slice(0, 10)
          if (!(e > 0) || held.has(e) || !aired || aired > today) return
          gapEpisodes.push({
            Id: `virtual-episode-${tmdbId}-${n}-${e}`, Type: 'Episode',
            ParentIndexNumber: n, IndexNumber: e,
            Name: ep.name || `Episode ${e}`,
            Overview: ep.overview || '',
            PremiereDate: aired,
            RunTimeTicks: ep.runtime ? ep.runtime * 600000000 : 0,
            _virtual: true, _tmdbId: tmdbId,
            _externalPosterUrl: ep.stillPath ? seerrApi.getImageUrl(ep.stillPath, 'w500') : '',
            UserData: { Played: virtualEpisodeWatched(map, tmdbId, n, e) },
          })
        })
        return
      }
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
          PremiereDate: String((ep ? ep.airDate : x.airDate) || '').slice(0, 10),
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
    // Each gap episode goes in before the first of its season's episodes numbered after it
    const run = (L.seriesEpisodes || []).slice()
    gapEpisodes.forEach((gap) => {
      let at = run.findIndex((ep) => ep.ParentIndexNumber === gap.ParentIndexNumber && ep.IndexNumber > gap.IndexNumber)
      if (at < 0) {
        let lastOfSeason = -1
        run.forEach((ep, i) => { if (ep.ParentIndexNumber === gap.ParentIndexNumber) lastOfSeason = i })
        at = lastOfSeason < 0 ? run.length : lastOfSeason + 1
      }
      run.splice(at, 0, gap)
    })
    const seriesEpisodes = run.concat(virtualEpisodes)
    // A show opens on its oldest aired episode not yet watched, whether the library holds it or not.
    const aired = (ep) => !ep._virtual || (ep.PremiereDate && String(ep.PremiereDate).slice(0, 10) <= today)
    const startAt = seriesEpisodes
      .filter((ep) => ep.ParentIndexNumber > 0 && ep.IndexNumber != null)
      .sort((a, b) => (a.ParentIndexNumber - b.ParentIndexNumber) || (a.IndexNumber - b.IndexNumber))
      .find((ep) => !(ep.UserData && ep.UserData.Played) && aired(ep)) || null
    return { ...L, seasons, seriesEpisodes, startAt }
  }
  const onSeasonLong = async (number, onSelectSeason) => {
    let seasons = (mergedLists(m.lists).seasons || []).filter((x) => x.IndexNumber != null)
    // An episode page loads its episodes but not the show's seasons, which the menu marks.
    if (!seasons.some((x) => x.IndexNumber === number) && m.item.Type === 'Episode' && m.item.SeriesId) {
      const item = m.item
      const read = await m.api.getSeasons(item.SeriesId).catch(() => null)
      if (m.item !== item) return
      seasons = ((read && read.Items) || []).filter((x) => x.IndexNumber != null)
    }
    const season = seasons.find((x) => x.IndexNumber === number)
    if (!season) return
    const user = store && store.user
    const isAdmin = !!(user && user.Policy && user.Policy.IsAdministrator)
    const bulk = seasons.filter((x) => x.IndexNumber <= number && x.IndexNumber > 0)
    modal('openItemMenu', season, { isAdmin, bulkSeasons: bulk.length > 1 ? bulk : null, bulkSeasonNumber: number, onSelectSeason })
  }
  // An episode page shows its season's episodes, and on some styles the whole show's.
  const reloadEpisodePage = async (it) => {
    if (!it.SeriesId) return
    const ctx = m.ctx
    const turn = (m.reloads = (m.reloads || 0) + 1)
    const seasonId = it.SeasonId || it.ParentId
    const [episodes, seriesEpisodes, seasons] = await Promise.all([
      seasonId ? m.api.getEpisodes(it.SeriesId, seasonId).catch(() => null) : null,
      m.lists.seriesEpisodes.length ? m.api.getEpisodes(it.SeriesId).catch(() => null) : null,
      m.lists.seasons.length ? m.api.getSeasons(it.SeriesId).catch(() => null) : null,
    ])
    if (turn !== m.reloads) return
    const read = [episodes, seriesEpisodes, seasons].filter(Boolean)
    userDataSync.recordFromServer(read.reduce((items, r) => items.concat(r.Items || []), []))
    const keep = (r) => withoutBlockedItems(r.Items || [], it.OfficialRating)
    const patch = {}
    if (episodes) patch.episodes = keep(episodes)
    if (seriesEpisodes) patch.seriesEpisodes = keep(seriesEpisodes)
    if (seasons) patch.seasons = keep(seasons)
    ctx.set(patch)
  }
  const indie = createIndieActions({ m, paintSoon })
  return { loadVirtualSeason, mergedLists, onSeasonLong, reloadEpisodePage, indieAction: indie.action, indiePlayEpisode: indie.playEpisode }
}
