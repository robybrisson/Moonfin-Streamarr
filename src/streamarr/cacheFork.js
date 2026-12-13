// streamarr-fork: card fields the browse cache keeps for the fork's rows (Indiearr cards, the
// YouTube network tile, white logos and tile art), spread into browseCache's stripItemForCache.
export const forkCachedFields = (item) => ({
  _indiearr: item._indiearr,
  _indieCandidate: item._indieCandidate,
  _indieNetwork: item._indieNetwork,
  _externalLogoUrl: item._externalLogoUrl,
  _externalTileUrl: item._externalTileUrl,
})
