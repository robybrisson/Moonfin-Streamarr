// streamarr-fork: compact Home/library rows. Pure layout helpers (no imports), used by
// modernCardLayout's callers (cards.js, rowLayout.js, rowPeek.js) so their checks run in node.

// Fork: Home and library rows run one poster step denser than the Seerr pages, which keep the
// user's Card Size. At 1920 wide the Seerr rows and Home rows already share card metrics, so this
// is what actually tightens Home toward Seerr's feel — it does not copy Seerr's layout, and the
// ultrawide count-across (about 18 posters on Roby's monitor) is not the target: at 1920 a
// default row goes from about 7 posters across to about 8, and a row from about 523px tall to
// about 451px.
export const compactPosterSize = (posterSize) =>
  ({ small: 'small', default: 'small', large: 'default', xlarge: 'large', grandparents: 'large' }[posterSize] || 'small')

// The gap between cards on a compact row, down from the 24px placeCards uses.
export const COMPACT_CARD_GAP = 16
