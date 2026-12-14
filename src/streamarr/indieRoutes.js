// streamarr-fork: where Home's Indiearr cards go — the YouTube Networks tile opens the shared
// Seerr browse grid on Indiearr's catalogue, an Indiearr title opens on Details.
import { router } from '../app/router.js'
import { openIndieTitle } from './indieDetails.js'

// Answers true when the card was an Indiearr one and is opening.
export const openIndieCard = (it) => {
  if (it._indieNetwork) router.to('/seerr/browse/indie/tv/youtube', { name: 'YouTube' })
  else if (it._indiearr) openIndieTitle(it._indieCandidate)
  else return false
  return true
}
