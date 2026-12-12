// Indiearr catalogue (the YouTube Networks tile) and indie title page.
// Candidates normally merge into Discover rows; this page is the full
// ranked catalogue behind the tile, plus the Play / Add to library page
// merged cards open. Play is download-first via the Indiearr API, then
// the library item plays like any other.
//
// The title page deliberately mirrors the Stage detail style Seerr titles
// use — blurred backdrop + scrim, poster left with the stacked Play pill
// and action circles under it, title/facts/ratings/overview beside — so an
// indie title reads as just another title, not a different app. Candidates
// carry poster art only, so the poster stands in as the backdrop (blurred
// by Stage's own machinery, like Seerr's external art).
import $L from '../../services/i18n.js'
import { For, Show, createSelector, onMount } from 'solid-js'
import Spinner from '../../ui/components/Spinner.jsx'
import { fontFor, uiFont } from '../../ui/text.js'
import { navOnLeft, sideNavRoom, theme } from '../../ui/theme.js'
import { reactive } from '../../state/reactive.js'
import { getStore, toast } from '../../state/store.js'
import * as settings from '../../state/settings.js'
import { router } from '../../app/router.js'
import { focusNav } from '../../app/focus.js'
import * as indiearrApi from '../../services/indiearrApi.js'
import { api } from '../../services/jellyfinApi.js'
import { sortIndieCandidates } from '../../utils/indieMerge.js'
import StyledActions from '../Details/stage/Actions.jsx'
import { PAD_END, PAD_TOP, createBackdrop, stageLeft } from '../Details/stage/page.jsx'
import { POSTER_W } from '../Details/stage/blocks.js'
import { detailTokens } from '../Details/modern/tokens.js'
import { wrapLines } from '../../ui/components/details/measure.js'

const COLS = 6
const CELL_W = 296
const CELL_H = 500
const VIEW_H = 900
const COVER = { resizeMode: { type: 'cover' } }
// Stage geometry: poster 388x582 at PAD_TOP, actions under it, text beside.
const POSTER_H = 582
const BESIDE_GAP = 67
const META_SHADOW = { color: '#00000080', x: 0, y: 1, blur: 4 }

const formatViews = (n) => {
  const v = Number(n)
  if (!v || v < 1000) return ''
  if (v >= 1e6) return `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M ${$L('views')}`
  return `${Math.round(v / 1e3)}K ${$L('views')}`
}

export default function Indie(props) {
  const store = getStore()
  const isTitle = () => !!props.id
  const st = reactive({
    loading: true, message: '', candidates: [], cur: 0, scrollY: 0, focused: false,
    candidate: props.candidate || null, busy: '', followed: false,
    episodes: [], epWarning: '', epCur: 0, zone: 'actions',
  })
  let root
  let actionsRef
  const { backdrop, scrim, paintBackdrop } = createBackdrop()
  const active = () => !props.page || props.page.active()
  const isCur = createSelector(() => (st.focused && !isTitle() ? st.cur : -1))

  const paintTitleBackdrop = () => {
    const c = st.candidate
    paintBackdrop({ settings: settings.all(), backdropUrl: (c && c.poster) || '' })
  }

  const load = async () => {
    const candidates = sortIndieCandidates(await indiearrApi.discover(200).catch(() => []), true)
    st.candidates = candidates
    if (isTitle() && !st.candidate) {
      st.candidate = candidates.find((c) => String(c.id) === String(props.id)) || null
    }
    if (st.candidate) st.followed = !!st.candidate.followed
    st.loading = false
    if (!candidates.length && !st.candidate) st.message = $L('Indiearr unavailable')
    else if (isTitle() && !st.candidate) st.message = $L('Title not found')
    if (isTitle()) {
      paintTitleBackdrop()
      if (actionsRef && active()) actionsRef.setFocus()
      loadEpisodes()
    }
  }

  const loadEpisodes = async () => {
    const c = st.candidate
    if (!c) return
    const got = await indiearrApi.episodes(c.id).catch(() => null)
    if (!got || !Array.isArray(got.seasons)) return
    st.episodes = got.seasons.flatMap((season) => season.episodes || [])
    const expected = got.episode_count_expected
    if (got.resolution && got.resolution.warning) {
      st.epWarning = expected
        ? `${$L('Only')} ${st.episodes.length} ${$L('of')} ${expected} ${$L('episodes found — source channel unavailable')}`
        : $L('Some episodes could not be found — source channel unavailable')
    }
  }

  const move = (to) => {
    if (to < 0 || to >= st.candidates.length || to === st.cur) return
    st.cur = to
    const top = Math.floor(to / COLS) * CELL_H
    if (top < st.scrollY) st.scrollY = top
    else if (top + CELL_H > st.scrollY + VIEW_H) st.scrollY = top + CELL_H - VIEW_H
  }

  const openCandidate = (c) => c && router.to(`/indie/item/${encodeURIComponent(c.id)}`, { candidate: c })

  const addToLibrary = async () => {
    const c = st.candidate
    if (!c || st.busy) return
    st.busy = $L('Adding to library…')
    const got = await indiearrApi.follow(c.id).catch(() => null)
    st.busy = ''
    if (got) {
      st.followed = true
      toast($L('Added to library'))
    } else toast($L('Indiearr unavailable'))
  }

  const play = async (ep) => {
    const c = st.candidate
    if (!c || st.busy) return
    st.busy = $L('Downloading episode…')
    const got = await indiearrApi.play(c.id, ep && ep.season, ep && ep.episode).catch(() => null)
    if (!got) {
      st.busy = ''
      return toast($L('Indiearr unavailable'))
    }
    st.followed = true
    st.busy = $L('Starting…')
    // The episode is in the library now; find it and play it.
    for (let attempt = 0; attempt < 6; attempt++) {
      const found = await api.search(c.title, 20, 'Series,Episode').catch(() => null)
      const items = (found && found.Items) || []
      const episode = ep
        ? items.find((it) => it.Type === 'Episode' && it.ParentIndexNumber === ep.season && it.IndexNumber === ep.episode)
        : items.find((it) => it.Type === 'Episode')
      const series = items.find((it) => it.Type === 'Series' && it.Name === c.title)
      if (episode) {
        st.busy = ''
        return router.to(`/player/${episode.Id}`)
      }
      if (series && attempt === 5) {
        st.busy = ''
        return router.to(`/details/${series.Id}`)
      }
      await new Promise((r) => setTimeout(r, 3000))
    }
    st.busy = ''
    toast($L('Added to library'))
  }

  const handle = (fn) => () => {
    fn()
    return true
  }
  const back = () => {
    if (!router.back()) router.to('/home')
  }

  onMount(() => {
    store.navSection = 'home'
    if (isTitle()) paintTitleBackdrop()
    load()
    if (root && active()) root.setFocus()
  })

  const metaLine = (c) =>
    [c.year, (c.genres || []).join(', '), c.episode_count ? `${c.episode_count} ${$L('episodes')}` : '', c.creator]
      .filter(Boolean)
      .join('  •  ')

  // Stage facts line: 20px bold pieces split by bullets.
  const factPieces = (c) =>
    [
      c.year ? String(c.year) : '',
      ...(c.genres || []),
      c.season_count ? `${c.season_count} ${$L(c.season_count === 1 ? 'Season' : 'Seasons')}` : '',
      c.episode_count ? `${c.episode_count} ${$L('episodes')}` : '',
      c.runtime_minutes ? `${c.runtime_minutes} ${$L('min')}` : '',
      c.creator || '',
    ].filter(Boolean)

  const titlePage = () => {
    const c = st.candidate
    if (!c) return null
    const L = stageLeft(sideNavRoom())
    const bx = L + POSTER_W + BESIDE_GAP
    const bw = 1920 - PAD_END - bx
    const buttons = [
      { id: 'play', icon: 'play', label: st.busy || $L('Play'), primary: true },
      {
        id: 'add',
        icon: st.followed ? 'm_check' : 'request',
        label: st.followed ? $L('In Library') : $L('Add to Library'),
        active: st.followed,
      },
    ]
    const score = Number(c.rating)
    const views = formatViews(c.popularity)
    // Beside column stacks like Stage: title, facts, ratings, overview.
    const titleLines = Math.max(1, wrapLines(c.title || '', 63, 'bold', bw, 2).length)
    let y = PAD_TOP + titleLines * 69.3 + 17
    const factsY = y
    const factsLines = Math.max(1, wrapLines(factPieces(c).join('  •  '), 20, 'bold', bw, 2).length)
    y += factsLines * 32 + 17
    const ratingsY = y
    const hasRatings = score > 0 || views
    if (hasRatings) y += 48 + 20
    const overviewY = y
    const plotLines = c.plot ? wrapLines(c.plot, 23.4, 'regular', Math.min(bw, 1436), 6).length : 0
    const chipY = overviewY + plotLines * 35.1 + 28
    return (
      <view>
        <view x={L} y={PAD_TOP} width={POSTER_W} height={POSTER_H} borderRadius={13} color="#ffffff0f" />
        <Show when={c.poster}>
          <view x={L} y={PAD_TOP} width={POSTER_W} height={POSTER_H} borderRadius={13} src={c.poster} textureOptions={COVER} />
        </Show>
        <StyledActions
          ref={(n) => (actionsRef = n)}
          variant="stacked"
          x={L}
          y={PAD_TOP + POSTER_H + 28}
          buttons={buttons}
          tokens={detailTokens()}
          onAction={(id) => (id === 'play' ? play() : addToLibrary())}
          onActionFocus={() => {}}
          onActionsEdge={(dir) => {
            if (dir === 'left' && navOnLeft()) focusNav()
            if (dir === 'down' && st.episodes.length) {
              st.zone = 'episodes'
              if (root) root.setFocus()
            }
          }}
        />
        <text
          x={bx} y={PAD_TOP} fontFamily={fontFor(c.title, 'bold')} fontSize={63} lineHeight={69.3}
          maxWidth={bw} maxLines={2} color={theme().onSurface} textShadow={META_SHADOW}
        >
          {c.title}
        </text>
        <text
          x={bx} y={factsY} fontFamily={uiFont('bold')} fontSize={20} lineHeight={32}
          maxWidth={bw} maxLines={2} color={theme().onSurface} textShadow={META_SHADOW}
        >
          {factPieces(c).join('  •  ')}
        </text>
        <Show when={hasRatings}>
          <view x={bx} y={ratingsY}>
            <Show when={score > 0}>
              <view width={150} height={48} borderRadius={8} color={theme().os(0.12)} border={{ width: 1, color: theme().os(0.3) }}>
                <text x={75} y={24} mountX={0.5} mountY={0.5} fontFamily={uiFont('bold')} fontSize={22} color={theme().onSurface}>
                  {`★ ${Math.round(score)}`}
                </text>
              </view>
              <text x={162} y={24} mountY={0.5} fontFamily={uiFont('medium')} fontSize={20} color={theme().os(0.75)}>
                Indiearr
              </text>
            </Show>
            <Show when={views}>
              <text x={score > 0 ? 290 : 0} y={24} mountY={0.5} fontFamily={uiFont('medium')} fontSize={20} color={theme().os(0.75)}>
                {views}
              </text>
            </Show>
          </view>
        </Show>
        <text
          x={bx} y={overviewY} fontFamily={fontFor(c.plot || '')} fontSize={23.4} lineHeight={35.1}
          maxWidth={Math.min(bw, 1436)} maxLines={6} color={theme().os(0.92)} textShadow={META_SHADOW}
        >
          {c.plot || ''}
        </text>
        {/* Network chip, styled like the Networks row tile it came from. */}
        <view x={bx} y={chipY} width={196} height={56} borderRadius={10} color={theme().os(0.1)} border={{ width: 1, color: theme().os(0.3) }}>
          <view x={18} y={14} width={40} height={28} borderRadius={7} color="#ff0000">
            <text x={20} y={14} mountX={0.5} mountY={0.5} fontFamily={uiFont('bold')} fontSize={18} color="#ffffff">
              ▶
            </text>
          </view>
          <text x={70} y={28} mountY={0.5} fontFamily={uiFont('bold')} fontSize={24} color={theme().onSurface}>
            YouTube
          </text>
        </view>
        <Show when={st.episodes.length}>
          <text x={bx} y={chipY + 84} fontFamily={uiFont('bold')} fontSize={26} color={theme().onSurface}>
            {$L('Episodes')}
          </text>
          <Show when={st.epWarning}>
            <text x={bx + 150} y={chipY + 88} fontFamily={uiFont()} fontSize={20} color={theme().os(0.7)}>
              {st.epWarning}
            </text>
          </Show>
          <view x={bx} y={chipY + 108} width={bw} height={210} clipping>
            <view x={-Math.max(0, Math.min(st.epCur * 296 - 592, st.episodes.length * 296 - bw))} transition={{ x: { duration: 250, easing: 'ease-out' } }}>
              <For each={st.episodes}>
                {(ep, i) => (
                  <view x={i() * 296} width={276}>
                    <view width={276} height={155} borderRadius={10} color={theme().os(0.08)} />
                    <Show when={ep.thumbnail}>
                      <view width={276} height={155} borderRadius={10} src={ep.thumbnail} textureOptions={COVER} />
                    </Show>
                    <Show when={st.zone === 'episodes' && st.epCur === i()}>
                      <view width={276} height={155} borderRadius={10} border={{ width: 5, color: theme().accent }} />
                    </Show>
                    <text y={163} fontFamily={fontFor(ep.title || '', 'medium')} fontSize={21} lineHeight={26} maxWidth={276} maxLines={1} color={theme().onSurface}>
                      {`S${String(ep.season).padStart(2, '0')}E${String(ep.episode).padStart(2, '0')} ${ep.title || ''}`}
                    </text>
                    <text y={191} fontFamily={uiFont()} fontSize={18} color={theme().os(0.65)}>
                      {[ep.duration_seconds ? `${Math.max(1, Math.round(ep.duration_seconds / 60))} ${$L('min')}` : '', ep.downloaded ? $L('In Library') : ''].filter(Boolean).join('  •  ')}
                    </text>
                  </view>
                )}
              </For>
            </view>
          </view>
        </Show>
      </view>
    )
  }

  return (
    <view
      ref={root}
      width={1920}
      height={1080}
      color={theme().background}
      onFocusChanged={(has) => (st.focused = has)}
      onUp={handle(() => {
        if (isTitle() && st.zone === 'episodes') {
          st.zone = 'actions'
          if (actionsRef) actionsRef.setFocus()
          return
        }
        if (!isTitle() && st.cur >= COLS) move(st.cur - COLS)
      })}
      onDown={handle(() => !isTitle() && move(Math.min(st.cur + COLS, st.candidates.length - 1)))}
      onLeft={handle(() => {
        if (isTitle() && st.zone === 'episodes') st.epCur = Math.max(0, st.epCur - 1)
        else if (!isTitle() && st.cur % COLS > 0) move(st.cur - 1)
      })}
      onRight={handle(() => {
        if (isTitle() && st.zone === 'episodes') st.epCur = Math.min(st.episodes.length - 1, st.epCur + 1)
        else if (!isTitle() && st.cur % COLS < COLS - 1) move(st.cur + 1)
      })}
      onEnter={handle(() => {
        if (isTitle() && st.zone === 'episodes') play(st.episodes[st.epCur])
        else if (!isTitle()) openCandidate(st.candidates[st.cur])
      })}
      onBack={handle(back)}
    >
      <Show when={isTitle()}>
        <view width={1920} height={1080} color={theme().page} />
        <view alpha={backdrop() ? 1 : 0} width={1920} height={1080} src={backdrop() || undefined} textureOptions={COVER} />
        <view width={1920} height={1080} color={scrim()} />
      </Show>
      <text x={70} y={36} fontFamily={uiFont('bold')} fontSize={36} color={theme().onSurface}>
        {isTitle() ? '' : 'YouTube'}
      </text>
      <Show when={!isTitle() && !st.loading && st.candidates.length}>
        <text x={260} y={44} fontFamily={uiFont()} fontSize={22} color={theme().os(0.65)}>
          {`${st.candidates.length} ${$L('series, ranked by Indiearr')}  ·  ${st.candidates.filter((c) => c.followed).length} ${$L('in your library')}`}
        </text>
      </Show>
      <Show when={!isTitle() && !st.loading}>
        <view y={100} width={1920} height={VIEW_H} clipping>
          <view width={1920} height={Math.ceil(st.candidates.length / COLS) * CELL_H} y={-st.scrollY} transition={{ y: { duration: 250, easing: 'ease-out' } }}>
            <For each={st.candidates}>
              {(c, i) => (
                <view x={70 + (i() % COLS) * CELL_W} y={10 + Math.floor(i() / COLS) * CELL_H} width={260} height={CELL_H}>
                  <view width={260} height={390} borderRadius={13} color={theme().os(0.08)} />
                  <Show when={c.poster}>
                    <view width={260} height={390} borderRadius={13} src={c.poster} textureOptions={COVER} alpha={isCur(i()) ? 1 : 0.8} />
                  </Show>
                  {/* Followed = requested into the library; unbadged = available to add */}
                  <Show when={c.followed}>
                    <view x={8} y={8} width={156} height={38} borderRadius={8} color="#14532df2">
                      <text x={78} y={19} mountX={0.5} mountY={0.5} fontFamily={uiFont('bold')} fontSize={20} color="#ffffff">
                        {`✓ ${$L('In Library')}`}
                      </text>
                    </view>
                  </Show>
                  <Show when={isCur(i())}>
                    <view x={-8} y={-8} width={276} height={406} borderRadius={16} border={{ width: 7, color: theme().accent }} />
                  </Show>
                  <text y={402} fontFamily={fontFor(c.title, isCur(i()) ? 'bold' : 'medium')} fontSize={24} lineHeight={30} maxWidth={260} maxLines={2} color={isCur(i()) ? theme().onSurface : theme().os(0.7)}>
                    {c.title}
                  </text>
                  <text y={466} fontFamily={uiFont()} fontSize={20} maxWidth={260} maxLines={1} color={isCur(i()) ? theme().os(0.9) : theme().os(0.55)}>
                    {metaLine(c)}
                  </text>
                </view>
              )}
            </For>
          </view>
        </view>
      </Show>
      <Show when={isTitle() && !st.loading}>{titlePage()}</Show>
      <Show when={isTitle() && st.loading && st.candidate}>{titlePage()}</Show>
      <Spinner x={928} y={508} size={64} alpha={st.loading && !st.candidate ? 1 : 0} />
      <text x={960} y={540} mountX={0.5} mountY={0.5} fontFamily={uiFont()} fontSize={28} color={theme().os(0.8)}>
        {st.message}
      </text>
    </view>
  )
}
