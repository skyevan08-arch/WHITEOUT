import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Rider } from '../src/rider.js'
import { Ride } from '../src/ride.js'
import { Sim } from '../src/sim.js'

// Only the snowboard's printed artwork needs Canvas. Exercise the real
// skeleton, bindings, geometry, pose solver and animation springs in Node.
function rig() {
  const paint = new Proxy(
    { measureText: () => ({ width: 1024 }) },
    {
      get: (ctx, prop) => ctx[prop] ?? (() => paint),
    },
  )
  globalThis.document = { createElement: () => ({ getContext: () => paint }) }
  let rider
  try {
    rider = new Rider()
  } finally {
    delete globalThis.document
  }
  let frame = 0
  function animate(action, frames) {
    for (let i = 0; i < frames; i++) {
      rider.pose({ time: ++frame / 60, dt: 1 / 60, speed: 20, ...action })
      for (const limb of rider.limbs) {
        for (const part of ['thigh', 'shin', 'upper', 'lower', 'hand']) {
          assert.ok(Math.abs(limb[part].scale.y - 1) < 1e-5, part + ' length changed')
        }
        const ankle = new Vector3(0, -0.412, 0)
          .applyQuaternion(limb.shin.quaternion)
          .add(limb.shin.position)
        assert.ok(ankle.distanceTo(limb.ankle) < 1e-5, 'boot slipped out of binding')
      }
    }
  }
  return { rider, animate }
}

test('lean and edge changes shift weight gradually with the boots planted', () => {
  const { rider, animate } = rig()
  animate({}, 60)
  const neutral = rider.head.position.clone()
  animate({ lean: 1 }, 1)
  assert.ok(rider.head.position.distanceTo(neutral) < 0.04)
  animate({ lean: 1 }, 29)
  assert.ok(rider.head.position.z < neutral.z - 0.18)
  assert.ok(rider.head.position.y < neutral.y - 0.1)
  animate({ lean: 1, steer: 1, carve: 1 }, 30)
  const right = rider.body.position.x
  animate({ lean: 1, steer: -1, carve: -1 }, 1)
  assert.ok(Math.abs(rider.body.position.x - right) < 0.05)
  animate({ lean: 1, steer: -1, carve: -1 }, 29)
  assert.ok(rider.body.position.x < right - 0.3)
})

test('a switch landing releases a grab without swapping hands mid-pose', () => {
  const { rider, animate } = rig()
  animate({ air: 1, airTime: 0.8, grab: 1 }, 30)
  const wrists = rider.limbs.map((l) => l.hand.position.clone())
  assert.ok(wrists[1].y < 0.18)
  animate({ compress: 1, switchStance: true }, 1)
  rider.limbs.forEach((l, i) => assert.ok(l.hand.position.distanceTo(wrists[i]) < 0.06))
  animate({ compress: 1, switchStance: true }, 20)
  const crouch = rider.body.position.y
  animate({ switchStance: true }, 60)
  assert.ok(rider.body.position.y > crouch + 0.1)
  assert.ok(rider.head.position.z > 0)
})

test('jump charge stays low over a ramp and releases into an asymmetric extension', () => {
  for (const switchStance of [false, true]) {
    const { rider, animate } = rig()
    const ground = { switchStance, lean: 1 }
    animate(ground, 30)
    const neutral = rider.head.position.y
    for (let frame = 1; frame <= 38; frame++) animate({ ...ground, charge: frame / 38 }, 1)
    assert.ok(rider.head.position.y < neutral - 0.36)
    animate({ ...ground, charge: 1 }, 24)
    const crouch = rider.body.position.y
    assert.ok(crouch < 0.42)
    for (let i = 0; i < 60; i++) {
      animate({ ...ground, charge: 1, load: i / 60, bump: Math.sin(i / 8) }, 1)
      assert.ok(Math.abs(rider.body.position.y - crouch) < 0.015)
    }
    for (let i = 1; i <= 48; i++) {
      const airTime = i / 60
      animate({ switchStance, airTime, air: 1 - Math.exp(-11 * airTime) }, 1)
      if (i === 1) assert.ok(rider.body.position.y < crouch + 0.04)
      if (i === 11) assert.ok(rider.body.position.y > crouch + 0.38)
    }
    const legs = rider.limbs.map((l) => l.thigh.position.distanceTo(l.ankle))
    const front = switchStance ? 1 : 0
    assert.ok(legs[front] > legs[1 - front] + 0.09)
  }
})

test('wind-up, combined rotations and landing keep the animated rig continuous', () => {
  const { rider, animate } = rig()
  animate({ charge: 1 }, 60)
  const trace = [rider.head, rider.body, ...rider.limbs.map((l) => l.hand)]
  const previous = trace.map((part) => part.position.clone())
  let maxLift = 0
  let lead = 0
  for (let i = 1; i <= 90; i++) {
    const airTime = i / 60
    const start = Math.min(1, airTime / 0.2)
    const end = Math.min(1, Math.max(0, (1.12 - airTime) / 0.2))
    const rate = start * end
    const wind = 4 * rate * (1 - rate) * (start < 1 ? 1 : -1)
    animate(
      {
        airTime,
        air: 1 - Math.exp(-11 * airTime),
        spinWind: wind,
        flipWind: -wind,
        spinRate: rate,
        flipRate: -rate,
        landing: Math.max(0, (airTime - 1.2) / 0.3),
      },
      1,
    )
    trace.forEach((part, j) => {
      assert.ok(part.position.distanceTo(previous[j]) < 0.15, 'joint jumped during rotation')
      previous[j].copy(part.position)
    })
    maxLift = Math.max(maxLift, rider.body.position.y)
    if (i === 8) lead = rider.head.rotation.y
    if (i === 39) assert.ok(rider.body.position.y < maxLift - 0.25)
  }
  assert.ok(lead > 1.4, 'head should lead the spin')
  animate({ compress: 0.9 }, 8)
  assert.ok(rider.body.position.y < maxLift - 0.19)
})

test('drawn angles take the short arc as flips wrap and the rider lands switch', () => {
  const sim = new Sim({ nearby: () => [] })
  const previous = { ...sim, yaw: -Math.PI + 0.02, flip: Math.PI * 2 - 0.02 }
  sim.switchStance = true
  const state = Ride.prototype.interpolate.call({
    sim,
    previous,
    display: Object.create(sim),
    accum: 1 / 240,
  })
  assert.ok(Math.abs(Math.sin(state.flip) + 0.01) < 0.0001)
  assert.ok(Math.cos(state.flip) > 0.99)
  assert.ok(Math.abs(Math.sin(state.spin) - 0.01) < 0.0001)
  assert.ok(Math.cos(state.spin) > 0.99)
})
