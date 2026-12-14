// A thin client for the Streamarr API, reached directly over the LAN — no Moonbase proxy,
// unlike seerrApi.js. Every call returns null on a network or HTTP failure instead of throwing,
// so callers show "Streamarr unavailable" rather than crashing the page. Why the last call
// failed is kept in lastError() / errorMessage(), so a caller can say more than "unavailable".
import $L from './i18n.js'
import { getApiKey, getServerUrl } from './jellyfinApi.js'
import * as settings from '../state/settings.js'
import { configuredBaseUrl, derivedBaseUrl, pollJob } from '../utils/streamarrJob.js'

export { DEFAULT_PORT, LEGACY_DEFAULT_URL, configuredBaseUrl, derivedBaseUrl } from '../utils/streamarrJob.js'

const TIMEOUT_MS = 15000

// How long playAndWait / resolveAndWait poll a buffering job before giving up. Longer than the
// server ever takes, so the server always has the last word: a race runs up to 5 minutes
// (race_max_seconds), then the winner buffers up to 2 more and Jellyfin picks it up. Giving up
// at 3 minutes showed "did not start in time" while the race was still going, and the stream
// it then found played to nobody.
const WAIT_TIMEOUT_MS = 480000
const POLL_MS = 1500

export const baseUrl = () => configuredBaseUrl(settings.all().streamarrBaseUrl) || derivedBaseUrl(getServerUrl())

let lastErr = null
// Why the most recent call failed: { kind: 'config' | 'network' | 'timeout' | 'auth' | 'http' | 'job', status?, message? },
// or null after a success.
export const lastError = () => lastErr

// A one-line, viewer-facing reason for the most recent failure.
export const errorMessage = (err = lastErr) => {
	if (!err) return $L('Streamarr could not be reached. Check that it is running and the Streamarr URL in Settings is right.')
	switch (err.kind) {
		case 'config':
			return $L('No Streamarr address. Set the Streamarr URL in Settings.')
		case 'auth':
			return $L('Streamarr did not accept your Jellyfin sign-in. Sign out of Jellyfin and back in, then try again.')
		case 'timeout':
			return $L('Streamarr took too long to answer.')
		case 'network':
			return $L('Streamarr could not be reached at {url}. Check that it is running and the Streamarr URL in Settings is right.').replace('{url}', baseUrl())
		default:
			return err.message || $L('Streamarr could not start this stream.')
	}
}

const request = async (path, { method = 'GET', body } = {}) => {
	const base = baseUrl()
	if (!base) {
		lastErr = { kind: 'config' }
		return null
	}
	const controller = typeof AbortController === 'undefined' ? null : new AbortController()
	let timedOut = false
	const timer = controller ? setTimeout(() => { timedOut = true; controller.abort() }, TIMEOUT_MS) : null
	const headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' }
	// Streamarr checks the Jellyfin session this app is signed in with, so there is no
	// separate Streamarr token to set up.
	const session = getApiKey()
	if (session) headers['X-Emby-Token'] = session
	try {
		const response = await fetch(`${base}${path}`, {
			method,
			headers,
			body: body ? JSON.stringify(body) : undefined,
			signal: controller ? controller.signal : undefined,
		})
		let data = null
		try {
			data = await response.json()
		} catch (e) {
			data = null
		}
		if (!response.ok) {
			lastErr = response.status === 401
				? { kind: 'auth', status: 401 }
				: { kind: 'http', status: response.status, message: data && data.error ? String(data.error) : '' }
			return null
		}
		lastErr = null
		return data
	} catch (e) {
		lastErr = { kind: timedOut ? 'timeout' : 'network' }
		return null
	} finally {
		if (timer) clearTimeout(timer)
	}
}

const query = (params) => {
	const parts = Object.entries(params)
		.filter(([, value]) => value !== undefined && value !== null && value !== '')
		.map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
	return parts.length ? `?${parts.join('&')}` : ''
}

// The id lookup the sheet and the player pass along. Only the fields the caller set ride along;
// an empty value is left out rather than sent as a blank.
const lookup = ({ imdb, tvdbId, season, episode, title, tmdbId } = {}) => ({
	imdb: imdb || undefined,
	tvdb_id: tvdbId || undefined,
	season: season || undefined,
	episode: episode || undefined,
	title: title || undefined,
	tmdb_id: tmdbId || undefined,
})

const preference = ({ preferGroup, preferQuality } = {}) => ({
	prefer_group: preferGroup || undefined,
	prefer_quality: preferQuality || undefined,
})

export const health = () => request('/api/health')

export const streams = ({ imdb, season, episode, title, movie, tmdbId } = {}) =>
	request(`/api/streams${query({
		imdb: imdb || undefined,
		season: season || undefined,
		episode: episode || undefined,
		title: title || undefined,
		movie: movie ? 1 : undefined,
		tmdb_id: tmdbId || undefined,
	})}`)

// movie: true for a film. The server routes on it (without it, a movie is read as an episode
// missing its season/episode and refused).
export const play = ({ imdb, tvdbId, season, episode, title, tmdbId, infoHash, preferGroup, preferQuality, dryRun, waitSeconds, async, movie } = {}) =>
	request('/api/play', {
		method: 'POST',
		body: {
			...lookup({ imdb, tvdbId, season, episode, title, tmdbId }),
			movie: movie || undefined,
			...preference({ preferGroup, preferQuality }),
			info_hash: infoHash || undefined,
			dry_run: dryRun || undefined,
			wait_seconds: waitSeconds || undefined,
			async: async || undefined,
		},
	})

export const resolve = ({ imdb, tvdbId, season, episode, title, tmdbId, preferGroup, preferQuality, async, movie } = {}) =>
	request(`/api/resolve${query({
		...lookup({ imdb, tvdbId, season, episode, title, tmdbId }),
		movie: movie ? 1 : undefined,
		...preference({ preferGroup, preferQuality }),
		async: async ? 1 : undefined,
	})}`)

export const prefetch = ({ imdb, tvdbId, season, episode, title, tmdbId, preferGroup, preferQuality } = {}) =>
	request('/api/prefetch', {
		method: 'POST',
		body: {
			...lookup({ imdb, tvdbId, season, episode, title, tmdbId }),
			...preference({ preferGroup, preferQuality }),
		},
	})

export const status = (jobId) => {
	if (!jobId) return Promise.resolve(null)
	return request(`/api/status${query({ job_id: jobId })}`)
}

// The final answer for a play/resolve that may have started in the background (see pollJob in
// utils/streamarrJob.js): the same shape a synchronous call returns, or null with lastError()
// saying why. onProgress(status) sees each poll (live stats); cancelled() stops quietly.
export const waitForJob = async (first, { onProgress, cancelled, timeoutMs = WAIT_TIMEOUT_MS, pollMs = POLL_MS } = {}) => {
	const out = await pollJob(first, { getStatus: status, onProgress, cancelled, timeoutMs, pollMs })
	if (out.ok) {
		if (out.polled) lastErr = null
		return out.result
	}
	if (out.reason === 'timeout') lastErr = { kind: 'job', message: $L('The stream did not start in time.') }
	else if (out.reason === 'failed') lastErr = { kind: 'job', message: out.error || '' }
	return null
}

// The live buffering numbers from a /api/status answer as two lines: who is connected and how
// fast it's coming in, then how much must still download before playback starts. Newer servers
// send the buffer target and ETA (buffer_target, buffer_left, start_eta); for an older one the
// target is estimated as fallbackNeedBytes. Empty lines before the torrent is known.
// "ready" / "starts in ~45s" / "starts in ~3m" / "starts in ~1h 10m"
export const startsIn = (seconds) => {
	const s = Math.floor(Number(seconds) || 0)
	if (s <= 0) return $L('ready')
	if (s < 60) return `${$L('starts in')} ~${s}s`
	if (s < 3600) return `${$L('starts in')} ~${Math.floor((s + 30) / 60)}m`
	return `${$L('starts in')} ~${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}

// A race-to-play status (job.race from /api/status) as lines: the search, then one line per
// stream in the race (★ on the one ahead) with its seeds, peers, speed and bytes so far.
export const raceLines = (race) => {
	if (!race || typeof race !== 'object') return []
	const found = Number(race.found) || 0
	const candidates = Array.isArray(race.candidates) ? race.candidates : []
	if (race.phase === 'searching' || !candidates.length) {
		let line = $L('Searching your indexers')
		if (found > 0) line += ` · ${found} ${$L('found')}`
		return [line]
	}
	// The top 3 (best first) with their progress, then one line counting the rest.
	const elapsed = Math.floor(Number(race.elapsed) || 0)
	let head = $L('Leading streams')
	if (race.phase === 'racing') head += ` · ${elapsed}s`
	const lines = [head]
	// The buffer the leading stream has so far, against what starting needs.
	const buf = race.buffer
	if (buf && typeof buf === 'object') {
		lines.push(`${$L('Buffered {done} of {need} needed to start').replace('{done}', formatSize(Number(buf.downloaded) || 0) || '0 MB').replace('{need}', formatSize(Number(buf.need) || 0))} · ${$L('leading stream')}`)
	}
	candidates.forEach((c) => {
		let name = [c.resolution, c.group].filter(Boolean).join(' ') || $L('stream')
		if (c.leading === true) name = `★ ${name}`
		const bits = [name, formatSpeed(c.dlspeed || 0) || '0 KB/s']
		const need = Number(c.need) || 0
		if (need > 0) bits.push(`${Math.min(100, Math.floor(((Number(c.downloaded) || 0) * 100) / need))}% ${$L('buffered')}`)
		if (c.keeps_up === false) bits.push($L('too slow to keep playing'))
		else if (c.eta != null) bits.push(startsIn(Number(c.eta)))
		else bits.push($L('no data yet'))
		if (c.good === true) bits.push('✓')
		lines.push(bits.join(' · '))
	})
	const others = Number(race.others) || 0
	const tail = [others > 0 ? `${others} ${$L('more trying')}` : '', found > 0 ? `${found} ${$L('found')}` : ''].filter(Boolean).join(' · ')
	if (tail) lines.push(tail)
	return lines
}

// How full the start buffer is, 0 to 1, for the bar: the leading stream's while racing, then
// the picked one's. null when nothing is known yet.
export const bufferFraction = (live, fallbackNeedBytes = 50 * 1024 * 1024) => {
	if (!live) return null
	const race = live.race
	let need
	let got
	if (race && typeof race === 'object' && race.phase !== 'picked') {
		if (!race.buffer) return null
		need = Number(race.buffer.need) || 0
		got = Number(race.buffer.downloaded) || 0
	} else {
		need = live.buffer_target != null ? Number(live.buffer_target) : fallbackNeedBytes
		got = live.buffer_left != null ? need - Number(live.buffer_left) : Number(live.downloaded) || 0
	}
	if (!(need > 0)) return null
	return Math.max(0, Math.min(1, got / need))
}

export const bufferLines = (live, fallbackNeedBytes = 50 * 1024 * 1024) => {
	if (!live) return { connected: '', buffer: '' }
	const seeds = Number(live.num_seeds) || 0
	const peers = Number(live.num_peers) || 0
	const swarm = (Number(live.swarm_seeds) || 0) + (Number(live.swarm_peers) || 0)
	let connected = $L('Connected to {seeds} seeds and {peers} peers').replace('{seeds}', seeds).replace('{peers}', peers)
	if (swarm > 0) connected += ' ' + $L('({count} in the swarm)').replace('{count}', swarm)
	connected += ` · ${formatSpeed(live.dlspeed || 0)}`
	const downloaded = Number(live.downloaded) || 0
	const target = live.buffer_target != null ? Number(live.buffer_target) : fallbackNeedBytes
	const left = live.buffer_left != null ? Number(live.buffer_left) : Math.max(0, target - downloaded)
	const done = Math.max(0, target - left)
	const speed = Number(live.dlspeed) || 0
	let eta = live.start_eta
	if (eta === undefined) eta = left <= 0 ? 0 : speed > 0 ? Math.ceil(left / speed) : null
	let buffer = $L('Buffered {done} of {need} needed to start').replace('{done}', formatSize(done) || '0 B').replace('{need}', formatSize(target) || '0 B')
	if (left <= 0) buffer += ` · ${$L('almost ready')}`
	else if (eta == null) buffer += ` · ${$L('waiting for data')}`
	else buffer += ` · ${(eta >= 60 ? $L('about {m}m {s}s to go').replace('{m}', Math.floor(eta / 60)).replace('{s}', eta % 60) : $L('about {s}s to go').replace('{s}', eta))}`
	return { connected, buffer }
}

// The buffering stats from a /api/status answer as one line, or '' before the torrent is known.
export const progressNote = (st) => {
	const lines = bufferLines((st && st.live) || null)
	return [lines.connected, lines.buffer].filter(Boolean).join(' · ')
}

// play / resolve in the background, then wait for the stream: the request itself returns in
// seconds, so a slow torrent can't hit the 15-second request timeout.
export const playAndWait = async (args, opts) => waitForJob(await play({ ...args, async: true }), opts)
export const resolveAndWait = async (args, opts) => waitForJob(await resolve({ ...args, async: true }), opts)

export const episodes = (tvdbId) => {
	if (!tvdbId) return Promise.resolve(null)
	return request(`/api/episodes${query({ tvdb_id: tvdbId })}`)
}

export const seek = ({ jobId, infoHash, positionSeconds, durationSeconds } = {}) =>
	request('/api/seek', {
		method: 'POST',
		body: {
			job_id: jobId || undefined,
			info_hash: infoHash || undefined,
			position_seconds: positionSeconds,
			duration_seconds: durationSeconds,
		},
	})

export const formatSize = (bytes) => {
	const n = Number(bytes)
	if (!Number.isFinite(n) || n < 0) return ''
	if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`
	if (n >= 1e6) return `${(n / 1e6).toFixed(1)} MB`
	if (n >= 1e3) return `${Math.round(n / 1e3)} KB`
	return `${Math.round(n)} B`
}

export const formatSpeed = (bytesPerSec) => {
	const n = Number(bytesPerSec)
	if (!Number.isFinite(n) || n < 0) return ''
	if (n >= 1e6) return `${(n / 1e6).toFixed(1)} MB/s`
	if (n >= 1e3) return `${Math.round(n / 1e3)} KB/s`
	return `${Math.round(n)} B/s`
}

export default {
	baseUrl,
	lastError,
	errorMessage,
	health,
	streams,
	play,
	resolve,
	playAndWait,
	resolveAndWait,
	waitForJob,
	progressNote,
	bufferLines,
	raceLines,
	prefetch,
	status,
	episodes,
	seek,
	formatSize,
	formatSpeed,
}
