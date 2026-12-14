// streamarr-fork: season-strip scrubbing for the Minimalist Episodes section — the picked
// season loads once focus settles, and OK on a season pill opens the season menu. Moved
// verbatim out of src/pages/Details/minimalist/Episodes.jsx.
export function createSeasonScrub({ m, props, pills, tabs, tabCur, active, barScroll, setBarScroll, barW, barInner, pad, pick, enterRail, getBar }) {
  const LARGE_PAD = pad
  // Scrubbing the season strip only moves focus; the season (and its episode rail, artwork
  // and any virtual-episode fetch) loads once focus settles, so holding Left/Right across
  // many seasons doesn't redraw/fetch every season passed. Down/OK flush at once.
  const cancelPick = () => {
    if (m.pickTimer) clearTimeout(m.pickTimer)
    m.pickTimer = null
    m.pendingPick = null
  }
  const schedulePick = (id) => {
    if (m.pickTimer) clearTimeout(m.pickTimer)
    m.pendingPick = id
    m.pickTimer = setTimeout(() => {
      const pending = m.pendingPick
      m.pickTimer = null
      m.pendingPick = null
      if (pending != null && Number(pending) !== Number(active())) pick(pending)
    }, 500)
  }
  const flushPick = () => {
    if (m.pendingPick == null) return
    const pending = m.pendingPick
    cancelPick()
    if (Number(pending) !== Number(active())) pick(pending)
  }
  const revealPill = () => {
    const p = pills()[tabCur()]
    if (!p) return
    let s = barScroll()
    if (p.x - LARGE_PAD < s) s = p.x - LARGE_PAD
    else if (p.x + p.w + LARGE_PAD > s + barW()) s = p.x + p.w + LARGE_PAD - barW()
    setBarScroll(Math.max(0, Math.min(s, barInner() - barW())))
  }

  // The season pill under focus: the large strip picks as it moves, the small bar only on OK,
  // so its focused tab can differ from the open season.
  const focusedSeason = () => {
    if (props.large) return Number((tabs()[tabCur()] || {}).id ?? active())
    const bar = getBar()
    const tab = bar && bar.current && bar.current()
    return Number(tab ? tab.id : active())
  }
  // A plain OK on a season pill opens the season menu at once. IR remotes (Sofabaton) may
  // send repeats/a quick release instead of a clean keydown-hold, so a hold-only menu is
  // unreachable there; the menu's first entry selects the season, so short OK loses nothing.
  const openSeasonMenu = () => {
    if (!props.onSeasonLong) return false
    cancelPick()
    const n = focusedSeason()
    props.onSeasonLong(n, () => { pick(String(n)); enterRail() })
    return true
  }

  return { cancelPick, schedulePick, flushPick, revealPill, focusedSeason, openSeasonMenu }
}
