// Self-check for the season merge while a Details page draws from its card, before its record is in:
//   node --conditions=browser src/streamarr/detailsStreamarr.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const STUBS = {
  'services/seerrApi.js': `export const getImageUrl = () => ''`,
  'services/userDataSync.js': `export {}`,
  'services/parentalControls.js': `export const withoutBlockedItems = (x) => x`,
  'utils/virtualWatched.js': `export const readVirtualWatched = () => ({})
    export const virtualEpisodeWatched = () => false
    export const virtualSeasonWatched = () => false`,
  'streamarr/indieDetails.js': `export const createIndieActions = () => ({})`,
}
registerHooks({
  load(url, context, next) {
    const key = Object.keys(STUBS).find((k) => url.endsWith('/src/' + k))
    return key ? { format: 'module', source: STUBS[key], shortCircuit: true } : next(url, context)
  },
})
const { createDetailsStreamarr } = await import('./detailsStreamarr.js')
const merge = (m, L) => createDetailsStreamarr({ m, store: {}, modal: () => {}, paintSoon: () => {} }).mergedLists(L)

const lists = { seasons: [], seriesEpisodes: [] }
assert.equal(merge({ item: null, card: { Type: 'Series' } }, lists), lists, 'a card draws before the record and Seerr are in')
assert.equal(merge({ item: null, card: null }, lists), lists, 'nothing loaded yet is not an error')

const seerr = { mediaId: 1, details: { seasons: [{ seasonNumber: 1, episodeCount: 2 }] } }
assert.equal(merge({ item: { Type: 'Series' }, seerr }, lists).seasons.length, 1, "a show still gets Seerr's seasons")
