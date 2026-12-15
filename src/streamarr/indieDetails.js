// streamarr-fork: an Indiearr (YouTube) title on the stock Details page.
//
// An Indiearr series opens at /seerr/item/indie/:id and is shown the way a title only Seerr knows
// is shown: the record and the Seerr overlay are built here from Indiearr's candidate and episode
// list instead of Seerr's payload, so Details draws its own poster, metadata, action row, Season N
// tabs, episode cards and season menu. Only the parts that act differ: Play and Add to library go to
// Indiearr, an episode card downloads and plays that episode, and a watched mark on an episode
// Indiearr already downloaded is mirrored to Jellyfin.
//
// The title's key is "indie-<id>", which is also what the synced virtualWatched map keeps its marks
// under, the same key the Roku client uses.
import $L from '../services/i18n.js'
import * as indiearrApi from '../services/indiearrApi.js'
import { api } from '../services/jellyfinApi.js'
import { router } from '../app/router.js'
import { toast } from '../state/store.js'
import { buildSeerrDetailItem } from '../utils/seerrDetailItem.js'

// Candidates the browse grid, search and Home handed over, so the page opens without asking again.
const candidates = new Map()
// Indiearr's episodes per title, keyed by season then episode, for Play and the watched mirror.
const episodesByTitle = new Map()

// The open page's Play, for the season menu's Play entry (DetailModals has no page to call).
let pagePlay = null
export const playIndieFromMenu = (item) => Boolean(pagePlay && pagePlay(item))

const keyOf = (id) => `indie-${id}`
export const isIndieKey = (key) => typeof key === 'string' && key.indexOf('indie-') === 0
export const isIndieItem = (item) => Boolean(item && isIndieKey(item._seerrMediaId))

// Opens a candidate on Details.
export const openIndieTitle = (candidate) => {
  if (!candidate || candidate.id == null) return
  candidates.set(String(candidate.id), candidate)
  router.to(`/seerr/item/indie/${encodeURIComponent(candidate.id)}`, { candidate })
}

const formatViews = (n) => {
  const v = Number(n)
  if (!v || v < 1000) return ''
  if (v >= 1e6) return `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M ${$L('views')}`
  return `${Math.round(v / 1e3)}K ${$L('views')}`
}

const findCandidate = async (id) => {
  if (candidates.has(String(id))) return candidates.get(String(id))
  const all = await indiearrApi.discover(200).catch(() => [])
  const found = (all || []).find((c) => String(c.id) === String(id)) || null
  if (found) candidates.set(String(id), found)
  return found
}

// The record Details shows for /seerr/item/indie/:id: the candidate as a series item, with
// Indiearr's episodes kept for the overlay. One Indiearr can't find shows as blocked.
export const loadIndieRecord = async (id) => {
  const candidate = await findCandidate(id)
  if (!candidate) return { blocked: true }
  const got = await indiearrApi.episodes(candidate.id).catch(() => null)
  const list = got && Array.isArray(got.seasons) ? got.seasons.flatMap((s) => s.episodes || []) : []
  const bySeason = new Map()
  list.forEach((ep) => {
    const season = Number(ep.season) || 1
    const number = Number(ep.episode)
    if (!(number > 0)) return
    if (!bySeason.has(season)) bySeason.set(season, new Map())
    bySeason.get(season).set(number, ep)
  })
  const key = keyOf(candidate.id)
  episodesByTitle.set(key, { candidate, bySeason })

  const tagline = [candidate.creator, formatViews(candidate.popularity), 'YouTube'].filter(Boolean).join('  ·  ')
  const details = {
    id: key,
    name: candidate.title || '',
    overview: candidate.plot || '',
    genres: (candidate.genres || []).map((name) => ({ name })),
    firstAirDate: candidate.year ? `${candidate.year}-01-01` : '',
    numberOfSeasons: bySeason.size,
    tagline,
  }
  const item = buildSeerrDetailItem(details, 'tv')
  return {
    item: {
      ...item,
      Id: `indie-series-${candidate.id}`,
      // No TMDB id: Seerr, reviews and ratings have nothing to look up.
      ProviderIds: {},
      _externalPosterUrl: candidate.poster || null,
      _externalBackdropUrl: candidate.poster || null,
      _seerrMediaId: key,
      _seerrMediaType: 'tv',
    },
  }
}

// Indiearr's episodes in the shape Seerr's season payload has, which detailsStreamarr draws.
const seasonsOf = (key) => {
  const entry = episodesByTitle.get(key)
  const seasons = []
  const indieSeasons = {}
  if (!entry) return { seasons, indieSeasons }
  ;[...entry.bySeason.keys()].sort((a, b) => a - b).forEach((n) => {
    const eps = [...entry.bySeason.get(n).values()].sort((a, b) => a.episode - b.episode)
    seasons.push({ seasonNumber: n, name: `${$L('Season')} ${n}`, episodeCount: eps.length })
    indieSeasons[n] = eps.map((ep) => ({
      episodeNumber: Number(ep.episode),
      name: ep.title || '',
      overview: ep.downloaded ? $L('In Library') : '',
      runtime: ep.duration_seconds > 0 ? Math.round(ep.duration_seconds / 60) : 0,
      stillPath: ep.thumbnail || '',
    }))
  })
  return { seasons, indieSeasons }
}

const requestFields = (followed) => ({
  offersRequest: true,
  showsRequest: true,
  requestLabel: followed ? $L('In Library') : $L('Add to Library'),
  requestIcon: followed ? 'm_check' : 'request',
  requestActive: followed,
  indieFollowed: followed,
})

// The Seerr overlay Details reads, for an Indiearr title: the Play pill and Add to library, the
// seasons for the tabs, and nothing of Seerr's own.
// `idle` is seerr.js's idle overlay, passed in so this file doesn't import the page back.
export const indieOverlay = (item, idle) => {
  const key = item._seerrMediaId
  const entry = episodesByTitle.get(key)
  const { seasons, indieSeasons } = seasonsOf(key)
  return {
    ...idle,
    isActive: true,
    indie: true,
    displayName: 'YouTube',
    mediaType: 'tv',
    mediaId: key,
    details: { id: key, seasons, numberOfSeasons: seasons.length, indieSeasons },
    showsStreamPlay: true,
    showsWatchlist: false,
    ...requestFields(Boolean(entry && entry.candidate.followed)),
  }
}

// The library copy of an Indiearr episode. Jellyfin's search matches names, and an episode
// keeps its YouTube title, so search finds the series only: its episodes are listed by series.
// `ep` null takes the series' first episode.
const findInLibrary = async (title, ep) => {
  const found = await api.search(title, 20, 'Series').catch(() => null)
  const series = ((found && found.Items) || []).find((it) => it.Type === 'Series' && it.Name === title)
  if (!series) return { series: null, episode: null }
  const got = await api.getItems({ ParentId: series.Id, Recursive: true, IncludeItemTypes: 'Episode',
    SortBy: 'ParentIndexNumber,IndexNumber', SortOrder: 'Ascending' }).catch(() => null)
  const items = (got && got.Items) || []
  const episode = ep
    ? items.find((it) => it.ParentIndexNumber === ep.season && it.IndexNumber === ep.episode)
    : items[0]
  return { series, episode: episode || null }
}

const LIBRARY_ATTEMPTS = 25 // 3 s apart: about 75 s

// The Details page's Indiearr actions. `m` is the page's model, `paintSoon` redraws it.
export const createIndieActions = ({ m, paintSoon }) => {
  let busy = false
  const isIndie = () => Boolean(m.seerr && m.seerr.indie)
  const entry = () => episodesByTitle.get(m.seerr && m.seerr.mediaId)

  const markFollowed = () => {
    const e = entry()
    if (e) e.candidate = { ...e.candidate, followed: true }
    if (m.seerr) m.seerr = { ...m.seerr, ...requestFields(true) }
    paintSoon()
  }

  const follow = async () => {
    const e = entry()
    if (!e || busy || (m.seerr && m.seerr.indieFollowed)) return
    busy = true
    toast($L('Adding to library…'))
    const got = await indiearrApi.follow(e.candidate.id).catch(() => null)
    busy = false
    if (!got) return toast($L('Indiearr unavailable'))
    markFollowed()
    toast($L('Added to library'))
  }

  // Plays the library copy when Indiearr has downloaded the episode. When it hasn't, Indiearr
  // streams it from YouTube at once and downloads the library copy behind it.
  const play = async (ep) => {
    const e = entry()
    if (!e || busy) return
    busy = true
    toast(ep && ep.title ? `${$L('Starting')} ${ep.title}…` : $L('Starting episode…'))
    // The viewer may leave the page while Indiearr answers: nothing opens over where they went.
    const page = router.state.path
    const got = await indiearrApi.play(e.candidate.id, ep && ep.season, ep && ep.episode, { stream: true }).catch(() => null)
    if (!got) {
      busy = false
      return toast($L('Indiearr unavailable'))
    }
    markFollowed()
    if (got.stream_url) {
      busy = false
      if (router.state.path !== page) return
      return router.to('/player/streamarr', {
        streamarr: {
          url: got.stream_url,
          jobId: null,
          title: got.title || (ep && ep.title) || e.candidate.title,
          seriesName: e.candidate.title,
          season: got.season != null ? Number(got.season) : ep && ep.season,
          episode: got.episode_number != null ? Number(got.episode_number) : ep && ep.episode,
          mediaType: 'tv',
          durationSeconds: (ep && ep.durationSeconds) || null,
          source: 'indiearr',
        },
      })
    }
    // Play with no episode: Indiearr picked one, look for that one.
    const want = ep || (got.season != null && got.episode_number != null
      ? { season: Number(got.season), episode: Number(got.episode_number) } : null)
    // Indiearr asks Jellyfin to scan once the download is in; a scan of the libraries can
    // take most of a minute.
    for (let attempt = 0; attempt < LIBRARY_ATTEMPTS; attempt++) {
      const { series, episode } = await findInLibrary(e.candidate.title, want)
      // The viewer left the page while it downloaded: nothing opens over where they went.
      if (router.state.path !== page) { busy = false; return }
      if (episode) { busy = false; return router.to(`/player/${episode.Id}`) }
      if (series && attempt === LIBRARY_ATTEMPTS - 1) { busy = false; return router.to(`/details/${series.Id}`) }
      await new Promise((r) => setTimeout(r, 3000))
    }
    busy = false
    toast($L('Added to library'))
  }

  // A button on an Indiearr title. Answers true when the page is an Indiearr one.
  const action = (id) => {
    if (!isIndie()) return false
    if (id === 'seerrPlay') play(null)
    else if (id === 'seerrRequest') follow()
    return id.indexOf('seerr') === 0
  }

  // OK on an episode card. Answers true when it was an Indiearr episode, now downloading to play.
  const playEpisode = (item) => {
    if (!isIndie() || !item || !item._virtual || item.Type !== 'Episode') return false
    const e = entry()
    const ep = e && e.bySeason.get(item.ParentIndexNumber) && e.bySeason.get(item.ParentIndexNumber).get(item.IndexNumber)
    play(ep || { season: item.ParentIndexNumber, episode: item.IndexNumber, title: item.Name })
    return true
  }

  pagePlay = playEpisode
  return { action, playEpisode }
}

// A watched mark on an Indiearr episode or season goes to the synced map like any virtual one;
// where Indiearr already downloaded it, the library copy is marked too, so Jellyfin and the other
// clients agree. Fire and forget: the map is the page's truth.
export const mirrorIndieWatched = async (item, watched) => {
  const e = item && episodesByTitle.get(item._tmdbId)
  if (!e) return
  const season = item.Type === 'Season' ? item.IndexNumber : item.ParentIndexNumber
  const eps = e.bySeason.get(season)
  if (!eps) return
  const wanted = item.Type === 'Season' ? [...eps.values()] : [eps.get(item.IndexNumber)].filter(Boolean)
  for (const ep of wanted.filter((x) => x.downloaded)) {
    const { episode } = await findInLibrary(e.candidate.title, ep).catch(() => ({}))
    if (episode) await api.setWatched(episode.Id, watched).catch(() => {})
  }
}
