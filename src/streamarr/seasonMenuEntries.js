// streamarr-fork: the item menu's season entries and a virtual (Seerr-only) season/episode's
// menu, for src/ui/components/modals/itemMenuActions.js. Only i18n, so its checks run in node.
import $L from '../services/i18n.js'

// Menu entries (src/ui/components/modals/itemMenuActions.js).
export const selectSeasonAction = () => ({ id: 'selectSeason', icon: 'series', label: $L('Select Season') })
export const watchedBulkAction = (number) => ({ id: 'watchedBulk', icon: 'menu_visibility', label: $L('Mark Seasons up to {number} as Watched').replace('{number}', number) })
// A virtual (Seerr-only) season or episode's whole menu.
export const virtualItemMenu = (item, { selectSeason, bulkSeasons, bulkSeasonNumber }) => {
  const type = item.Type
  const played = Boolean((item.UserData || {}).Played)
  const out = []
  if (type === 'Episode' && item._indie) out.push({ id: 'indiePlay', icon: 'play', label: $L('Play') })
  if (type === 'Season' && selectSeason) out.push(selectSeasonAction())
  out.push({ id: 'watched', icon: played ? 'menu_visibilityOff' : 'menu_visibility', label: played ? $L('Mark as Unwatched') : $L('Mark as Watched') })
  if (type === 'Season' && bulkSeasons && bulkSeasons.length > 1) out.push(watchedBulkAction(bulkSeasonNumber))
  return out
}

