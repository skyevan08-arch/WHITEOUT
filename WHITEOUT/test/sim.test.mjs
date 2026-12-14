// Run with node --test test/sim.test.mjs. No WebGL or browser required.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Sim } from '../src/sim.js'
import { height, parkInRect, trail } from '../src/terrain.js'

const dt = 1 / 120

// Use production terrain and terrain parks. Inject an obstacle only if
// the test targets a specific collision, so scenery changes don't alter it.
function run(mode = 'free', board = 0, obstacles = []) {
  const log = []
  const sim = new Sim(
    {
      nearby(x, s, r) {
        return [...parkInRect(x - r, s - r - 18, x + r, s + r + 14), ...obstacles]
      },
    },
    (event, data) => log.push({ event, ...data }),
  )
  sim.reset(mode, board)
  function ride(seconds, ...keys) {
    const input = new Set(keys)
    for (let frame = 0; frame < Math.round(seconds / dt); frame++) sim.step(dt, input)
  }
  return { sim, ride, events: (type) => log.filter((e) => e.event === type) }
}

test('speed responds to leaning, tucking, board selection and braking', () => {
  const coast = run(),
    lean = run(),
    tuck = run(),
    fast = run('free', 1)
  coast.ride(2.0)
  lean.ride(2.0, 'KeyW')
  tuck.ride(2.0, 'KeyW', 'ShiftRight')
  fast.ride(2.0, 'KeyW', 'ShiftLeft')
  assert.ok(coast.sim.speed > 6)
  assert.ok(lean.sim.speed > coast.sim.speed)
  assert.ok(tuck.sim.speed > lean.sim.speed)
  assert.ok(fast.sim.speed > tuck.sim.speed)
  fast.ride(2.2, 'KeyX')
  assert.equal(fast.sim.speed, 0)
  assert.ok(fast.sim.brake > 0.99)
  fast.ride(1, 'KeyW')
  assert.ok(fast.sim.speed > 3)
})

test('opposite carves, edge response, turning momentum and reset', () => {
  const a = run(),
    d = run(),
    agile = run('free', 2)
  a.ride(0.44, 'KeyA')
  d.ride(0.44, 'KeyD')
  agile.ride(0.44, 'KeyD')
  assert.ok(a.sim.x < 0 && d.sim.x > 0)
  assert.ok(agile.sim.x > d.sim.x)
  const x = a.sim.x
  a.ride(0.04)
  assert.ok(a.sim.x < x)
  a.ride(2, 'KeyA', 'KeyW')
  assert.ok(a.sim.x < -16) // free of the marked trail
  const { distance, elapsed, s } = a.sim
  a.sim.recover()
  assert.equal(a.sim.x, trail(s))
  assert.equal(a.sim.s, s)
  assert.equal(a.sim.distance, distance)
  assert.equal(a.sim.elapsed, elapsed)
  assert.equal(a.events('recover').length, 1)
})

test('releasing a turn holds the chosen line through the kicker and landing', () => {
  for (const [key, sign] of [
    ['KeyA', -1],
    ['KeyD', 1],
  ]) {
    const { sim, ride, events } = run()
    ride(0.05, key)
    const { x, s, heading } = sim
    assert.ok(sign * heading > 0.02 && sign * heading < 0.09)
    ride(5.5, 'KeyW', 'ShiftLeft')
    assert.ok(events('jump')[0].ramp)
    assert.ok(events('land').length > 0)
    assert.equal(sim.heading, heading)
    assert.ok(Math.abs(sim.x - x - (sim.s - s) * Math.tan(heading)) < 1e-8)
  }
})

test('traverses persist after edge release and reverse on the first opposite input', () => {
  const { sim, ride } = run()
  ride(0.42, 'KeyD')
  const right = sim.heading
  assert.ok(right > 0.5)
  ride(1.25)
  assert.equal(sim.heading, right)
  ride(dt, 'KeyA')
  assert.ok(sim.heading < right)
  ride(0.7, 'KeyA')
  const left = sim.heading
  assert.ok(left < -0.25)
  ride(0.8, 'KeyX')
  assert.equal(sim.heading, left)
})

test('one-frame inputs rotate 180, change stance, and chain perfect landings', () => {
  const { sim, ride, events } = run()
  ride(dt, 'Space', 'KeyA')
  ride(1.2)
  assert.equal(sim.switchStance, true)
  const first = events('trick')[0]
  assert.equal(first.spin, 180)
  assert.equal(first.perfect, true)
  assert.equal(first.combo, 1)
  ride(dt, 'Space', 'KeyA')
  ride(1.2)
  assert.equal(sim.switchStance, false)
  const second = events('trick')[1]
  assert.equal(second.name, 'BS 180')
  assert.equal(second.combo, 2)
  assert.ok(second.points > first.points)
  assert.equal(sim.score, first.points + second.points)
  ride(6.3, 'KeyX')
  assert.equal(sim.combo, 1)
  assert.equal(sim.comboTime, 0)
})

test('perfect landing bonus depends on a stable landing', () => {
  const centered = run(),
    edging = run()
  centered.ride(dt, 'Space', 'KeyA')
  centered.ride(1.3)
  edging.ride(dt, 'Space')
  edging.ride(0.76)
  edging.ride(0.54, 'KeyA')
  assert.equal(centered.events('trick')[0].perfect, true)
  assert.equal(edging.events('trick')[0].perfect, false)
  assert.ok(centered.sim.score > edging.sim.score)
})

for (const [key, name] of [
  ['KeyW', 'Frontflip'],
  ['KeyS', 'Backflip'],
]) {
  test('simultaneous 360, ' + name + ' and grab trigger one special', () => {
    const { ride, events, sim } = run()
    ride(dt, 'Space')
    ride(0.91, 'KeyD', key, 'KeyF')
    assert.equal(sim.trick, 'BS 360 + ' + name + ' + Indy Grab')
    assert.ok(sim.airborne)
    ride(0.4, 'KeyD', key, 'KeyF')
    const result = events('trick')[0]
    assert.equal(result.spin, 360)
    assert.equal(result.flips, 1)
    assert.equal(result.grab, true)
    assert.equal(events('special').length, 1)
    assert.equal(events('jump').length, 1)
    assert.ok(!sim.airborne)
  })
}

test('kicker launches automatically and popping near the lip adds rotation time', () => {
  const natural = run(),
    pop = run()
  natural.ride(3.43, 'KeyW', 'ShiftLeft')
  natural.ride(1.58, 'KeyA')
  assert.ok(natural.events('jump')[0].ramp)
  assert.equal(natural.events('trick')[0].spin, 540)
  pop.ride(2.3, 'KeyW', 'ShiftLeft')
  pop.ride(0.75, 'KeyW', 'ShiftLeft', 'Space')
  pop.ride(1.47, 'ShiftLeft', 'KeyA')
  pop.ride(1.2)
  assert.equal(pop.events('trick')[0].spin, 720)
  assert.equal(pop.events('special').length, 1)
  assert.ok(pop.sim.score > natural.sim.score)
})

test('under-rotating flips and spins causes falls and loses the unlanded score', () => {
  for (const [key, delay] of [
    ['KeyW', 0.72],
    ['KeyA', 0.88],
  ]) {
    const { sim, ride, events } = run()
    ride(dt, 'Space')
    ride(delay)
    ride(0.45, key)
    assert.ok(sim.bailing)
    assert.equal(sim.score, 0)
    assert.equal(events('bail').length, 1)
    ride(1.6)
    assert.ok(!sim.bailing)
    assert.equal(sim.lives, 3)
    assert.ok(sim.speed > 0)
  }
})

test('auto-catch rail, stay on the bar and jump into a combo', () => {
  const rail = { type: 'rail', x: 0, s: 4, length: 13, y: height(0, 4) + 0.85, dy: -0.32 }
  const { sim, ride, events } = run('trick', 0, [rail])
  ride(1)
  assert.equal(sim.rail, rail)
  assert.equal(sim.trick, 'Boardslide')
  assert.ok(sim.grind > 0.9)
  ride(dt, 'Space')
  ride(1.5, 'KeyF', 'KeyA')
  assert.equal(events('rail').length, 1)
  const tricks = events('trick')
  assert.ok(tricks[0].grind)
  assert.equal(tricks[1].combo, 2)
  assert.equal(sim.rail, null)
  assert.ok(!sim.bailing)
})

test('timed mode stops once at 120s and reset clears run data', () => {
  const { sim, ride, events } = run('trick')
  ride(119.9, 'KeyW')
  assert.ok(!sim.finished)
  ride(3)
  assert.equal(sim.elapsed, 120)
  assert.equal(events('finish').length, 1)
  assert.ok(sim.finished && sim.score > 0)
  sim.reset('free', 2)
  assert.ok(!sim.finished)
  assert.equal(sim.score + sim.elapsed + sim.distance, 0)
})

test('endless consumes three lives from obstacle hits and locks the result', () => {
  const props = [6, 26, 58].map((s, i) => ({
    type: i === 1 ? 'rock' : 'tree',
    x: 0,
    s,
    y: height(0, s),
    radius: 1,
    height: 12,
  }))
  const { sim, ride, events } = run('endless', 0, props)
  ride(20, 'KeyW')
  assert.equal(sim.lives, 0)
  const bails = events('bail')
  assert.deepEqual(
    bails.map((e) => e.lives),
    [2, 1, 0],
  )
  assert.equal(bails[1].reason, 'Rock collision')
  assert.equal(events('finish').length, 1)
  assert.ok(sim.finished)
  const record = sim.distance
  sim.recover()
  ride(1)
  assert.equal(sim.lives, 0)
  assert.equal(sim.distance, record)
})

test('race crosses each gate once and collects 3s per miss', () => {
  const { sim, ride, events } = run('race')
  ride(100, 'KeyW', 'ShiftLeft')
  assert.ok(sim.finished)
  assert.equal(sim.gateIndex, 15)
  assert.ok(sim.hits > 0 && sim.hits < 15)
  assert.equal(sim.penalty, (15 - sim.hits) * 3)
  const gates = events('gate')
  assert.equal(gates.length, 15)
  assert.equal(
    gates.reduce((sum, g) => sum + g.penalty, 0),
    sim.penalty,
  )
  assert.equal(events('finish').length, 1)
  assert.ok(sim.s >= 1500 && sim.s < 1501)
})

function followTrail(sim) {
  const keys = new Set(['KeyW', 'ShiftLeft'])
  const neutral = new Set()
  // Aim two seconds ahead, then release the edge to hold that bearing.
  for (let n = 0; !sim.finished && n < 90 / dt; n++) {
    keys.delete('KeyA')
    keys.delete('KeyD')
    // Aim the board before leaving the snow. Once airborne, A/D spin
    // about the board normal and cannot redirect the flight path.
    if (sim.airborne) {
      sim.step(dt, neutral)
      continue
    }
    const ahead = Math.max(7, sim.speed * 2)
    const target = Math.atan2(trail(sim.s + ahead) - sim.x, ahead)
    const error = target - sim.heading
    if (Math.abs(error) > 0.022) keys.add(error > 0 ? 'KeyD' : 'KeyA')
    sim.step(dt, keys)
  }
}

test('the full racing line is achievable through player controls', () => {
  const { sim, events } = run('race')
  followTrail(sim)
  assert.equal(sim.hits, 15)
  assert.equal(sim.penalty, 0)
  assert.equal(events('finish').length, 1)
})

test('free mode can descend beyond a race finish with no time cap', () => {
  const { sim, ride } = run()
  ride(135, 'KeyW', 'ShiftLeft')
  assert.ok(sim.s > 2000 && sim.elapsed > 120)
  assert.ok(!sim.finished)
  assert.ok(Number.isFinite(sim.y) && Number.isFinite(sim.heading))
})

test('all boards can clear 15 gates and complete rail grinds in the generated forest', async () => {
  const { Scene } = await import('three')
  const { World } = await import('../src/world.js')
  const world = new World(new Scene())
  for (const board of [0, 1, 2]) {
    let bails = 0,
      slides = 0
    const sim = new Sim(world, (event, data) => {
      if (event === 'bail') bails++
      if (event === 'trick' && data.grind) slides++
    })
    sim.reset('race', board)
    followTrail(sim)
    assert.equal(sim.hits, 15)
    assert.equal(bails, 0)
    assert.ok(slides > 0)
    assert.ok(sim.finished && sim.elapsed < 90)
  }
})

test('S sets a deeper edge, follows the last turn and lets the rider change sides', () => {
  const turn = run(),
    cut = run()
  turn.ride(0.64, 'KeyA')
  cut.ride(0.16, 'KeyA')
  cut.ride(0.48, 'KeyS')
  assert.ok(cut.sim.carve < -0.95)
  assert.ok(cut.sim.heading < turn.sim.heading - 0.15)
  assert.ok(cut.sim.speed > 2 && cut.sim.speed < turn.sim.speed)
  assert.equal(cut.sim.brake, 0)
  cut.ride(0.7, 'KeyD', 'KeyS')
  assert.ok(cut.sim.heading > 1 && cut.sim.carve > 0.9)
  cut.ride(2, 'KeyX')
  assert.equal(cut.sim.speed, 0)
})

test('W builds a forward lean and more speed without applying a ground flip', () => {
  const glide = run(),
    drive = run()
  drive.ride(0.05, 'KeyW')
  assert.ok(drive.sim.lean > 0 && drive.sim.lean < 0.6)
  drive.ride(0.95, 'KeyW')
  glide.ride(1)
  assert.ok(drive.sim.lean > 0.97)
  assert.ok(drive.sim.speed > glide.sim.speed + 1)
  assert.equal(drive.sim.flip, 0)
  drive.ride(0.5)
  assert.ok(drive.sim.lean < 0.04)
})

test('fresh WASD taps in the air turn only the board and respect each direction', () => {
  for (const [key, axis, sign, name] of [
    ['KeyW', 'flip', -1, 'Frontflip'],
    ['KeyS', 'flip', 1, 'Backflip'],
    ['KeyA', 'spin', 1, 'FS 180'],
    ['KeyD', 'spin', -1, 'BS 180'],
  ]) {
    const r = run(),
      base = run()
    for (const q of [r, base]) {
      q.ride(dt, 'Space')
      q.ride(0.09)
    }
    r.ride(dt, key)
    r.ride(0.22)
    base.ride(0.22 + dt)
    assert.ok(r.sim[axis] * sign > 0.1)
    assert.equal(r.sim.heading, base.sim.heading)
    assert.equal(r.sim.x, base.sim.x)
    assert.equal(r.sim.s, base.sim.s)
    assert.equal(r.sim.carve, 0)
    assert.equal(r.sim.lean, 0)
    r.ride(1)
    assert.equal(r.events('trick')[0].name, name)
    assert.equal(r.events('bail').length, 0)
  }
})

test('a held spin carries angular speed through 180 then eases out for the landing', () => {
  const r = run()
  r.ride(dt, 'Space')
  r.ride(0.12)
  const increments = []
  for (let i = 0; i < 110; i++) {
    const was = r.sim.spin
    r.ride(dt, 'KeyA')
    increments.push(r.sim.spin - was)
  }
  const cruise = Math.max(...increments)
  assert.ok(increments[0] < cruise * 0.1)
  assert.ok(increments.slice(19, 80).every((d) => d > cruise * 0.98))
  assert.ok(Math.abs(increments.at(-1)) < 0.0001)
  assert.ok(Math.abs(r.sim.spin - 2 * Math.PI) < 0.001)
  r.ride(0.25)
  assert.equal(r.events('trick')[0].spin, 360)
})

test('a ground key can be released at takeoff, or deliberately held through a jump', () => {
  const short = run(),
    held = run(),
    auto = run()
  for (const q of [short, held]) {
    q.ride(0.5, 'KeyW')
    q.ride(0.05, 'Space', 'KeyW')
  }
  short.ride(1.3)
  held.ride(1.3, 'KeyW')
  assert.equal(short.events('trick')[0].flips, 0)
  assert.equal(held.events('trick')[0].name, 'Frontflip')
  auto.ride(5.5, 'KeyW', 'ShiftLeft')
  assert.equal(auto.events('trick')[0].flips, 0)
})

test('setting up a carve just before landing does not spoil the backflip', () => {
  const { ride, sim, events } = run()
  ride(dt, 'Space', 'KeyS')
  ride(0.25)
  assert.equal(sim.trick, 'Backflip')
  assert.equal(sim.score, 0)
  ride(0.68)
  assert.ok(sim.airborne)
  ride(0.5, 'KeyS', 'KeyA')
  assert.equal(events('bail').length, 0)
  assert.equal(events('trick')[0].name, 'Backflip')
  assert.ok(sim.carve < -0.9)
})

test('the crouch stays loaded indefinitely and only launches on release', () => {
  const r = run()
  r.ride(1, 'KeyX')
  r.ride(8, 'Space', 'KeyX')
  assert.equal(r.sim.charge, 1)
  assert.equal(r.events('jump').length, 0)
  r.ride(dt)
  assert.ok(r.sim.airborne)
  assert.equal(r.events('jump')[0].charge, 1)
  assert.equal(r.sim.charge, 0)
  r.ride(1.7)
  assert.equal(r.events('jump').length, 1)
  assert.equal(r.events('land').length, 1)
})

test('charging adds lift progressively and keeps held throttle neutral', () => {
  const heights = []
  for (const duration of [dt, 0.32, 0.625, 1.25]) {
    const r = run()
    r.ride(1.5 - duration, 'KeyW')
    r.ride(duration, 'Space', 'KeyW')
    r.ride(dt, 'KeyW')
    heights.push(r.sim.vy)
    r.ride(1.85, 'KeyW')
    if (duration > 0.3) assert.equal(r.events('trick')[0].flips, 0)
  }
  assert.ok(heights[0] < heights[1] && heights[1] < heights[2])
  assert.ok(heights[2] - heights[0] > 2.5)
  assert.ok(Math.abs(heights[2] - heights[3]) < 1e-5)
})

test('riding through a ramp lip automatically expends the charge just once', () => {
  const a = run(),
    b = run()
  a.ride(3.6, 'KeyW', 'ShiftLeft', 'Space')
  b.ride(3.6, 'KeyW', 'ShiftLeft')
  assert.equal(a.events('jump')[0].ramp, true)
  assert.equal(a.events('jump')[0].charge, 1)
  assert.ok(a.sim.vy > b.sim.vy + 8)
  a.ride(3.3)
  assert.equal(a.events('jump').length, 1)
  assert.equal(a.events('trick')[0].flips, 0)
})

test('canceling or resetting a loaded crouch does not trigger a stray jump', () => {
  const r = run()
  r.ride(0.8, 'Space')
  r.sim.cancelCharge()
  r.ride(0.1)
  r.ride(0.8, 'Space')
  r.sim.recover()
  r.ride(0.1)
  assert.equal(r.sim.charge, 0)
  assert.equal(r.events('jump').length, 0)
})

test('dedicated touch tricks can be held slightly ahead of a charged takeoff', () => {
  const r = run()
  r.ride(0.75, 'Space')
  r.ride(0.05, 'Space', 'SpinLeft', 'Backflip')
  r.ride(0.12, 'SpinLeft', 'Backflip')
  r.ride(1.8)
  assert.equal(r.events('trick')[0].name, 'FS 180 + Backflip')
})
