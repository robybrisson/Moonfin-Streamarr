import $L from '../../../services/i18n.js'
import { Show, createSignal, onCleanup } from 'solid-js'
import * as streamarrApi from '../../../services/streamarrApi.js'
import { theme } from '../../theme.js'
import { toast } from '../../../state/store.js'
import { focusScrollFor } from '../../../pages/Seerr/browseGrid.js'
import { coreAlert, moveFocus, streamDialog } from '../seerr/StreamarrDialogLayout.js'
import { Glows, Icons, Imgs, Rects, Texts, oneLine } from './draw.jsx'
import { router } from '../../../app/router.js'

// The Streamarr stream-options sheet on a details page: it picks the episode (the next missing
// monitored one for a series, S01E01 when nothing says otherwise) and at once asks Streamarr to
// play with no stream chosen, which races the best few releases as the indexers answer and keeps
// the fastest (the sheet shows each one live). Choose a stream opens the list instead: Streamarr's
// streams with the auto-pick badged, and plays the chosen one — a library file through the normal player
// route, or a stream through /player/streamarr with the ranked list along for Try next stream.
// It opens on mount from its props: `seerr` (the page's Seerr overlay), `item`. It calls
// onStreamarrRefresh() after playback starts, and onStreamarrClose() when it's done. A Streamarr
// that can't be reached shows "Streamarr unavailable" and never crashes the details page.
const NONE = []
const EMPTY = { rects: NONE, glows: NONE, icons: NONE, texts: NONE, spaced: NONE }
const NO_CLIP = { x: 0, y: 0, w: 0, h: 0 }

const pad2 = (n) => String(n).padStart(2, '0')

export default function StreamarrSheets(props) {
  const [base, setBase] = createSignal(EMPTY)
  const [body, setBody] = createSignal(null)
  const [clip, setClip] = createSignal(NO_CLIP)
  const [spin, setSpin] = createSignal(null)
  const overlay = props.seerr || {}
  const item = props.item || {}
  const S = { dialog: null, busy: false, layout: { focusables: [] } }
  let root
  let alive = true
  onCleanup(() => (alive = false))
  const isTv = () => overlay.mediaType === 'tv'
  const details = overlay.details || {}
  const media = details.mediaInfo || {}
  const externalIds = details.externalIds || {}
  const imdbId = overlay.imdbId || externalIds.imdbId || (item.ProviderIds && item.ProviderIds.Imdb) || item._seerrImdbId || null
  const tvdbId = media.tvdbId != null ? media.tvdbId : externalIds.tvdbId != null ? externalIds.tvdbId : item.ProviderIds && item.ProviderIds.Tvdb != null ? Number(item.ProviderIds.Tvdb) : null
  const tmdbId = overlay.mediaId || null
  // An episode searches by its show's name, not its own
  const isEpisodeItem = item.Type === 'Episode' && item.ParentIndexNumber > 0 && item.IndexNumber > 0
  const title = (isEpisodeItem ? item.SeriesName || details.name || details.title : item.Name || details.title || details.name) || null

  const done = () => {
    S.dialog = null
    render()
    if (alive && props.onStreamarrClose) props.onStreamarrClose()
  }
  const later = (fn) => setTimeout(() => alive && fn(), 0)

  // message: why it failed (streamarrApi.errorMessage()); the generic "could not be reached"
  // text when the caller has nothing better.
  const showUnavailable = (message) => {
    S.dialog = { kind: 'error', focus: 'close', message: typeof message === 'string' ? message : '' }
    render()
  }

  // The episode to stream: the next missing monitored one, S01E01 when the episodes can't be
  // read or nothing is missing and monitored.
  const pickEpisode = async () => {
    const fallback = { season: 1, episode: 1, title: null }
    if (!isTv()) return fallback
    // Opened on an episode: that one
    if (isEpisodeItem) return { season: item.ParentIndexNumber, episode: item.IndexNumber, title: item.Name || null }
    if (!tvdbId) return fallback
    const list = await streamarrApi.episodes(tvdbId).catch(() => null)
    if (!Array.isArray(list) || !list.length) return fallback
    const ordered = list.slice().sort((a, b) => (a.season - b.season) || (a.episode - b.episode))
    const next = ordered.find((e) => e.has_file === false && e.monitored === true)
    if (!next) return fallback
    return { season: next.season, episode: next.episode, title: next.title || null }
  }

  const streamLabel = (stream) => {
    const head = [stream.resolution, stream.source, stream.codec].filter(Boolean).join(' ')
    const size = stream.size_bytes != null ? streamarrApi.formatSize(stream.size_bytes) : ''
    const seeders = stream.seeders != null ? $L('{count} seeders').replace('{count}', stream.seeders) : ''
    return [head, size, seeders, stream.group || ''].filter(Boolean).join(' · ')
  }

  const load = async () => {
    if (!title && !imdbId && !tmdbId) return later(showUnavailable)
    S.dialog = { kind: 'streams', state: 'loading', focus: 'cancel', scroll: 0, season: null, episode: null, streams: [], bestIndex: -1 }
    render()
    const ep = await pickEpisode()
    if (!alive || !S.dialog || S.dialog.kind !== 'streams') return
    const g = S.dialog
    g.season = ep.season
    g.episode = ep.episode
    g.episodeTitle = ep.title
    race(g)
  }

  // Play with no stream chosen: Streamarr races the best few as they come in and keeps the
  // fastest. The sheet shows the race (then the winner's buffer) until it can play.
  const race = async (g) => {
    if (!alive || S.dialog !== g) return
    S.busy = true
    g.racing = true
    g.state = 'playing'
    g.focus = 'cancel'
    g.status = $L('Testing streams to find one that starts soon and keeps playing…')
    g.progress = ''
    g.bar = null
    render()
    const result = await streamarrApi.playAndWait({
      imdb: imdbId, tvdbId, season: isTv() ? g.season : undefined, episode: isTv() ? g.episode : undefined, title, tmdbId,
      movie: !isTv(),
    }, {
      cancelled: () => !alive || S.dialog !== g || !g.racing,
      onProgress: (st) => {
        if (!alive || S.dialog !== g || !g.racing) return
        const r = st && st.race
        if (r && r.phase !== 'picked') {
          g.progress = streamarrApi.raceLines(r).join('\n')
          g.bar = streamarrApi.bufferFraction({ race: r })
        } else {
          if (r && r.winner) g.status = $L('Found one. Buffering {name}…').replace('{name}', r.winner)
          const lines = streamarrApi.bufferLines((st && st.live) || null)
          g.progress = [lines.connected, lines.buffer].filter(Boolean).join('\n')
          g.bar = streamarrApi.bufferFraction((st && st.live) || null)
        }
        render()
      },
    }).catch(() => null)
    if (!alive || S.dialog !== g || !g.racing) return
    S.busy = false
    g.racing = false
    if (result && (result.stream_url || result.url || result.jellyfin_item_id || (result.playback && result.playback.item_id) || result.already_owned)) {
      return start(g, result, null, -1)
    }
    // The race came up empty: race again, or pick one by hand.
    g.state = 'raceFailed'
    g.reason = streamarrApi.errorMessage()
    g.focus = 'chooseStream'
    render()
  }

  // The old flow: list the streams to pick from (Choose a stream).
  const listStreams = async (g) => {
    if (!alive || S.dialog !== g) return
    S.busy = false
    g.racing = false
    g.state = 'loading'
    g.focus = 'cancel'
    g.progress = ''
    g.bar = null
    g.status = ''
    render()
    const found = await streamarrApi.streams({ imdb: imdbId, season: isTv() ? ep.season : undefined, episode: isTv() ? ep.episode : undefined, title, movie: !isTv(), tmdbId }).catch(() => null)
    if (!alive || S.dialog !== g) return
    if (!found || !Array.isArray(found.streams)) return showUnavailable(streamarrApi.errorMessage())
    const list = found.streams
    if (!list.length) {
      g.state = 'empty'
      g.focus = 'close'
      return render()
    }
    const autoHash = found.auto_pick && (found.auto_pick.infoHash || found.auto_pick.info_hash)
    let best = list.findIndex((s) => autoHash && (s.infoHash === autoHash || s.info_hash === autoHash))
    // The auto-pick is one of the ranked streams; when it can't be matched, the top-ranked one is best.
    if (best < 0) best = 0
    g.streams = list.map((s, i) => ({
      label: streamLabel(s),
      detail: s.title || s.name || '',
      isBest: i === best,
    }))
    g.raw = list
    g.bestIndex = best
    g.state = 'list'
    g.focus = `stream:${best}`
    render()
  }

  const play = async (index) => {
    const g = S.dialog
    if (!g || g.kind !== 'streams' || S.busy || index < 0 || index >= g.streams.length) return
    S.busy = true
    g.state = 'playing'
    g.focus = 'cancel'
    render()
    const stream = (g.raw || [])[index] || {}
    // Play starts in the background and returns at once; the sheet then polls until the stream
    // has buffered enough, showing live stats, so a slow torrent no longer hits the request
    // timeout. Cancel (the sheet closing or moving on) stops the wait.
    g.progress = ''
    g.bar = null
    const result = await streamarrApi.playAndWait({
      imdb: imdbId, tvdbId, season: isTv() ? g.season : undefined, episode: isTv() ? g.episode : undefined, title, tmdbId,
      infoHash: stream && (stream.infoHash || stream.info_hash),
      movie: !isTv(),
    }, {
      cancelled: () => !alive || S.dialog !== g,
      onProgress: (st) => {
        if (!alive || S.dialog !== g) return
        // Two lines: who's connected and the speed, then the buffer still to go.
        const lines = streamarrApi.bufferLines((st && st.live) || null)
        g.progress = [lines.connected, lines.buffer].filter(Boolean).join('\n')
        g.bar = streamarrApi.bufferFraction((st && st.live) || null)
        render()
      },
    }).catch(() => null)
    S.busy = false
    if (!alive || S.dialog !== g) return
    start(g, result, (g.raw || [])[index] || {}, index)
  }

  // Opens the player for a play answer: a library file through the normal route, a stream through
  // /player/streamarr. chosenRaw/index: the stream picked from the list (null/-1 after a race).
  const start = (g, result, chosenRaw, index) => {
    const streamUrl = result && (result.stream_url || result.url)
    const jellyfinItemId = result && (result.jellyfin_item_id || (result.playback && result.playback.item_id))
    if (result && result.already_owned && !jellyfinItemId) {
      toast($L('Already in your library'))
      return done()
    }
    if (!result || (!streamUrl && !jellyfinItemId)) return showUnavailable(streamarrApi.errorMessage())
    const refresh = props.onStreamarrRefresh
    try {
      if (!streamUrl && jellyfinItemId) {
        router.to(`/player/${jellyfinItemId}`)
      } else {
        const raw = index >= 0 ? g.raw || [] : []
        const picked = chosenRaw || {}
        router.to('/player/streamarr', {
          streamarr: {
            url: streamUrl,
            jobId: result.job_id || result.id || null,
            title: g.episodeTitle || title,
            seriesName: isTv() ? title : null,
            season: isTv() ? g.season : null,
            episode: isTv() ? g.episode : null,
            tvdbId,
            imdbId,
            tmdbId,
            mediaType: overlay.mediaType,
            group: picked.group || null,
            quality: picked.resolution || null,
            durationSeconds: null,
            source: 'stream',
            streams: raw.map((s) => ({ infoHash: s.infoHash || s.info_hash, resolution: s.resolution || null, seeders: s.seeders != null ? s.seeders : null, size_bytes: s.size_bytes != null ? s.size_bytes : null, group: s.group || null })),
            streamIndex: index >= 0 ? index : 0,
          },
        })
      }
    } catch (e) {
      console.error('[Streamarr] navigation failed:', e)
      toast($L('Streamarr unavailable'))
      return
    }
    if (refresh) refresh()
    done()
  }

  // Draws the dialog from its state. A body taller than the screen scrolls to keep the focused
  // control in view.
  function render() {
    const t = theme()
    const g = S.dialog
    const focusId = g ? g.focus : null
    const scrolled = (make) => {
      let l = make(g.scroll || 0)
      const f = l.focusables.find((x) => x.id === g.focus)
      if (f && l.viewH < l.bodyH) {
        const next = focusScrollFor(f.y - l.bodyTop + l.scroll, f.h, l.scroll, l.viewH, l.bodyH - l.viewH)
        if (next !== l.scroll) l = make((g.scroll = next))
      }
      return l
    }
    let b = null
    if (g && g.kind === 'error') {
      b = coreAlert({
        t, title: $L('Streamarr unavailable'),
        message: g.message || $L('Streamarr could not be reached. Check that it is running and the Streamarr URL in Settings is right.'),
        focusId, actions: [{ id: 'close', label: $L('Close') }],
      })
    } else if (g && g.kind === 'streams' && (g.state === 'raceFailed' || g.state === 'empty')) {
      // Nothing to play: Moonfin's own alert (title, message, text buttons along the bottom),
      // where only the focused button is highlighted, rather than the sheet with a filled button.
      const episodeLabel = isTv() && g.season ? `S${pad2(g.season)}E${pad2(g.episode)}` : ''
      const what = [title, episodeLabel].filter(Boolean).join(' ')
      const failed = g.state === 'raceFailed'
      const why = failed ? g.reason || $L('None of the streams started in time.') : isTv() ? $L('No streams found for this episode.') : $L('No streams found for this title.')
      b = coreAlert({
        t, focusId,
        title: failed ? $L('No stream started') : $L('No streams found'),
        message: what ? `${what}: ${why}` : why,
        actions: failed
          ? [{ id: 'close', label: $L('Close') }, { id: 'raceAgain', label: $L('Try again') }, { id: 'chooseStream', label: $L('Choose a stream') }]
          : [{ id: 'close', label: $L('Close') }],
      })
    } else if (g && g.kind === 'streams') {
      const episodeLabel = isTv() && g.season ? `S${pad2(g.season)}E${pad2(g.episode)}${g.episodeTitle ? ` — ${g.episodeTitle}` : ''}` : ''
      b = scrolled((scroll) =>
        streamDialog({
          t, focusId, scroll, clipBody: true,
          s: { title: title || $L('Streamarr'), state: g.state, episodeLabel, streams: g.streams, canPlayBest: g.bestIndex >= 0, progress: g.progress || '', bar: g.bar == null ? null : g.bar, status: g.status || '', racing: !!g.racing, reason: g.reason || '' },
        }),
      )
    }
    S.layout = b || { focusables: [] }
    setBase(b ? { rects: b.rects, glows: b.glows, icons: b.icons, texts: oneLine(b.texts), spaced: oneLine(b.spaced), imgs: b.imgs || NONE } : EMPTY)
    const bd = b && b.body
    setClip(bd ? b.clip : NO_CLIP)
    setBody(bd ? { rects: bd.rects, imgs: bd.imgs, icons: bd.icons, texts: oneLine(bd.texts), spaced: oneLine(bd.spaced) } : null)
    const sp = bd && bd.spinners[0]
    setSpin(sp ? { x: sp.x, y: sp.y, w: sp.size, h: sp.size } : null)
  }
  const move = (dir) => {
    const layer = S.dialog
    if (!layer) return true
    const next = moveFocus(S.layout.focusables, layer.focus, dir)
    if (next) {
      layer.focus = next
      render()
    }
    return true
  }
  // The Magic Remote's cursor (app/pointer.js): the dialog's controls, a scrolling body's cut to
  // its window. One in full view takes focus on hover; one the body would scroll to only on a click,
  // so it doesn't move under the cursor.
  const pointSpots = () => {
    const list = S.layout.focusables
    const c = S.layout.clip
    return list.map((f) => {
      if (!c) return { f, box: f, whole: true }
      const x = Math.max(c.x, f.x)
      const y = Math.max(c.y, f.y)
      const w = Math.min(c.x + c.w, f.x + f.w) - x
      const h = Math.min(c.y + c.h, f.y + f.h) - y
      return w > 0 && h > 0 ? { f, box: { x, y, w, h }, whole: w >= f.w - 1 && h >= f.h - 1 } : null
    })
  }
  const pointAt = (i, click) => {
    const layer = S.dialog
    const s = pointSpots()[i]
    if (!layer || !s || (!click && !s.whole)) return false
    if (layer.focus !== s.f.id) {
      layer.focus = s.f.id
      render()
    }
    return true
  }
  const press = () => {
    const g = S.dialog
    if (!g) return
    const f = g.focus
    if (g.kind === 'error') return done()
    if (g.kind !== 'streams') return
    if (f === 'cancel' || f === 'close') {
      if (S.busy && !g.racing) return
      S.busy = false
      return done()
    }
    if (f === 'chooseStream') return listStreams(g)
    if (f === 'raceAgain') return race(g)
    if (f === 'playBest') return play(g.bestIndex)
    if (f && f.indexOf('stream:') === 0) return play(Number(f.slice(7)))
  }

  load()

  const spinner = (n) => {
    if (!n) return
    n.rotation = 0
    n.animate({ rotation: Math.PI * 2 }, { duration: 1000, easing: 'linear', loop: true }).start()
  }
  const Layer = (lp) => (
    <view>
      <Glows list={lp.d.glows || NONE} />
      <Rects list={lp.d.rects || NONE} />
      <Imgs list={lp.d.imgs || NONE} />
      <Icons list={lp.d.icons || NONE} />
      <Texts list={lp.d.texts || NONE} />
      <Texts list={lp.d.spaced || NONE} />
    </view>
  )
  return (
    <view
      ref={(n) => {
        root = n
        if (props.ref) props.ref(n)
      }}
      width={1920}
      height={1080}
      onUp={() => move('up')}
      onDown={() => move('down')}
      onLeft={() => move('left')}
      onRight={() => move('right')}
      onEnter={() => {
        press()
        return true
      }}
      onBack={() => {
        if (S.busy && !(S.dialog && S.dialog.racing)) return true
        S.busy = false
        done()
        return true
      }}
      onKeyPress={() => true}
    >
      <Layer d={base()} />
      <view x={clip().x} y={clip().y} width={clip().w} height={clip().h} clipping>
        <view x={-clip().x} y={-clip().y} width={1920} height={1080}>
          <view>
            <Show when={body()}>
              <Layer d={body()} />
            </Show>
          </view>
          <view>
            <Show when={spin()} keyed>
              {(sp) => <view ref={spinner} x={sp.x} y={sp.y} width={sp.w} height={sp.h} src="spinner/arc.webp" color={theme().accent} />}
            </Show>
          </view>
        </view>
      </view>
      <view
        width={1920}
        height={1080}
        pointerItems={() => (S.dialog ? pointSpots().map((s) => s && { x: s.box.x, y: s.box.y, w: s.box.w, h: s.box.h }) : NONE)}
        onPointerItem={(_, i) => pointAt(i, false)}
        onPointerItemClick={(_, i) => pointAt(i, true)}
      />
    </view>
  )
}
