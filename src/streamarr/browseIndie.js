// streamarr-fork: the Seerr Browse grid's Indiearr mode (kind 'indie'), opened by the
// YouTube Networks tile. Moved out of src/pages/Seerr/Browse.jsx.
import $L from '../services/i18n.js'
import * as indiearrApi from '../services/indiearrApi.js'
import { sortIndieCandidates } from '../utils/indieMerge.js'
import { MEDIA_STATUS } from '../utils/seerrStatus.js'
import { matchesBrowseFilters } from '../pages/Seerr/browseGrid.js'

// Streamarr fork: the YouTube Networks tile opens this same grid (kind 'indie') on Indiearr's
// ranked catalogue, so YouTube looks like every other network. Indiearr has no Seerr sort or
// filters, so it drops the Sort & Filter tool, and its chips say what Add to library did.
export const INDIE_TOOLS = ['home', 'settings']
export const INDIE_FILTERS = [
  { key: 'all', label: () => $L('All') },
  { key: 'available', label: () => $L('In Library') },
  { key: 'notadded', label: () => $L('Not added') },
]
// A candidate as a Seerr-shaped entry: followed reads as available, so the card and the focused
// line show the same status pill a library title gets.
export const indieEntry = (c) => ({
  id: c.id,
  name: c.title || '',
  firstAirDate: c.year ? `${c.year}-01-01` : '',
  voteAverage: 0,
  mediaType: 'tv',
  mediaInfo: c.followed ? { status: MEDIA_STATUS.AVAILABLE } : null,
  indiePoster: c.poster || '',
  indieLine: [c.year ? String(c.year) : '', c.episode_count ? `${c.episode_count} ${$L('episodes')}` : '', c.followed ? $L('In Library') : '']
    .filter(Boolean)
    .join('  '),
  candidate: c,
})
// Indiearr's ranked catalogue as grid entries, filtered by Browse's status chip and letter.
export const fetchIndieMatches = async (st, my) => {
  const candidates = sortIndieCandidates(await indiearrApi.discover(200).catch(() => []), true)
  my.indieTotal = candidates.length
  const matches = candidates.map(indieEntry).filter((entry) => {
    if (st.statusFilter === 'notadded') return !entry.mediaInfo && matchesBrowseFilters(entry, 'all', st.letter)
    return matchesBrowseFilters(entry, st.statusFilter, st.letter)
  })
  return { matches, totalPages: 1 }
}
