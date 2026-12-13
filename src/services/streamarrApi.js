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

// How long playAndWait / resolveAndWait poll a buffering job before giving up.
const WAIT_TIMEOUT_MS = 180000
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

// One line of live buffering stats from a /api/status answer, or '' before the torrent is known.
export const progressNote = (st) => {
	const live = (st && st.live) || null
	if (!live) return ''
	const parts = []
	if (live.num_seeds != null) parts.push($L('{count} seeds').replace('{count}', live.num_seeds))
	const speed = formatSpeed(live.dlspeed)
	if (speed) parts.push(speed)
	if (live.downloaded != null) parts.push($L('{size} buffered').replace('{size}', formatSize(live.downloaded) || '0 B'))
	return parts.join(' · ')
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
	prefetch,
	status,
	episodes,
	seek,
	formatSize,
	formatSpeed,
}
