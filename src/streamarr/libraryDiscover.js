// streamarr-fork: the Library page's "Discover more movies/series" row — Seerr's trending
// titles below the owned grid. Moved verbatim out of Library.jsx (and favoriteTabs.js);
// Library.jsx calls into it from marked hooks.
import $L from '../services/i18n.js'
import { trendingMovies, trendingTv } from '../services/seerrApi.js'
import { checkSeerr } from '../state/seerr.js'
import { router } from '../app/router.js'
import { toCard } from '../ui/models.js'
import { getActiveParentalFilter } from '../services/parentalControls'
import { withoutBlockedOrUnrated } from '../utils/parentalFilter'
import { filterDiscoverItems } from '../pages/Seerr/seerrModels'
import { normalizeMediaItem } from '../utils/seerrHomeRows'

// Library store fields; spread into Library's store.
export const LIBRARY_DISCOVER_STATE = { discoverOpen: false }
// Library `my` fields; spread into Library's `my`.
export const libraryDiscoverVars = () => ({ discoverResults: null, discoverReturn: null })

const tmdbIdOf = (item) => {
  const ids = item?.ProviderIds || {}
  const id = ids.Tmdb ?? ids.tmdb ?? ids.TMDB
  return id == null ? null : String(id)
}

// The Discover section's cards: Seerr's trending titles, without the ones the library already
// holds (Seerr's status says so, and `owned` is the library's loaded titles, so a title the
// server holds but Seerr doesn't know about stays out too), adult titles, or titles a parental
// filter blocks. Normalized the way the Home rows do it, so the cards open the same details page.
export const discoverCardsOf = (items, owned) => {
  const held = new Set((owned || []).map((item) => `${item.Type}:${tmdbIdOf(item)}`))
  const cards = filterDiscoverItems(items || [])
    .map(normalizeMediaItem)
    .filter((card) => !held.has(`${card.Type}:${card._seerrRaw?.mediaId}`))
  return withoutBlockedOrUnrated(cards, getActiveParentalFilter())
}

// Rows the owned library holds (anything but the Discover row).
export const ownedRows = (rows) => rows.some((r) => !r.isDiscoverRow)

export function createLibraryDiscover({ st, my, redraw, later, refocus, focusZone, getGrid, rowScroll, focusedTitle }) {
  // Seerr's trending titles for the Discover row. The row is built in redraw() from what this
  // read, so a slow read never holds up the owned grid.
  const loadDiscover = (kind) => {
    checkSeerr()
      .then((seerr) => {
        if (!(seerr && seerr.enabled && seerr.authenticated)) return null
        return kind === 'movies' ? trendingMovies(1) : trendingTv(1)
      })
      .then((body) => {
        const results = (body && body.results) || []
        if (!results.length) return
        my.discoverResults = results
        redraw()
      })
      .catch(() => {})
  }
  // Seerr's trending titles for the Discover row below the owned titles, movies or series by
  // the library's kind. A Seerr that can't be reached leaves the row out silently.
  const onOpen = () => {
    if ((my.ct === 'movies' || my.ct === 'tvshows') && !my.filterMode) loadDiscover(my.ct)
  }
  // The Discover row below the owned titles: its own labeled section, never mixed into the grid.
  // Only the plain Movies / TV Shows grids get one — no folder view, genre or studio filter,
  // music view or merged library — and it stays out until Seerr has answered.
  const discoverRow = () => {
    const f = my.f
    if (!f || !(f.isMovie || f.isSeries) || f.isFolderView || my.filterMode || f.music || my.merged) return null
    const cards = discoverCardsOf(my.discoverResults, my.items)
    if (!cards.length) return null
    return {
      key: 'discover',
      title: f.isMovie ? $L('Discover more movies') : $L('Discover more series'),
      type: 'poster',
      items: cards.map((it, i) => toCard(it, 'poster', i)),
      isDiscoverRow: true,
    }
  }
  // Back to the owned grid from the Discover row, on the card it was left on. The grid remounts
  // once the row lets go of the screen, so the return waits a tick for it.
  const exitDiscover = () => {
    if (!st.cards.length) return false
    st.discoverOpen = false
    st.rowsY = 0
    my.zone = 'grid'
    my.refocus = my.discoverReturn || null
    my.discoverReturn = null
    later(() => {
      refocus()
      if (getGrid()) focusZone()
    }, 0)
    return true
  }
  // Up/Back on the Discover row return to the owned grid it sits below. Answers true when handled.
  const leaveRow = (row) => !!(row && row.isDiscoverRow && st.cards.length) && (exitDiscover() || true)
  // Down off the last line of a fully loaded grid drops into the Discover row below it. While
  // the library still has pages to load, Down stays on the grid and pulls the next page in.
  const enterFromGrid = () => {
    const at = st.groupRows.findIndex((r) => r.isDiscoverRow)
    if (at >= 0 && my.total > 0 && my.fetched >= my.total) {
      my.discoverReturn = focusedTitle()
      my.zone = 'rows'
      my.rowFocus = at
      st.rowsY = rowScroll(at)
      st.discoverOpen = true
      focusZone()
    }
  }
  // A Discover card opens the title's Seerr page, or the library title itself when owned.
  // Answers true when handled.
  const openCard = (it) => {
    if (!it._seerr) return false
    const raw = it._seerrRaw || {}
    if (it._seerrLibraryId) router.to(`/details/${it._seerrLibraryId}`)
    else router.to(`/seerr/item/${raw.mediaType || it._seerrMediaType}/${raw.mediaId}`)
    return true
  }
  return { onOpen, discoverRow, exitDiscover, leaveRow, enterFromGrid, openCard }
}
