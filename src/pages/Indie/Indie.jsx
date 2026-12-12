// Indiearr catalogue (the YouTube Networks tile) and indie title page.
// Candidates normally merge into Discover rows; this page is the full
// ranked catalogue behind the tile, plus the Play / Add to library page
// merged cards open. Play is download-first via the Indiearr API, then
// the library item plays like any other.
import $L from '../../services/i18n.js'
import { For, Show, createSelector, onMount } from 'solid-js'
import Spinner from '../../ui/components/Spinner.jsx'
import { fontFor, uiFont } from '../../ui/text.js'
import { theme } from '../../ui/theme.js'
import { reactive } from '../../state/reactive.js'
import { getStore, toast } from '../../state/store.js'
import { router } from '../../app/router.js'
import * as indiearrApi from '../../services/indiearrApi.js'
import { api } from '../../services/jellyfinApi.js'
import { sortIndieCandidates } from '../../utils/indieMerge.js'

const COLS = 6
const CELL_W = 296
const CELL_H = 500
const VIEW_H = 900
const COVER = { resizeMode: { type: 'cover' } }

export default function Indie(props) {
  const store = getStore()
  const isTitle = () => !!props.id
  const st = reactive({
    loading: true, message: '', candidates: [], cur: 0, scrollY: 0, focused: false,
    candidate: props.candidate || null, action: 0, busy: '', followed: false,
  })
  let root
  const active = () => !props.page || props.page.active()
  const isCur = createSelector(() => (st.focused && !isTitle() ? st.cur : -1))

  const load = async () => {
    const candidates = sortIndieCandidates(await indiearrApi.discover(200).catch(() => []))
    st.candidates = candidates
    if (isTitle() && !st.candidate) {
      st.candidate = candidates.find((c) => String(c.id) === String(props.id)) || null
    }
    if (st.candidate) st.followed = !!st.candidate.followed
    st.loading = false
    if (!candidates.length && !st.candidate) st.message = $L('Indiearr unavailable')
    else if (isTitle() && !st.candidate) st.message = $L('Title not found')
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

  const play = async () => {
    const c = st.candidate
    if (!c || st.busy) return
    st.busy = $L('Downloading episode…')
    const got = await indiearrApi.play(c.id).catch(() => null)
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
      const episode = items.find((it) => it.Type === 'Episode')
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
  const enter = () => {
    if (isTitle()) return st.action === 0 ? play() : addToLibrary()
    openCandidate(st.candidates[st.cur])
  }
  const back = () => {
    if (!router.back()) router.to('/home')
  }

  onMount(() => {
    store.navSection = 'home'
    load()
    if (root && active()) root.setFocus()
  })

  const metaLine = (c) =>
    [c.year, (c.genres || []).join(', '), c.episode_count ? `${c.episode_count} ${$L('episodes')}` : '', c.creator]
      .filter(Boolean)
      .join('  •  ')

  const titlePage = () => {
    const c = st.candidate
    if (!c) return null
    const actions = [
      { label: st.busy || $L('Play'), press: play },
      { label: st.followed ? $L('In Library') : $L('Add to Library'), press: addToLibrary },
    ]
    return (
      <view>
        <Show when={c.poster}>
          <view x={110} y={110} width={420} height={630} borderRadius={16} src={c.poster} textureOptions={COVER} />
        </Show>
        <text x={600} y={120} fontFamily={fontFor(c.title, 'bold')} fontSize={54} lineHeight={62} maxWidth={1180} maxLines={2} color={theme().onSurface}>
          {c.title}
        </text>
        <text x={600} y={260} fontFamily={uiFont('medium')} fontSize={26} maxWidth={1180} maxLines={1} color={theme().os(0.75)}>
          {metaLine(c)}
        </text>
        <text x={600} y={310} fontFamily={uiFont()} fontSize={26} lineHeight={36} maxWidth={1150} maxLines={7} color={theme().os(0.9)}>
          {c.plot || ''}
        </text>
        <For each={actions}>
          {(a, i) => (
            <view x={600 + i() * 360} y={640} width={330} height={72} borderRadius={14} color={st.action === i() ? theme().accent : theme().os(0.12)}>
              <text x={165} y={36} mountX={0.5} mountY={0.5} fontFamily={uiFont('bold')} fontSize={28} color={st.action === i() ? theme().onAccent : theme().onSurface}>
                {a.label}
              </text>
            </view>
          )}
        </For>
        <text x={600} y={750} fontFamily={uiFont()} fontSize={24} color={theme().os(0.6)}>
          {`${$L('Network')}: YouTube`}
        </text>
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
      onUp={handle(() => !isTitle() && st.cur >= COLS && move(st.cur - COLS))}
      onDown={handle(() => !isTitle() && move(Math.min(st.cur + COLS, st.candidates.length - 1)))}
      onLeft={handle(() => (isTitle() ? (st.action = 0) : st.cur % COLS > 0 && move(st.cur - 1)))}
      onRight={handle(() => (isTitle() ? (st.action = 1) : st.cur % COLS < COLS - 1 && move(st.cur + 1)))}
      onEnter={handle(enter)}
      onBack={handle(back)}
    >
      <text x={70} y={36} fontFamily={uiFont('bold')} fontSize={36} color={theme().onSurface}>
        {isTitle() ? '' : 'YouTube'}
      </text>
      <Show when={!isTitle() && !st.loading}>
        <view y={100} width={1920} height={VIEW_H} clipping>
          <view width={1920} height={Math.ceil(st.candidates.length / COLS) * CELL_H} y={-st.scrollY} transition={{ y: { duration: 250, easing: 'ease-out' } }}>
            <For each={st.candidates}>
              {(c, i) => (
                <view x={70 + (i() % COLS) * CELL_W} y={10 + Math.floor(i() / COLS) * CELL_H} width={260} height={CELL_H}>
                  <view width={260} height={390} borderRadius={13} color={theme().os(0.08)} />
                  <Show when={c.poster}>
                    <view width={260} height={390} borderRadius={13} src={c.poster} textureOptions={COVER} />
                  </Show>
                  <Show when={isCur(i())}>
                    <view width={260} height={390} borderRadius={13} border={{ width: 5, color: theme().accent }} />
                  </Show>
                  <text y={402} fontFamily={fontFor(c.title, 'medium')} fontSize={24} lineHeight={30} maxWidth={260} maxLines={2} color={theme().onSurface}>
                    {c.title}
                  </text>
                  <text y={466} fontFamily={uiFont()} fontSize={20} maxWidth={260} maxLines={1} color={theme().os(0.65)}>
                    {metaLine(c)}
                  </text>
                </view>
              )}
            </For>
          </view>
        </view>
      </Show>
      <Show when={isTitle() && !st.loading}>{titlePage()}</Show>
      <Spinner x={928} y={508} size={64} alpha={st.loading ? 1 : 0} />
      <text x={960} y={540} mountX={0.5} mountY={0.5} fontFamily={uiFont()} fontSize={28} color={theme().os(0.8)}>
        {st.message}
      </text>
    </view>
  )
}
