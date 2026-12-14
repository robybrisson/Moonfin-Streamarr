// A thin client for the Indiearr API, reached directly over the LAN like
// streamarrApi.js. Every call returns null on failure instead of throwing, so
// Home simply shows no indie titles when Indiearr is absent. The address is
// auto-derived from the Jellyfin server host (same box in the common install)
// unless Settings overrides it.
import { getServerUrl } from './jellyfinApi.js'
import * as settings from '../state/settings.js'

const TIMEOUT_MS = 15000
const HEALTH_OK_TTL_MS = 5 * 60 * 1000
const HEALTH_FAIL_TTL_MS = 60 * 1000
const DISCOVER_TTL_MS = 10 * 60 * 1000

export const baseUrl = () => {
  const configured = String(settings.all().indiearrBaseUrl || '').trim().replace(/\/+$/, '')
  if (configured) return configured
  try {
    const server = new URL(getServerUrl() || '')
    return `${server.protocol}//${server.hostname}:8904`
  } catch (e) {
    return ''
  }
}

const request = async (path, { method = 'GET', body, timeoutMs = TIMEOUT_MS } = {}) => {
  const base = baseUrl()
  if (!base) return null
  const controller = typeof AbortController === 'undefined' ? null : new AbortController()
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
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

// Health is probed at most once per TTL — success and failure both cached,
// so a missing Indiearr costs one short probe a minute, not one per row.
let healthCache = { at: 0, ok: false, base: '' }
export const health = async () => {
  const base = baseUrl()
  const now = Date.now()
  const ttl = healthCache.ok ? HEALTH_OK_TTL_MS : HEALTH_FAIL_TTL_MS
  if (healthCache.base === base && now - healthCache.at < ttl) return healthCache.ok
  const got = await request('/api/health', { timeoutMs: 4000 })
  healthCache = { at: now, ok: !!(got && got.ok), base }
  return healthCache.ok
}

let discoverCache = { at: 0, base: '', candidates: null }
export const discover = async (limit = 200) => {
  const base = baseUrl()
  const now = Date.now()
  if (discoverCache.base === base && discoverCache.candidates && discoverCache.candidates.length >= limit && now - discoverCache.at < DISCOVER_TTL_MS) {
    return discoverCache.candidates
  }
  if (!(await health())) return []
  const got = await request(`/api/discover?limit=${limit}`)
  const candidates = got && Array.isArray(got.candidates) ? got.candidates : []
  discoverCache = { at: now, base, candidates }
  return candidates
}

export const follow = (candidateId) =>
  request('/api/follow', { method: 'POST', body: { candidate_id: candidateId } })

// An episode Indiearr has downloaded answers with its library path. One it hasn't answers,
// with `stream`, a live stream (status "streaming", stream_url) a few seconds in, and the
// library copy downloads behind it; without `stream` the server downloads before answering.
// Long timeout for that; caller shows progress text.
export const play = (candidateId, season, episode, { stream = false } = {}) =>
  request('/api/play', {
    method: 'POST',
    body: { candidate_id: candidateId, ...(season != null ? { season, episode } : {}), ...(stream ? { stream: true } : {}) },
    timeoutMs: 10 * 60 * 1000,
  })

export const episodes = (candidateId) =>
  request(`/api/series/${encodeURIComponent(candidateId)}/episodes`, { timeoutMs: 60000 })

export const series = () => request('/api/series')

export default { baseUrl, health, discover, follow, play, series, episodes }
