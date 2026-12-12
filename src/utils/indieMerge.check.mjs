import assert from 'node:assert/strict'
import { indieCardItem, indieLanguageRank, mergeIndieIntoRow, searchIndieCandidates, sortIndieCandidates, youtubeNetworkItem } from './indieMerge.js'

const cand = (id, extra = {}) => ({ id, title: `Show ${id}`, rating: 50, genres: ['Sci-Fi'], ...extra })
const seerr = (n) => Array.from({ length: n }, (_, i) => ({ Id: `seerr-${i}`, Name: `Seerr ${i}` }))

// Language demotion: en/fr first, unknown Latin next, other/non-Latin last.
assert.equal(indieLanguageRank(cand(1, { language: 'en' })), 0)
assert.equal(indieLanguageRank(cand(1, { language: 'fr' })), 0)
assert.equal(indieLanguageRank(cand(1, { language: 'ko' })), 2)
assert.equal(indieLanguageRank(cand(1, { title: '침향' })), 2)
assert.equal(indieLanguageRank(cand(1)), 1)

const sorted = sortIndieCandidates([
  cand('ko', { language: 'ko', rating: 99 }),
  cand('en-low', { language: 'en', rating: 40 }),
  cand('en-high', { language: 'en', rating: 80 }),
  cand('followed', { language: 'en', rating: 100, followed: true }),
])
assert.deepEqual(sorted.map((c) => c.id), ['en-high', 'en-low', 'ko'], 'followed excluded, language demotes')
const withFollowed = sortIndieCandidates([
  cand('en-high', { language: 'en', rating: 80 }),
  cand('followed', { language: 'en', rating: 100, followed: true }),
], true)
assert.deepEqual(withFollowed.map((c) => c.id), ['followed', 'en-high'], 'catalogue keeps followed for In Library badge')

// Merge: cap at one third, first slot stays Seerr, Seerr order preserved.
const merged = mergeIndieIntoRow(seerr(20), Array.from({ length: 30 }, (_, i) => cand(i, { language: 'en', rating: 90 - i })), { limit: 20 })
assert.equal(merged.length, 20)
assert.equal(merged[0].Id, 'seerr-0')
const indie = merged.filter((it) => it._indiearr)
assert.equal(indie.length, 6, 'floor(20/3) indie cards')
assert.deepEqual(
  merged.filter((it) => !it._indiearr).map((it) => it.Id),
  seerr(14).map((it) => it.Id),
  'Seerr order preserved'
)
assert.equal(indie[0]._indieCandidate.id, 0, 'best indie first')

// Genre filter narrows the pool.
const drama = mergeIndieIntoRow(seerr(20), [cand('a', { genres: ['Drama'] }), cand('b', { genres: ['Comedy'] })], { limit: 20, genres: ['comedy'] })
assert.deepEqual(drama.filter((it) => it._indiearr).map((it) => it._indieCandidate.id), ['b'])

// Empty inputs degrade to the plain row.
assert.deepEqual(mergeIndieIntoRow(seerr(5), [], { limit: 20 }).length, 5)
assert.deepEqual(mergeIndieIntoRow([], [cand(1)], { limit: 20 }), [])

// Card shape + YouTube tile.
const card = indieCardItem(cand('x', { poster: 'http://img/p.jpg', year: 2026, rating: 77.3 }))
assert.equal(card.Id, 'indiearr-x')
assert.equal(card._externalPosterUrl, 'http://img/p.jpg')
assert.equal(card.CommunityRating, 7.7)
assert.equal(youtubeNetworkItem().Name, 'YouTube')
assert.equal(youtubeNetworkItem()._indieNetwork, true)

// Search: token match on title/creator, followed excluded, exact title first.
const found = searchIndieCandidates([
  cand('bone', { title: 'The Chronicles of Bone', creator: 'Kavan the Kid', rating: 77 }),
  cand('echo', { title: 'Echo Hunter', creator: 'Kavan the Kid', rating: 60 }),
  cand('followed', { title: 'Bone Followed', followed: true, rating: 99 }),
  cand('exact', { title: 'Bone', rating: 10 }),
], 'bone')
assert.deepEqual(found.map((c) => c.id), ['exact', 'bone'])
assert.deepEqual(searchIndieCandidates([cand('echo', { title: 'Echo Hunter', creator: 'Kavan the Kid' })], 'kavan').map((c) => c.id), ['echo'])
assert.deepEqual(searchIndieCandidates([cand(1)], 'x'), [])

console.log('indieMerge ok')
