// streamarr-fork: oldest-unwatched selection for a short OK on a season pill.
import assert from 'node:assert'
import { oldestUnwatchedIndex } from './seasonScrub.js'

const ep = (n, played, extra = {}) => ({ Type: 'Episode', IndexNumber: n, UserData: { Played: played }, ...extra })
assert.equal(oldestUnwatchedIndex([ep(1, true), ep(2, true), ep(3, false), ep(4, false)]), 2)
assert.equal(oldestUnwatchedIndex([ep(1, false)]), 0)
assert.equal(oldestUnwatchedIndex([ep(1, true), ep(2, true)]), 0, 'all watched lands on first')
assert.equal(oldestUnwatchedIndex([]), 0)
assert.equal(
  oldestUnwatchedIndex([ep(1, true), ep(2, false, { _virtual: true, PremiereDate: '2999-01-01' }), ep(3, false)], '2026-12-17'),
  2, 'unaired virtual episode skipped')
assert.equal(
  oldestUnwatchedIndex([ep(1, false, { _virtual: true, PremiereDate: '2026-12-01' })], '2026-12-17'),
  0, 'aired virtual episode counts')
console.log('seasonScrub checks passed')
