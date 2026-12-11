// Whether Streamarr answers on its configured base URL. The answer is kept per base URL, so
// changing the URL in settings asks again. Modeled on state/seerr.js checkSeerr, without the
// server/token keying — Streamarr needs no sign-in.
import * as streamarrApi from '../services/streamarrApi.js'

const NONE = {
	available: false,
	baseUrl: null,
}

let current = NONE
let checkedFor = ''
let pending = null

export const streamarrState = () => current

export const checkStreamarr = (force = false) => {
	const baseUrl = streamarrApi.baseUrl()
	if (!baseUrl) return Promise.resolve(NONE)
	if (!force && baseUrl === checkedFor && pending) return pending
	checkedFor = baseUrl
	pending = streamarrApi.health().then(
		(result) => {
			const state = { available: !!result, baseUrl }
			if (checkedFor === baseUrl) current = state
			return state
		},
		(e) => {
			console.warn('[streamarr] availability check failed', e)
			return NONE
		}
	)
	return pending
}
