// node src/ui/components/modals/holdGuard.check.mjs
import assert from 'node:assert/strict'
import { holdGuard } from './holdGuard.js'

let t = 0
const clock = () => t

// Opened by a hold: the repeats are dropped, the release is dropped, then OK works.
let g = holdGuard(true, clock)
t = 80
assert.equal(g.down(), true)
t = 130
assert.equal(g.down(), true)
assert.equal(g.up(), true)
t = 900
assert.equal(g.down(), false)
assert.equal(g.up(), false)

// The key-up never came: a press after a pause no repeat leaves is a new one.
g = holdGuard(true, clock)
t = 950
assert.equal(g.down(), true)
t = 1400
assert.equal(g.down(), false)

// An IR remote's hold: press/release pairs ~100ms apart are all dropped, then OK works.
g = holdGuard(true, clock)
t = 1500
assert.equal(g.down(), true)
t = 1550
assert.equal(g.up(), true)
t = 1610
assert.equal(g.down(), true)
t = 1660
assert.equal(g.up(), true)
t = 1720
assert.equal(g.down(), true)
t = 1770
assert.equal(g.up(), true)
t = 2400
assert.equal(g.down(), false)
assert.equal(g.up(), false)

// Not opened by a hold: nothing is dropped.
g = holdGuard(false, clock)
assert.equal(g.down(), false)
assert.equal(g.up(), false)
console.log('holdGuard ok')
