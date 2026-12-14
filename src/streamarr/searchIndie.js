// streamarr-fork: Indiearr results on the Search page. Moved out of src/pages/Search/Search.jsx.
import { fontFor } from '../ui/text.js'
import * as indiearrApi from '../services/indiearrApi.js'
import { searchIndieCandidates } from '../utils/indieMerge.js'

const INDIE_CAP = 24

// An Indiearr candidate's card fields, before Search's finishCard. `shape` is Search's poster shape.
export const indieCardFields = (item, shape) => {
  const title = item.title || ''
  const subtitle = [item.year, item.creator].filter(Boolean).join(' · ') || 'YouTube'
  return {
    key: `i-${item.id}`,
    kind: 'indie',
    w: shape.w,
    imgH: shape.imgH,
    image: item.poster || '',
    placeholder: 'tv',
    title,
    titleFont: fontFor(title, 'bold'),
    subtitle,
    subtitleFont: fontFor(subtitle),
    raw: item,
  }
}

// Indiearr has no search endpoint; filter its ranked catalogue client-side
// (cached 10 min in indiearrApi). Followed series come back via Jellyfin.
export const searchIndie = async (q) => {
  const candidates = await indiearrApi.discover(2500)
  return searchIndieCandidates(candidates, q, INDIE_CAP)
}
