import test from 'node:test'
import assert from 'node:assert/strict'
import { Profile, clock } from '../src/progress.js'

function emptySave() {
  const entries = new Map()
  globalThis.localStorage = {
    getItem: (key) => entries.get(key),
    setItem: (key, data) => entries.set(key, data),
  }
  return new Profile()
}
test('reloading keeps records, preferences, gear and one-time unlocks', () => {
  const p = emptySave()
  const awards = []
  const sim = { elapsed: 24, distance: 620, peakSpeed: 30 }
  p.recordTrick({ total: 810, combo: 4, spin: 540, perfect: true, grind: false })
  p.update(sim, (c) => awards.push(c.name))
  assert.equal(awards.length, 4)
  assert.equal(p.locked('board', 2), undefined)
  assert.equal(p.locked('outfit', 1), undefined)
  p.gear.outfit = 1
  p.gear.board = 2
  p.settings.weather = 'snow'
  p.save()
  const fromDisk = new Profile()
  assert.deepEqual(fromDisk.gear, { board: 2, outfit: 1, pants: 0, headwear: 0, lens: 0, pack: 0 })
  assert.equal(fromDisk.stats.score, 810)
  assert.equal(fromDisk.settings.weather, 'snow')
  fromDisk.update(sim, (c) => awards.push(c.name))
  assert.equal(awards.length, 4)
  assert.equal(fromDisk.stats.metres, 1240)
})
test('competition records select the best adjusted time, points and distance', () => {
  const p = emptySave()
  assert.equal(p.finish({ mode: 'race', elapsed: 65, penalty: 3, hits: 14 }), true)
  assert.equal(p.finish({ mode: 'race', elapsed: 63, penalty: 6, hits: 13 }), false)
  for (const n of [1500, 2000, 300]) {
    p.finish({ mode: 'trick', score: n })
    p.finish({ mode: 'endless', distance: n })
  }
  const saved = new Profile()
  assert.equal(saved.stats.race, 68)
  assert.equal(saved.stats.survival, 2000)
  assert.equal(saved.stats.attack, 2000)
  assert.equal(saved.stats.events, 8)
  assert.equal(clock(59.996), '01:00.00')
})
test('a browser blocking storage still allows progress in memory', () => {
  globalThis.localStorage = {
    getItem: () => {
      throw Error()
    },
    setItem: () => {
      throw Error()
    },
  }
  const p = new Profile()
  p.update({ distance: 501, peakSpeed: 21, elapsed: 61 }, () => {})
  assert.equal(p.persist, false)
  assert.equal(p.stats.metres, 501)
  assert.ok(p.unlocked.has('First tracks'))
})

test('pre-customization profiles retain unlocks and can save a mixed outfit', () => {
  emptySave()
  localStorage.setItem(
    'whiteout.profile.v1',
    JSON.stringify({
      gear: { board: 1, outfit: 1 },
      stats: { score: 12340 },
      unlocked: ['Fast line', 'First tracks'],
    }),
  )
  const profile = new Profile()
  assert.deepEqual(profile.gear, { board: 1, outfit: 1, pants: 0, headwear: 0, lens: 0, pack: 0 })
  assert.equal(profile.stats.score, 12340)
  assert.ok(!profile.locked('outfit', 1))
  assert.ok(profile.locked('outfit', 2))
  Object.assign(profile.gear, { pants: 5, headwear: 4, lens: 3, pack: 2 })
  profile.save()
  const copy = new Profile()
  assert.deepEqual(copy.gear, profile.gear)
  assert.deepEqual(copy.unlocked, profile.unlocked)
})
