// streamarr-fork: Streamarr playback inside the stock Player. Player.jsx creates one of these
// per mount and calls into it from a handful of marked hooks, so upstream's Player stays
// close to stock. Everything below was moved verbatim out of Player.jsx; `ctx` hands over
// the Player closures it needs.
import $L from '../services/i18n.js'
import { createEffect } from 'solid-js'
import serverLogger from '../services/serverLogger.js'
import * as engine from '../state/videoEngine.js'
import { stop as stopAudio } from '../state/audioPlayer.js'
import * as settings from '../state/settings.js'
import { zoomInternalFromSetting } from '../utils/playbackTuning.js'
import playbackErrorMessage from '../pages/Player/playbackErrorMessage.js'
import { resolveAndWait as streamarrResolve, prefetch as streamarrPrefetch, status as streamarrStatus, playAndWait as streamarrPlay, errorMessage as streamarrErrorMessage, progressNote as streamarrProgressNote } from '../services/streamarrApi.js'

const TICKS = 10000000

// Player store fields the Streamarr hooks use; spread into the Player's store.
export const STREAMARR_PLAYER_STATE = {
  streamarrStats: '',
  streamarrTryNext: false,
  streamarrTryNote: '',
  streamarrTryFocused: false,
}

// Player `my` fields the Streamarr hooks use; spread into the Player's `my`.
export const streamarrPlayerVars = () => ({
  // The next episode a Streamarr prefetch already started, so it isn't started twice.
  prefetchFor: null,
  // The interval polling Streamarr for live stats while a stream buffers.
  streamarrPoll: null,
})

export function createStreamarrPlayer(ctx) {
  const { s, my, isGone, every, cancel, dropScrub, setPrompt, setNextUp, headFor, openInfo, togglePlay, onOsdAction, exit, findAdjacent, stopSession, showOsd, focusRef, focusDefault, getItem } = ctx

  // Megabytes buffered before a stream is allowed to start. The API does not expose its
  // play threshold yet, so this mirrors the range server's start threshold; the API
  // should expose buffer_threshold_bytes instead of the fork hardcoding it.
  const STREAMARR_START_MB = 50
  // A Streamarr stream as a player item: enough shape for the OSD head, findAdjacent and
  // the Next Up card. The id is faked (streamarr:<job>), so nothing here ever asks
  // Jellyfin for it; _streamarr carries the real state.
  function streamarrItem(st) {
    const season = st.season != null ? Number(st.season) : undefined
    const episode = st.episode != null ? Number(st.episode) : undefined
    return {
      Id: 'streamarr:' + (st.jobId || st.infoHash || 'stream'),
      Type: st.mediaType === 'movie' ? 'Movie' : 'Episode',
      SeriesId: st.tvdbId ? 'streamarr-tvdb-' + st.tvdbId : undefined,
      ParentIndexNumber: season,
      IndexNumber: episode,
      SeriesName: st.seriesName || '',
      Name: st.title || '',
      RunTimeTicks: st.durationSeconds ? st.durationSeconds * 10000000 : 0,
      _streamarr: st,
    }
  }
  // A Streamarr stream opens straight on its URL: no Jellyfin item, no PlaybackInfo, no
  // progress session (reporting no-ops without one), no chapters/trickplay/segments.
  // startStream(streamState) builds the synthetic item itself for the initial navigation;
  // playAdjacent hands over the synthetic item findAdjacent already resolved.
  async function startStream(streamState, syntheticItem) {
    const mine = ++my.startGen
    stopAudio()
    my.audioAsk = null
    my.pinVersion = false
    s.error = ''
    s.buffering = true
    s.loading = true
    my.stopped = false
    my.startReported = false
    my.reReport = false
    my.cues = null
    s.cue = ''
    my.segments = null
    my.tp = null
    s.osdTp = null
    s.chapterList = []
    s.liveProgram = null
    s.streamarrStats = ''
    s.streamarrTryNote = ''
    cancel(my.streamarrPoll)
    my.streamarrPoll = null
    const item = syntheticItem || streamarrItem(streamState)
    if (mine !== my.startGen || isGone()) return
    my.item = item
    s.itemId = item.Id
    s.dur = item.RunTimeTicks ? item.RunTimeTicks / TICKS : 0
    s.isLive = false
    s.preroll = false
    s.canEpisodes = false
    s.canQueue = false
    s.isFavorite = false
    s.castOk = false
    s.zoomMode = zoomInternalFromSetting(settings.get('playerZoomMode'))
    my.growing = 0
    s.position = 0
    my.pos = 0
    s.seekTarget = -1
    dropScrub()
    s.seeking = false
    my.popups.reset()
    setPrompt(null)
    setNextUp(false)
    s.pauseInfo = null
    s.audioCount = 0
    s.subCount = 0
    s.subOn = false
    my.subIndex = -1
    my.quickSubIndex = -1
    my.audioIndex = null
    s.audioAt = null
    my.isHdr = false
    s.hdr = false
    s.osdHead = headFor(item)
    const info = {
      url: streamState.url,
      mimeType: 'video/x-matroska',
      playMethod: 'DirectPlay',
      mediaSource: { Container: 'mkv' },
      runTimeTicks: item.RunTimeTicks,
    }
    my.info = info
    try {
      await openInfo(info, 0)
    } catch (e) {
      if (mine !== my.startGen || isGone()) return
      console.error('[player] stream start failed', e)
      serverLogger.error(serverLogger.LOG_CATEGORIES.PLAYBACK, 'Playback: stream start failed', { itemId: item.Id, error: String((e && e.message) || e) })
      s.buffering = false
      s.loading = false
      s.error = playbackErrorMessage(e)
      return
    }
    if (mine !== my.startGen || isGone()) return
    // The stream is set, so the loading screen gives way to the video and the buffering animation.
    s.loading = false
    if (my.offMedia) my.offMedia()
    my.offMedia = engine.setMediaSession(
      {
        title: item.Name,
        artist: item.SeriesName || (item.ProductionYear ? String(item.ProductionYear) : ''),
        artwork: null,
      },
      {
        play: () => engine.isPaused() && togglePlay(),
        pause: () => !engine.isPaused() && togglePlay(),
        seekforward: () => onOsdAction('forward'),
        seekbackward: () => onOsdAction('rewind'),
        stop: () => exit(),
      }
    )
    // The next episode, resolved the same way start() does, so the Next Up card and
    // auto-advance work unchanged.
    my.next = null
    s.hasNext = false
    s.nextId = ''
    findAdjacent(item, 1).then((next) => {
      if (s.itemId !== item.Id) return
      my.next = next
      s.hasNext = !!next
      s.nextId = next ? next.Id : ''
    })
    s.streamarrTryNext = Array.isArray(streamState.streams) && streamState.streams.length > 0
    pollStreamarrStatus(item, mine)
  }
  // Live torrent stats under the buffering animation, polled while a stream is still
  // buffering. Stops itself once playback starts or the item moves on.
  function pollStreamarrStatus(item, mine) {
    const jobId = item._streamarr && item._streamarr.jobId
    if (!jobId) return
    cancel(my.streamarrPoll)
    const tick = async () => {
      if (mine !== my.startGen || isGone() || s.itemId !== item.Id || !s.buffering) {
        cancel(my.streamarrPoll)
        my.streamarrPoll = null
        if (s.itemId === item.Id) s.streamarrStats = ''
        return
      }
      try {
        const res = await streamarrStatus(jobId)
        if (mine !== my.startGen || isGone() || s.itemId !== item.Id || !s.buffering) return
        const live = (res && res.live) || {}
        const need = STREAMARR_START_MB * 1024 * 1024
        const downloaded = live.downloaded || 0
        const speed = live.dlspeed || 0
        const speedText = speed >= 1048576 ? `${(speed / 1048576).toFixed(1)} MB/s` : speed >= 1024 ? `${Math.round(speed / 1024)} KB/s` : `${Math.round(speed)} B/s`
        const eta = speed > 0 && downloaded < need ? Math.ceil((need - downloaded) / speed) : null
        const etaText = eta == null ? '—' : eta >= 60 ? `~${Math.floor(eta / 60)}m ${eta % 60}s` : `~${eta}s`
        s.streamarrStats = $L('Seeds: {seeds} · Speed: {speed} · Buffered {buffered} MB of {need} MB needed · starts in {eta}')
          .replace('{seeds}', live.num_seeds != null ? live.num_seeds : 0)
          .replace('{speed}', speedText)
          .replace('{buffered}', Math.floor(downloaded / (1024 * 1024)))
          .replace('{need}', STREAMARR_START_MB)
          .replace('{eta}', etaText)
      } catch (e) {
        // The last stats stay up; the next poll retries.
      }
    }
    tick()
    my.streamarrPoll = every(tick, 2000)
  }
  // The ranked list the player arrived with, one stream further down. A stream entered
  // without a list (a resolved next episode) has no button to press.
  async function tryNextStream() {
    const st = my.item && my.item._streamarr
    if (!st || !Array.isArray(st.streams) || !st.streams.length) return
    const at = (st.streamIndex != null ? st.streamIndex : -1) + 1
    if (at >= st.streams.length) {
      s.streamarrTryNote = $L('No more streams')
      return
    }
    const next = st.streams[at]
    s.streamarrTryNote = $L('Starting next stream…')
    const itemId = my.item && my.item.Id
    try {
      const res = await streamarrPlay({
        infoHash: next.infoHash,
        imdb: st.imdbId,
        tvdbId: st.tvdbId,
        tmdbId: st.tmdbId,
        season: st.season,
        episode: st.episode,
        title: st.seriesName || st.title,
        movie: st.mediaType === 'movie',
      }, {
        cancelled: () => isGone() || !my.item || my.item.Id !== itemId,
        onProgress: (status) => {
          const note = streamarrProgressNote(status)
          if (note && !isGone()) s.streamarrTryNote = note
        },
      })
      if (isGone()) return
      const played = {
        ...st,
        url: res && (res.stream_url || res.url),
        jobId: (res && (res.job_id || res.jobId)) || st.jobId,
        infoHash: next.infoHash,
        group: (res && res.group) || next.group || st.group,
        quality: (res && res.quality) || next.resolution || next.quality || st.quality,
        streamIndex: at,
      }
      if (!played.url) {
        console.error('[player] try next stream gave no stream URL', res)
        s.streamarrTryNote = streamarrErrorMessage()
        return
      }
      await stopSession(false)
      my.cues = null
      s.cue = ''
      await startStream(played)
      if (s.osd) showOsd()
      else focusDefault()
    } catch (e) {
      console.error('[player] try next stream failed', e)
      s.streamarrTryNote = $L('No more streams')
    }
  }

  // The Try next stream button, while a stream is still buffering and the player arrived
  // with the ranked stream list to try the next one from.
  const tryShown = () => !!(my.item && my.item._streamarr) && s.buffering && s.streamarrTryNext && !s.error
  // The Try next stream button takes the remote while it is up, and gives it back when it goes.
  // Player calls this where the effect used to sit, so effect order is unchanged.
  function watchTryFocus() {
    createEffect(() => {
      if (tryShown()) {
        if (s.panel === 'none' && !s.dialog && !s.osd) focusRef('streamarrTry', 'streamarr')
      } else if (my.zone === 'streamarr') focusDefault()
    })
  }

  // A buffering stream shows its live torrent stats under the animation instead of the plain label.
  const loaderLabel = () => (my.item && my.item._streamarr ? s.streamarrStats : '')

  // A stream's next episode resolves through Streamarr, which answers with the library
  // file when Sonarr has it and a stream URL when it doesn't. Only the current item
  // being a stream routes here; once on a stream the next episode always resolves
  // through Streamarr, so the stream → file → stream chain still works.
  const ownsAdjacent = (item) => !!(item._streamarr && item.Type === 'Episode')
  async function adjacent(item, step) {
    const st = item._streamarr
    const episode = (item.IndexNumber != null ? item.IndexNumber : st.episode || 0) + step
    if (episode < 1) return null
    try {
      const res = await streamarrResolve({
        imdb: st.imdbId,
        tvdbId: st.tvdbId,
        season: st.season,
        episode,
        title: st.seriesName || st.title,
        preferGroup: st.group,
        preferQuality: st.quality,
      })
      if (!res) return null
      if (res.source === 'library' && res.jellyfin_item_id) {
        return getItem(item, res.jellyfin_item_id)
      }
      if (res.source === 'stream' && res.stream_url) {
        return streamarrItem({
          url: res.stream_url,
          jobId: res.job_id,
          infoHash: res.info_hash,
          title: st.seriesName || st.title,
          seriesName: st.seriesName || st.title,
          season: st.season,
          episode,
          tvdbId: st.tvdbId,
          imdbId: st.imdbId,
          tmdbId: st.tmdbId,
          mediaType: 'tv',
          group: res.group || st.group,
          quality: res.quality || st.quality,
          durationSeconds: null,
          source: 'stream',
        })
      }
      return null
    } catch (e) {
      console.warn('[player] Streamarr next episode failed', e)
      return null
    }
  }

  // A stream next episode is already downloading (resolve started its torrent), so
  // this is belt-and-braces; the API dedupes by infohash.
  function prefetchNext(n) {
    if (!(n._streamarr && my.prefetchFor !== n.Id)) return
    my.prefetchFor = n.Id
    const st = n._streamarr
    const mine = my.startGen
    const id = s.itemId
    streamarrPrefetch({
      imdb: st.imdbId,
      tvdbId: st.tvdbId,
      season: st.season,
      episode: st.episode,
      title: st.seriesName || st.title,
      preferGroup: st.group,
      preferQuality: st.quality,
    }).then(() => {
      if (mine !== my.startGen || isGone() || s.itemId !== id) return
      // Prefetch only starts the torrent; nothing to show for it.
    }).catch((e) => console.warn('[player] Streamarr prefetch failed', e))
  }

  // A stream next episode opens straight on its URL, with no server shuffle after it.
  // Answers true when it handled the item.
  async function playAdjacent(item, finished) {
    if (!item._streamarr) return false
    await stopSession(finished)
    my.cues = null
    s.cue = ''
    await startStream(item._streamarr, item)
    if (s.osd) showOsd()
    else focusDefault()
    return true
  }

  return { startStream, tryNextStream, tryShown, watchTryFocus, loaderLabel, ownsAdjacent, adjacent, prefetchNext, playAdjacent }
}
