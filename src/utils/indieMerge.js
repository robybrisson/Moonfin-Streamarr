// Indiearr candidates merged into Seerr Discover rows by metadata — no
// separate Indiearr section. Pure functions, checked in indieMerge.check.mjs.
//
// Merge rule: a row keeps its Seerr titles in their order; indie candidates
// (already quality-ranked by Indiearr) interleave at a steady stride so they
// hold at most one third of the row, never displacing the row's first title.
// Non-English/French candidates are demoted behind English/French/unknown
// ones. Followed candidates are excluded — they are library titles already
// and surface through Continue Watching / Next Up / Recently Added.

import { foldForSearch } from './accentFolding.js'

const NON_LATIN = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\u0400-\u04ff\u0590-\u05ff\u0600-\u06ff\u0900-\u097f\u0e00-\u0e7f]/

export const indieLanguageRank = (candidate) => {
  const lang = String((candidate && candidate.language) || '').toLowerCase().slice(0, 2)
  if (lang === 'en' || lang === 'fr') return 0
  if (lang) return 2
  // No language field: a non-Latin title is a strong non-EN/FR signal.
  return NON_LATIN.test(String((candidate && candidate.title) || '')) ? 2 : 1
}

// includeFollowed is for the YouTube catalogue page only, where followed
// titles stay visible with an In Library badge; merge/search exclude them.
export const sortIndieCandidates = (candidates, includeFollowed = false) =>
  (candidates || [])
    .filter((c) => c && c.id != null && c.title && (includeFollowed || !c.followed))
    .map((c, i) => ({ c, i, rank: indieLanguageRank(c), score: Number(c.rating) || 0 }))
    .sort((a, b) => a.rank - b.rank || b.score - a.score || a.i - b.i)
    .map((x) => x.c)

// A candidate as a Home card item, shaped like a Seerr media item so the
// existing card/backdrop rendering draws it without special cases.
export const indieCardItem = (candidate) => ({
  Id: `indiearr-${candidate.id}`,
  Name: candidate.title,
  Type: 'Series',
  ProductionYear: candidate.year || undefined,
  Overview: candidate.plot || '',
  Genres: candidate.genres || [],
  CommunityRating: candidate.rating != null ? Math.round(candidate.rating) / 10 : undefined,
  Popularity: candidate.popularity,
  _externalPosterUrl: candidate.poster || null,
  _externalBackdropUrl: candidate.poster || null,
  _indiearr: true,
  _indieCandidate: candidate,
})

// Genre rows on Home are tiles, so genre matching happens here instead:
// candidates whose genres overlap the row's theme rank into media rows.
const genreMatches = (candidate, wanted) => {
  if (!wanted || !wanted.length) return true
  const have = (candidate.genres || []).map((g) => String(g).toLowerCase())
  return wanted.some((w) => have.some((g) => g.indexOf(String(w).toLowerCase()) >= 0))
}

// Interleave indie cards into a Seerr row. `limit` is the row's final size;
// indie share is capped at floor(limit/3). Seerr order is preserved and the
// first slot always stays Seerr.
export const mergeIndieIntoRow = (items, candidates, { limit = 20, genres = null } = {}) => {
  const base = (items || []).slice()
  const pool = sortIndieCandidates(candidates).filter((c) => genreMatches(c, genres))
  if (!pool.length || !base.length) return base.slice(0, limit)
  const indieCount = Math.min(pool.length, Math.floor(limit / 3))
  if (!indieCount) return base.slice(0, limit)
  const seerrCount = Math.min(base.length, limit - indieCount)
  const out = []
  let si = 0
  let ii = 0
  // One indie after every two Seerr titles, starting after the first pair.
  while (out.length < seerrCount + indieCount) {
    for (let k = 0; k < 2 && si < seerrCount && out.length < limit; k++) out.push(base[si++])
    if (ii < indieCount && out.length < limit) out.push(indieCardItem(pool[ii++]))
    if (si >= seerrCount && ii >= indieCount) break
    if (si >= seerrCount) {
      while (ii < indieCount && out.length < limit) out.push(indieCardItem(pool[ii++]))
      break
    }
  }
  return out.slice(0, limit)
}

// The YouTube tile for the Networks row — the one visible Indiearr seam.
export const youtubeNetworkItem = () => ({
  Id: 'indiearr-network-youtube',
  Name: 'YouTube',
  _indieNetwork: true,
  _externalLogoUrl: 'images/youtube-network-tile.png',
})

// Search over the ranked catalogue: every query token must match the
// title, creator or a genre (accent-folded). Exact/prefix title matches
// rank first, then Indiearr rating. Followed series are excluded — they
// are library titles and Jellyfin search already returns them.

export const searchIndieCandidates = (candidates, query, limit = 24) => {
  const q = foldForSearch(String(query || '').trim())
  if (q.length < 2) return []
  const tokens = q.split(/\s+/)
  return (candidates || [])
    .filter((c) => c && c.id != null && c.title && !c.followed)
    .map((c, i) => {
      const title = foldForSearch(c.title)
      const hay = `${title} ${foldForSearch(c.creator || '')} ${foldForSearch((c.genres || []).join(' '))}`
      if (!tokens.every((tok) => hay.indexOf(tok) >= 0)) return null
      const rank = title === q ? 0 : title.indexOf(q) === 0 ? 1 : title.indexOf(q) >= 0 ? 2 : 3
      return { c, i, rank, score: Number(c.rating) || 0 }
    })
    .filter(Boolean)
    .sort((a, b) => a.rank - b.rank || b.score - a.score || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.c)
}
