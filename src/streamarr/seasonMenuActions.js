// streamarr-fork: the item menu's season entries — Select season, Mark watched on a
// virtual (Seerr-only) season/episode, and mark seasons up to here watched in bulk.
// Moved out of src/ui/components/modals/DetailModals.jsx's runMenuAction.
import $L from '../services/i18n.js'
import { api } from '../services/jellyfinApi.js'
import { toast } from '../state/store.js'
import { readVirtualWatched, saveVirtualWatched, withVirtualEpisode, withVirtualSeason } from '../utils/virtualWatched.js'
import { mirrorIndieWatched, playIndieFromMenu } from './indieDetails.js'

// Answers true when it handled the menu action. `p` is DetailModals' props.
export const seasonMenuAction = async (id, item, ud, ctx, p) => {
  if (id === 'selectSeason') { if (ctx.onSelectSeason) ctx.onSelectSeason() }
  else if (id === 'indiePlay') playIndieFromMenu(item)
  else if (id === 'watched') {
    if (item._virtual) {
      const map = readVirtualWatched()
      saveVirtualWatched(item.Type === 'Season'
        ? withVirtualSeason(map, item._tmdbId, item.IndexNumber, !ud.Played)
        : withVirtualEpisode(map, item._tmdbId, item.ParentIndexNumber, item.IndexNumber, !ud.Played))
      mirrorIndieWatched(item, !ud.Played)
    } else await api.setWatched(item.Id, !ud.Played)
    if (p && p.onWatchedBulk) p.onWatchedBulk()
  }
  else if (id === 'watchedBulk') {
    let map = readVirtualWatched()
    for (const season of ctx.bulkSeasons || []) {
      if (season._virtual) map = withVirtualSeason(map, season._tmdbId, season.IndexNumber, true)
      else await api.setWatched(season.Id, true)
    }
    saveVirtualWatched(map)
    toast($L('Marked seasons up to {number} as watched').replace('{number}', ctx.bulkSeasonNumber))
    if (p && p.onWatchedBulk) p.onWatchedBulk()
  }
  else return false
  return true
}
