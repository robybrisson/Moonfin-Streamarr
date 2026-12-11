// A thin client for the Streamarr API, reached directly over the LAN — no Moonbase proxy,
// unlike seerrApi.js. Every call returns null on a network or HTTP failure instead of throwing,
// so callers show "Streamarr unavailable" rather than crashing the page.
import { defaultSettings } from '../context/defaultSettings.js'
import * as settings from '../state/settings.js'

const TIMEOUT_MS = 15000

export const baseUrl = () => {
	const configured = settings.all().streamarrBaseUrl || defaultSettings.streamarrBaseUrl || ''
	return String(configured).replace(/\/+$/, '')
}

const request = async (path, { method = 'GET', body } = {}) => {
	const base = baseUrl()
	if (!base) return null
	const controller = typeof AbortController === 'undefined' ? null : new AbortController()
	const timer = controller ? setTimeout(() => controller.abort(), TIMEOUT_MS) : null
	try {
		const response = await fetch(`${base}${path}`, {
			method,
			headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
			body: body ? JSON.stringify(body) : undefined,
			signal: controller ? controller.signal : undefined,
		})
		if (!response.ok) return null
		try {
			return await response.json()
		} catch (e) {
			return null
		}
	} catch (e) {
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

export const play = ({ imdb, tvdbId, season, episode, title, tmdbId, infoHash, preferGroup, preferQuality, dryRun, waitSeconds } = {}) =>
	request('/api/play', {
		method: 'POST',
		body: {
			...lookup({ imdb, tvdbId, season, episode, title, tmdbId }),
			...preference({ preferGroup, preferQuality }),
			info_hash: infoHash || undefined,
			dry_run: dryRun || undefined,
			wait_seconds: waitSeconds || undefined,
		},
	})

export const resolve = ({ imdb, tvdbId, season, episode, title, tmdbId, preferGroup, preferQuality } = {}) =>
	request(`/api/resolve${query({
		...lookup({ imdb, tvdbId, season, episode, title, tmdbId }),
		...preference({ preferGroup, preferQuality }),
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
	health,
	streams,
	play,
	resolve,
	prefetch,
	status,
	episodes,
	seek,
	formatSize,
	formatSpeed,
}
