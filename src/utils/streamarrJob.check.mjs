import assert from 'node:assert/strict'
import { LEGACY_DEFAULT_URL, configuredBaseUrl, derivedBaseUrl, pollJob } from './streamarrJob.js'

// Address: derived from the Jellyfin host, port 8902.
assert.equal(derivedBaseUrl('http://10.0.0.5:8096'), 'http://10.0.0.5:8902')
assert.equal(derivedBaseUrl('https://media.home.lan/jellyfin'), 'http://media.home.lan:8902')
assert.equal(derivedBaseUrl('http://[fd00::5]:8096'), 'http://[fd00::5]:8902')
assert.equal(derivedBaseUrl(''), '')
assert.equal(derivedBaseUrl('not a url'), '')

// A typed address wins; the legacy default counts as unset.
assert.equal(configuredBaseUrl('http://nas:8902/'), 'http://nas:8902')
assert.equal(configuredBaseUrl(LEGACY_DEFAULT_URL), '')
assert.equal(configuredBaseUrl('  '), '')
assert.equal(configuredBaseUrl(undefined), '')

const noWait = async () => {}
const run = (first, statuses, opts = {}) => {
	const seen = []
	let i = 0
	return pollJob(first, {
		getStatus: async (id) => { seen.push(id); return statuses[Math.min(i++, statuses.length - 1)] },
		wait: noWait,
		...opts,
	}).then((out) => ({ out, seen }))
}

// Not a background job: final as it is.
{
	const { out, seen } = await run({ stream_url: 'http://x', job_id: 1 }, [])
	assert.deepEqual(out, { ok: true, result: { stream_url: 'http://x', job_id: 1 }, polled: false })
	assert.equal(seen.length, 0)
}
assert.deepEqual((await run(null, [])).out, { ok: false, reason: 'none' })

// Buffering, then ready: shaped like a sync answer.
{
	const progress = []
	const { out, seen } = await run({ job_id: 7, state: 'buffering' }, [
		{ state: 'buffering', live: { dlspeed: 1 } },
		null,
		{ state: 'ready', status: 'streamable', stream_url: 'http://s/f.mkv', result: { info_hash: 'ab', stream_url: 'http://s/f.mkv' } },
	], { onProgress: (st) => progress.push(st.state) })
	assert.equal(out.ok, true)
	assert.equal(out.result.stream_url, 'http://s/f.mkv')
	assert.equal(out.result.job_id, 7)
	assert.equal(out.result.info_hash, 'ab')
	assert.deepEqual(seen, [7, 7, 7])
	assert.deepEqual(progress, ['buffering', 'ready'])
}

// Library hit after buffering.
{
	const { out } = await run({ job_id: 2, state: 'buffering' }, [{ state: 'ready', source: 'library', jellyfin_item_id: 'abc', result: { source: 'library' } }])
	assert.equal(out.result.source, 'library')
	assert.equal(out.result.jellyfin_item_id, 'abc')
}

// Failed carries the server's reason.
assert.deepEqual((await run({ job_id: 3, state: 'buffering' }, [{ state: 'failed', error: 'no seeds' }])).out, { ok: false, reason: 'failed', error: 'no seeds' })

// Cancelled stops without polling further.
{
	const { out, seen } = await run({ job_id: 4, state: 'buffering' }, [{ state: 'buffering' }], { cancelled: () => true })
	assert.deepEqual(out, { ok: false, reason: 'cancelled' })
	assert.equal(seen.length, 0)
}

// The deadline bounds the wait.
{
	let t = 0
	const { out } = await run({ job_id: 5, state: 'buffering' }, [{ state: 'buffering' }], { now: () => (t += 1000), timeoutMs: 5000 })
	assert.deepEqual(out, { ok: false, reason: 'timeout' })
}
