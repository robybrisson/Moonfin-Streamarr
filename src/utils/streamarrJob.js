// Pure helpers behind streamarrApi.js: the Streamarr address and the async-Play job wait. No
// imports, so checks can run them under node.

export const DEFAULT_PORT = 8902
// The address older builds shipped as the default. A saved value equal to it is treated as
// "not set", so existing installs move to the auto-derived address.
export const LEGACY_DEFAULT_URL = 'http://192.168.1.100:8902'

// The Streamarr address derived from a Jellyfin server URL: same host, port 8902 (the common
// install runs both on one box). Empty when there is no usable server URL.
export const derivedBaseUrl = (serverUrl) => {
	try {
		const server = new URL(serverUrl || '')
		if (!server.hostname) return ''
		const host = server.hostname.includes(':') && !server.hostname.startsWith('[') ? `[${server.hostname}]` : server.hostname
		return `http://${host}:${DEFAULT_PORT}`
	} catch (e) {
		return ''
	}
}

// The configured address, or '' when the setting is empty or still the legacy default.
export const configuredBaseUrl = (value) => {
	const configured = String(value || '').trim().replace(/\/+$/, '')
	return configured && configured !== LEGACY_DEFAULT_URL ? configured : ''
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

// Waits for a play/resolve answer that may be a background job. An answer that isn't buffering
// (a library hit, a sync answer from an older server, or null) is final as it is. A buffering
// job is polled with getStatus(jobId) until its state is ready or failed.
// Returns { ok: true, result, polled } — result shaped like a synchronous answer — or
// { ok: false, reason: 'failed' | 'timeout' | 'cancelled' | 'none', error }.
export const pollJob = async (first, { getStatus, onProgress, cancelled, timeoutMs = 180000, pollMs = 1500, wait = sleep, now = Date.now } = {}) => {
	if (!first) return { ok: false, reason: 'none' }
	if (first.state !== 'buffering') return { ok: true, result: first, polled: false }
	const jobId = first.job_id
	const deadline = now() + timeoutMs
	while (now() < deadline) {
		if (cancelled && cancelled()) return { ok: false, reason: 'cancelled' }
		await wait(pollMs)
		if (cancelled && cancelled()) return { ok: false, reason: 'cancelled' }
		const st = await getStatus(jobId)
		if (!st) continue // a missed poll; the deadline still bounds the wait
		if (onProgress) onProgress(st)
		if (st.state === 'ready') {
			const result = st.result || {}
			return {
				ok: true,
				polled: true,
				result: {
					...result,
					job_id: jobId,
					status: st.status,
					stream_url: st.stream_url || result.stream_url,
					source: st.source || result.source,
					jellyfin_item_id: st.jellyfin_item_id || result.jellyfin_item_id,
				},
			}
		}
		if (st.state === 'failed') return { ok: false, reason: 'failed', error: st.error || '' }
	}
	return { ok: false, reason: 'timeout' }
}
