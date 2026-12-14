// The Streamarr stream-options sheet, laid out as draw lists like SeerrDialogLayout.js.
// It lives apart because none of that file's dialogs fit: the list needs a per-row "Best" badge
// on the auto-pick, a loading state, and a Play best button, which pickerDialog has none of.
// The panel chrome, draw list and button shapes below mirror SeerrDialogLayout.js (coreDialog
// isn't exported, so the small pieces it needs are repeated here rather than reaching into it).
import $L from '../../../services/i18n.js'
import { cssShift, textWidth as faceWidth, uiFont } from '../../text.js'
import { roboto, robotoShift, robotoWidth } from '../shell/MessageMarkdown.js'
import { alphaHex } from '../../themeColor.js'
import { relativeLuminance } from '../../../theme/themeSpec.js'
import { coreAlert, moveFocus, wrapText } from './SeerrDialogLayout.js'

export { coreAlert, moveFocus, wrapText }

// Only the dialog titles take the theme's face. The rest stays in Roboto on every theme. Node's
// checks have no canvas to measure Roboto, so they use text.js's widths.
const textWidth = (t, size, weight) => (typeof document === 'undefined' ? faceWidth(t, size, weight) : robotoWidth(t, size, weight))

const DP = 1.66957
const dp = (n) => n * DP
const SCREEN_W = 1920
const SCREEN_H = 1080
const PANEL_W = dp(440)
// The scrim's 24dp padding caps a panel's height, and the body scrolls inside what's left.
const PANEL_MAX_H = SCREEN_H - 2 * dp(24)

// Black or white, whichever reads on fill (a #rrggbb or #rrggbbaa color). White on the default
// cyan accent is only 2.9:1, which is why the Best chip and Play best were hard to read.
const readableInk = (fill) => (relativeLuminance(String(fill || '#000000').slice(0, 7)) > 0.179 ? '#000000ff' : '#ffffffff')

const white = (a) => `#ffffff${alphaHex(a)}`
const rgbOf = (lc) => String(lc || '#1a1a1aff').slice(0, 7)

// A builder for one layer's draw lists. The bodies take the theme's colors from it (d.t).
const drawList = (t) => {
  const out = { rects: [], glows: [], icons: [], imgs: [], texts: [], spaced: [], spinners: [], focusables: [], accent: t.accent, t }
  let n = 0
  out.rect = (x, y, w, h, r, color, bw, bc) => out.rects.push({ k: `r${n++}`, x, y, w, h, r: r || 0, color, bw: bw || 0, bc: bc || '#00000000' })
  out.icon = (x, y, size, name, color) => out.icons.push({ k: `i${n++}`, x, y, w: size, h: size, src: `icons/${name}.webp`, color })
  out.image = (x, y, w, h, r, src) => out.imgs.push({ k: `m${n++}`, x, y, w, h, r, src })
  // A text line whose CSS line box starts at top.
  out.text = (x, top, t, size, weight, color, lh, extra = {}) => {
    const str = String(t == null ? '' : t)
    const spec = { k: `t${n++}`, x, y: top + (extra.title ? cssShift(size) : robotoShift(size)), t: str, size, font: extra.title ? uiFont(weight) : roboto(weight, str), color, lh, maxw: extra.maxw || 0, ls: extra.ls || 0 }
    ;(spec.ls ? out.spaced : out.texts).push(spec)
  }
  out.focus = (id, row, x, y, w, h) => out.focusables.push({ id, row, x, y, w, h })
  return out
}

// The dialog panel around a body, centered on the screen. body(d, x, y, w, focusId) draws from
// the body's top left at the body's width and returns its height. A body taller than the panel
// may grow scrolls by `scroll`, and with clipBody it's drawn into its own lists (`body`) for the
// caller to clip to `clip`.
const coreDialog = ({ t, title, focusId, body, bodyInset = 0, scroll = 0, clipBody = false }) => {
  const d = drawList(t)
  const inner = PANEL_W - 2
  const titleH = dp(20) * 1.17 + dp(12)
  // Measure first, then place at the vertical center.
  const probe = drawList(t)
  const bodyH = body(probe, 0, 0, inner - 2 * bodyInset, focusId)
  const chrome = 1 + dp(20) + titleH + dp(1) + dp(8) + dp(20) + 1
  const h = Math.min(PANEL_MAX_H, chrome + bodyH)
  const viewH = h - chrome
  const x = (SCREEN_W - PANEL_W) / 2
  const y = Math.max(dp(24), (SCREEN_H - h) / 2)
  d.rect(0, 0, SCREEN_W, SCREEN_H, 0, '#0000008a')
  // 8-bit Hero's panels are square with a 3px edge in its surface variant.
  if (t.isPixel) d.rect(x, y, PANEL_W, h, 0, `${rgbOf(t.surface)}ff`, 3, t.surfaceVariant)
  else d.rect(x, y, PANEL_W, h, dp(20), `${rgbOf(t.surface)}ff`, 1, t.isGlass ? white(0.2) : t.os(0.12))
  d.text(x + 1 + dp(24), y + 1 + dp(20), title, dp(20), 'bold', t.onSurface, dp(20) * 1.17, { title: true })
  const divY = y + 1 + dp(20) + titleH
  d.rect(x + 1, divY, inner, dp(1), 0, t.os(0.08))
  const bodyTop = divY + dp(1) + dp(8)
  const top = Math.max(0, Math.min(scroll, bodyH - viewH))
  const bd = clipBody ? drawList(t) : d
  // The real pass gets the visible window { top, viewH }: the body draws only what overlaps
  // it. The measure pass above gets no window and draws nothing, so measuring a hundreds-long
  // list is arithmetic, not layout.
  body(bd, x + 1 + bodyInset, bodyTop - top, inner - 2 * bodyInset, focusId, { top, viewH })
  if (clipBody) d.focusables = bd.focusables
  return { ...d, panel: { x, y, w: PANEL_W, h }, body: clipBody ? bd : null, clip: { x: x + 1, y: bodyTop, w: inner, h: viewH }, bodyTop, bodyH, viewH, scroll: top }
}

const ROW_TEXT = dp(14)
const ROW_LH = ROW_TEXT * 1.43
const ROW_LS = dp(0.25)

// A note in the body's own text, wrapped, with its 12dp under it. Its height is pure
// arithmetic on the wrapped lines, so the sheet can measure without drawing.
const noteHeight = (text, w) => wrapText(text, ROW_TEXT, 'regular', w, ROW_LS).length * ROW_LH
const note = (d, x, y, w, text) => {
  const lines = wrapText(text, ROW_TEXT, 'regular', w, ROW_LS)
  lines.forEach((line, i) => d.text(x, y + i * ROW_LH, line, ROW_TEXT, 'regular', d.t.os(0.7), ROW_LH, { ls: ROW_LS }))
  return lines.length * ROW_LH
}

// The 36dp arc spinner centered in 16dp of padding. The caller draws and turns it.
const SPINNER_H = dp(36) + 2 * dp(16)
const spinnerBox = (d, x, y, w, draw = true) => {
  if (draw) d.spinners.push({ x: x + w / 2 - dp(18), y: y + dp(16), size: dp(36) })
  return SPINNER_H
}

// A focusable row: an accent-tinted dark fill with an accent hairline when
// focused, and a clear hairline otherwise so nothing moves when focus lands.
// (NOT navFocusFill: it renders near-white in this theme, and the row text
// is light, so a focused row came out white-on-white with invisible text.)
const focusRow = (d, x, y, w, h, on) => {
  d.rect(x, y, w, h, dp(8), on ? d.t.accentA(0.22) : '#00000000', 1, on ? d.t.accent : '#00000000')
}

// A dialog button: a filled block, the primary one in its color, with an accent ring on focus.
// A button with no action stays focusable but grayed. Focus is registered for every button
// whether it is drawn or not; `draw` only gates the visuals.
const BUTTON_H = 2 * dp(14) + dp(15) * 1.43
const dialogButton = (d, { id, row, x, y, w, label, icon, primary, primaryColor, foreground, enabled = true, focusId, draw = true }) => {
  const h = BUTTON_H
  d.focus(id, row, x, y, w, h)
  if (!draw) return h
  let fill = d.t.os(0.1)
  if (primary) fill = enabled ? primaryColor || '#ff8f00' : d.t.os(0.12)
  d.rect(x, y, w, h, dp(10), fill)
  if (focusId === id) d.rect(x, y, w, h, dp(10), '#00000000', 3, d.t.focus)
  const size = dp(15)
  const lw = textWidth(label, size, 'bold') + dp(0.25) * label.length
  const iw = icon ? dp(18) + dp(8) : 0
  const lx = x + (w - lw - iw) / 2
  // A primary button writes in black or white, whichever reads on its fill; the others write in
  // the panel's text color.
  const color = !enabled ? d.t.os(0.38) : foreground || (primary ? readableInk(fill) : d.t.onSurface)
  if (icon) d.icon(lx, y + (h - dp(18)) / 2, dp(18), icon, color)
  d.text(lx + iw, y + dp(14), label, size, 'bold', color, size * 1.43, { ls: dp(0.25) })
  return h
}

// A row of buttons splitting the width with 12dp between.
const buttonRow = (d, { row, x, y, w, buttons, focusId, draw = true }) => {
  const bw = (w - dp(12) * (buttons.length - 1)) / buttons.length
  return Math.max(...buttons.map((b, i) => dialogButton(d, { ...b, row, x: x + i * (bw + dp(12)), y, w: bw, focusId, draw })))
}

// One stream: the composed label across the top ("1080p WEB h264 · 3.26 GB · 96 seeders ·
// ETHEL"), the torrent's own title dimmed below it, and a Best chip on the auto-pick. A picked
// row keeps the accent fill; focus is the nav fill with the accent hairline. A row's height is
// pure arithmetic on whether it has a detail line, so the sheet can measure its whole body
// without laying any row out.
const streamRowHeight = (stream) => {
  const titleLh = dp(15) * 1.43
  const detailLh = dp(12) * 1.43
  return 2 * dp(10) + titleLh + (stream.detail ? dp(2) + detailLh : 0)
}
const streamRow = (d, { id, row, x, y, w, stream, focusId, draw = true }) => {
  const on = focusId === id
  const h = streamRowHeight(stream)
  // Focus is registered for every row, on screen or not: the remote has to be able to walk
  // past the viewport, and scrolling follows focus. Only the visuals are windowed.
  d.focus(id, row, x, y, w, h)
  if (!draw) return h
  const titleLh = dp(15) * 1.43
  const detailLh = dp(12) * 1.43
  const hasDetail = Boolean(stream.detail)
  const chipW = stream.isBest ? dp(52) : 0
  const labelMax = w - 2 * dp(12) - (chipW ? chipW + dp(8) : 0)
  if (stream.isBest) d.rect(x, y, w, h, dp(8), d.t.accentA(0.18), 1, d.t.accentA(0.4))
  else focusRow(d, x, y, w, h, on)
  if (on && stream.isBest) d.rect(x, y, w, h, dp(8), '#00000000', 3, d.t.focus)
  const lx = x + dp(12)
  d.text(lx, y + dp(10), stream.label, dp(15), 'medium', on || stream.isBest ? d.t.onSurface : d.t.os(0.95), titleLh, { ls: ROW_LS, maxw: labelMax })
  if (stream.isBest) {
    const cx = x + w - dp(12) - chipW
    d.rect(cx, y + (h - dp(22)) / 2, chipW, dp(22), dp(11), d.t.accent)
    const bw = textWidth($L('Best'), dp(12), 'bold')
    d.text(cx + (chipW - bw) / 2, y + (h - dp(22)) / 2 + dp(4), $L('Best'), dp(12), 'bold', readableInk(d.t.accent), dp(12) * 1.43)
  }
  if (hasDetail) d.text(lx, y + dp(10) + titleLh + dp(2), stream.detail, dp(12), 'regular', d.t.os(0.72), detailLh, { ls: ROW_LS, maxw: w - 2 * dp(12) })
  return h
}

// The stream-options sheet. s: { title, state ('loading', 'playing', 'list', 'empty' or
// 'raceFailed'), episodeLabel, streams: [{ label, detail, isBest }], canPlayBest, progress (live
// buffering or race stats while 'playing'), status (the line under the spinner while 'playing'),
// racing (Play is racing streams: Choose a stream sits by Cancel), reason (why the race failed),
// bar (0 to 1: how full the start buffer is, or null) }.
//
// The body runs twice per render: once to measure (no view — advance y, draw nothing) and
// once to draw. A series can return hundreds of streams, and laying all of them out twice per
// focus move is what made stepping through the list lag on the TV, like the sheet was reloading.
// The real pass draws only the rows overlapping the viewport (plus overscan); every row still
// registers focus, so the remote walks the whole list and scrolling follows it.
export const streamDialog = ({ t, s, focusId, scroll, clipBody }) => coreDialog({
  t, title: s.title, focusId, scroll, clipBody,
  body: (d, bx, by, bw, f, view) => {
    const x = bx + dp(24)
    const w = bw - 2 * dp(24)
    let y = by + dp(8)
    let row = 0
    const measuring = view == null
    const top = measuring ? 0 : view.top
    const viewH = measuring ? 0 : view.viewH
    const OVERSCAN = dp(160)
    const onScreen = (offset, h) => offset + h > top - OVERSCAN && offset < top + viewH + OVERSCAN
    const drawNote = (text) => {
      const h = noteHeight(text, w)
      if (!measuring && onScreen(y - by, h)) note(d, x, y, w, text)
      y += h
    }
    const drawButtons = (buttons) => {
      const visible = !measuring && onScreen(y - by, BUTTON_H)
      y += buttonRow(d, { row: row++, x, y, w, focusId: f, buttons, draw: visible })
    }
    if (s.episodeLabel) {
      drawNote(s.episodeLabel)
      y += dp(8)
    }
    if (s.state === 'loading') {
      y += spinnerBox(d, x, y, w, !measuring && onScreen(y - by, SPINNER_H))
      drawNote($L('Finding streams…'))
      y += dp(20)
      drawButtons([{ id: 'cancel', label: $L('Cancel') }])
    } else if (s.state === 'playing') {
      y += spinnerBox(d, x, y, w, !measuring && onScreen(y - by, SPINNER_H))
      drawNote(s.status || $L('Starting stream…'))
      // How full the start buffer is (the leading stream while racing).
      if (s.bar != null) {
        y += dp(8)
        if (!measuring && onScreen(y - by, dp(6))) {
          d.rect(x, y, w, dp(6), dp(3), white(0.15))
          if (s.bar > 0) d.rect(x, y, Math.max(dp(6), w * Math.min(1, s.bar)), dp(6), dp(3), t.accent)
        }
        y += dp(6) + dp(4)
      }
      if (s.progress) String(s.progress).split('\n').forEach((line) => drawNote(line))
      y += dp(20)
      drawButtons(s.racing
        ? [{ id: 'cancel', label: $L('Cancel') }, { id: 'chooseStream', label: $L('Choose a stream') }]
        : [{ id: 'cancel', label: $L('Cancel') }])
    } else if (s.state === 'raceFailed') {
      drawNote(s.reason || $L('Streamarr could not start this stream.'))
      y += dp(20)
      drawButtons([
        { id: 'chooseStream', label: $L('Choose a stream'), primary: true, primaryColor: t.accent },
        { id: 'raceAgain', label: $L('Try again') },
        { id: 'close', label: $L('Close') },
      ])
    } else if (s.state === 'empty') {
      drawNote($L('No streams found for this episode.'))
      y += dp(20)
      drawButtons([{ id: 'close', label: $L('Close') }])
    } else {
      s.streams.forEach((stream, i) => {
        if (i) y += dp(8)
        const h = streamRowHeight(stream)
        y += streamRow(d, { id: `stream:${i}`, row: row++, x, y, w, stream, focusId: f, draw: !measuring && onScreen(y - by, h) })
      })
      y += dp(20)
      drawButtons([
        { id: 'cancel', label: $L('Cancel') },
        { id: 'playBest', label: $L('Play best'), primary: true, primaryColor: t.accent, enabled: s.canPlayBest },
      ])
    }
    return y + dp(20) - by
  },
})
