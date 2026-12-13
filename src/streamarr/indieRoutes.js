// streamarr-fork: where Home's Indiearr cards go — the YouTube Networks tile opens the shared
// Seerr browse grid on Indiearr's catalogue, an Indiearr title opens its own page.
import { router } from '../app/router.js'

// Answers true when the card was an Indiearr one and is opening.
export const openIndieCard = (it) => {
  if (it._indieNetwork) router.to('/seerr/browse/indie/tv/youtube', { name: 'YouTube' })
  else if (it._indiearr) router.to(`/indie/item/${encodeURIComponent(it._indieCandidate.id)}`, { candidate: it._indieCandidate })
  else return false
  return true
}
