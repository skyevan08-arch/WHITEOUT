// Distances are in metres. The physics plane is (x, s) with s = -worldZ.
// Rendering, frame-rate scaling, input collection and audio live outside Sim.
import { height, isIce, trail, gate, rampHeight } from './terrain.js'

const PI = Math.PI,
  TAU = 2 * PI,
  G = 12
const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n))
const damp = (value, goal, response, dt) => goal + (value - goal) * Math.exp(-response * dt)

const boards = [
  { drag: 1, edge: 1, turnTime: 1 },
  { drag: 0.81, edge: 0.93, turnTime: 1.03 },
  { drag: 1.07, edge: 1.22, turnTime: 0.87 },
]

// A spin unit is 180 degrees and a flip unit is a full turn. The first
// and last parts of a sequence use a smoothstep velocity ramp. Held
// rotations keep their angular momentum through each intermediate unit.
class Rotation {
  constructor(unit, duration) {
    this.unit = unit
    this.duration = duration
    this.angle = this.rate = this.count = this.dir = this.queue = this.key = 0
    this.elapsed = 0
    this.ease = (unit === PI ? 0.39 : 0.35) * duration
    this.wind = 0
  }

  launch(input, carried, deliberate, manual) {
    // Allow the rider to let go of a held ground key on takeoff. A fresh
    // tap with Space fires immediately. Never force a trick off a small lip.
    this.key = input
    // When the terrain launches us automatically, keep a held ground
    // input neutral until the player releases or changes it in midair.
    this.delay = carried ? (manual ? 0.13 : Infinity) : 0
    if (deliberate && !carried) this.queue = input
  }

  advance(dt, key, roomFor) {
    if (key !== this.key) {
      this.delay = 0
      // Just before touchdown a rider may already be setting up the next
      // turn. Keep that input for the snow instead of starting a new flip.
      if (key && roomFor(0.17)) this.queue = key
    }
    this.key = key
    this.delay -= dt
    if (!this.dir) {
      const safe = key && this.delay <= 0 && roomFor(this.duration + this.ease)
      this.dir = this.queue || (safe ? key : 0)
      this.queue = 0
      if (!this.dir) return
      this.elapsed = 0
      this.goal = 1
    }
    this.elapsed += dt
    let stop = this.goal * this.duration
    if (this.elapsed >= stop && !this.stopping) {
      const continuing = key === this.dir && !this.queue && roomFor(this.duration + this.ease)
      if (this.queue === this.dir || continuing) {
        this.goal++
        stop += this.duration
        this.queue = 0
      } else this.stopping = true
    }
    const t = this.elapsed
    // Exact integral of the ease profile, in seconds at cruise speed.
    const edge = Math.max(0, Math.min(t, stop + this.ease - t))
    const fraction = Math.min(1, edge / this.ease)
    const ramp = edge * fraction * fraction * (1 - 0.5 * fraction)
    const travel = t < this.ease ? ramp : t < stop ? t - this.ease / 2 : stop - ramp
    this.angle = (this.count + (this.dir * travel) / this.duration) * this.unit
    this.rate = this.dir * fraction * fraction * (3 - 2 * fraction)
    // Shoulders lead into rotation, then counter-rotate to spot the landing.
    this.wind = this.dir * (t < stop ? 1 : -1) * 4 * fraction * (1 - fraction)
    if (t >= stop + this.ease) {
      this.count += this.goal * this.dir
      this.angle = this.count * this.unit
      this.dir = this.rate = this.wind = 0
      this.stopping = false
    }
  }
}

export class Sim {
  constructor(world, emit = () => {}) {
    this.world = world
    this.emit = emit
    this.reset('free', 0)
  }

  reset(mode = 'free', boardIndex = 0) {
    this.mode = mode
    this.board = boards[boardIndex] || boards[0]
    this.finished = false
    this.lives = 3
    this.elapsed = this.distance = this.score = this.penalty = 0
    this.gateIndex = this.hits = this.peakSpeed = 0
    this._spawn(0, 0, 6)
  }

  _spawn(x, s, speed) {
    this.x = x
    this.s = s
    this.y = height(x, s)
    this.speed = speed
    this.peakSpeed = Math.max(this.peakSpeed, speed)
    this.heading = this.spin = this.flip = 0
    this.steer = this.tuck = this.brake = this.air = this.grab = this.grind = 0
    this.compress = this.fall = this.airTime = this.comboTime = 0
    this.combo = 1
    this.trick = ''
    this.airborne = this.switchStance = this.bailing = false
    this.onIce = isIce(x, s)
    this.rail = this._lastRail = null
    this._railTime = this._cooldown = 0
    this.cancelCharge()
    this._edge = 1
    this._spinKey = this._flipKey = 0
    this.lean = this.carve = this.spinRate = this.flipRate = 0
    this.spinWind = this.flipWind = 0
    this.landing = this.bump = this.load = 0
    this._cacheX = Infinity
    this._scan()
    this._slope()
    this.pitch = Math.atan(this._ds)
    this.roll = Math.atan(this._dx * Math.cos(this.pitch))
    this.vy = this._ds * speed
  }

  cancelCharge() {
    this.charge = 0
    this._release = false
    this._tapSpin = this._tapFlip = 0
  }

  // Reset onto a clear line at the same elevation band. Never advances
  // the clock, skips a gate, or replenishes a spent life.
  recover() {
    if (this.finished || this.lives <= 0) return
    this._spawn(trail(this.s), this.s, 6)
    this._cooldown = 0.75
    this.emit('recover', {})
  }

  _scan() {
    // Query the chunk index only after moving a few metres. The larger
    // query radius ensures tall rocks and rail endpoints aren't skipped.
    if ((this.x - this._cacheX) ** 2 + (this.s - this._cacheS) ** 2 < 9) return
    this._cacheX = this.x
    this._cacheS = this.s
    this._near = this.world.nearby(this.x, this.s, 10)
  }

  _rampAtBoard() {
    for (const f of this._near) {
      if (
        f.type === 'ramp' &&
        this.s <= f.s &&
        this.s > f.s - f.length &&
        Math.abs(this.x - f.x) < f.width / 2
      )
        return f
    }
    return null
  }

  // Measure the terrain across the footprint of a board, avoiding the
  // discontinuity just beyond a kicker's lip.
  _slope() {
    const x = this.x,
      s = this.s
    const ramp = this._rampAtBoard()
    const front = ramp ? Math.min(s + 0.48, ramp.s) : s + 0.48
    this._dx = clamp((height(x + 0.4, s) - height(x - 0.4, s)) / 0.8, -1.5, 1.5)
    this._ds = clamp((height(x, front) - height(x, s - 0.48)) / (front - s + 0.48), -1.5, 1.5)
    this._forward = this._ds * Math.cos(this.heading) + this._dx * Math.sin(this.heading)
    this._side = this._dx * Math.cos(this.heading) - this._ds * Math.sin(this.heading)
    return ramp
  }

  // Call at a fixed timestep. Keep elapsed game time independent of UI
  // timers and never schedule events that can escape into the next run.
  step(dt, keys) {
    if (this.finished) return
    this.elapsed += dt
    const startX = this.x,
      startS = this.s
    this._cooldown = Math.max(0, this._cooldown - dt)
    if (!this.airborne && !this.rail) {
      this.comboTime = Math.max(0, this.comboTime - dt)
      if (!this.comboTime) this.combo = 1
    }

    this._scan()
    this.onIce = isIce(this.x, this.s)
    this.compress = damp(this.compress, 0, 7.5, dt)
    const turn = Number(keys.has('KeyD')) - Number(keys.has('KeyA'))
    const forward = keys.has('KeyW')
    const cut = keys.has('KeyS')
    const grounded = !this.airborne && !this.bailing
    this._prevSpinKey = this._spinKey
    this._prevFlipKey = this._flipKey
    // The extra trick actions are independent touch buttons.
    this._touchSpin = Number(keys.has('SpinLeft')) - Number(keys.has('SpinRight'))
    this._touchFlip = Number(keys.has('Backflip')) - Number(keys.has('Frontflip'))
    this._spinKey = this._touchSpin || -turn
    this._flipKey = this._touchFlip || Number(cut) - Number(forward)
    // A crouch has no timeout. Preserve directional taps that began with
    // Space and ended before the first airborne frame.
    const held = keys.has('Space')
    this._release = grounded && !held && this.charge > 0
    if (grounded && held) {
      if (!this.charge) {
        this._tapSpin = this._spinKey !== this._prevSpinKey ? this._spinKey : 0
        this._tapFlip = this._flipKey !== this._prevFlipKey ? this._flipKey : 0
      }
      this.charge = Math.min(1, this.charge + dt / 0.62)
    }
    const brake = keys.has('KeyX') && grounded
    if (grounded && turn) this._edge = turn
    // S engages a deeper edge. Without new steering, finish the previous
    // turn. X skids broadside so it remains possible to come to a stop.
    const carving = grounded && cut && !brake
    const steer = grounded ? turn || (carving ? this._edge : 0) : 0
    this.steer = damp(this.steer, steer, this.onIce && grounded ? 6 : 11, dt)
    this.carve = damp(this.carve, carving ? this._edge : 0, 9, dt)
    this.brake = damp(this.brake, +brake, 11, dt)
    this.lean = damp(this.lean, +(grounded && forward && !cut && !brake), 8.5, dt)
    const tuck = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && !brake && !carving
    this.tuck = damp(this.tuck, +tuck, 6, dt)
    this.grind = damp(this.grind, this.rail ? 1 : 0, 15, dt)
    this.load = damp(this.load, 0, 8, dt)
    if (!this.airborne) {
      this.spinWind = damp(this.spinWind, 0, 17, dt)
      this.flipWind = damp(this.flipWind, 0, 17, dt)
      this.spinRate = damp(this.spinRate, 0, 12, dt)
      this.flipRate = damp(this.flipRate, 0, 12, dt)
      this.landing = damp(this.landing, 0, 12, dt)
    }
    const prevPitch = this.pitch
    if (this.bailing) this._tumble(dt)
    else if (this.rail) this._slide(dt)
    else if (this.airborne) this._fly(dt, keys)
    else this._carve(dt, steer, carving)
    const bend = grounded ? clamp((this.pitch - prevPitch) / (dt * 1.5), -1, 1) : 0
    this.bump = damp(this.bump, bend, 13, dt)

    this.distance += Math.hypot(this.x - startX, this.s - startS)
    this.peakSpeed = Math.max(this.peakSpeed, this.speed)
    if (!this.bailing && !this.rail) this._contact()
    if (this.mode === 'race') this._race(startX, startS, dt)
    if (this.mode === 'trick' && this.elapsed >= 120 - 1e-8) {
      this.elapsed = 120
      this._finish()
    }
  }

  _carve(dt, steer, carving) {
    const ice = this.onIce
    const ramp = this._slope()
    if (ramp) {
      const face = clamp(1 - (ramp.s - this.s) / ramp.length)
      this.load = damp(this.load, Math.sin(PI * face * 0.85), 18, dt)
    }
    const pressure = Math.abs(this.carve)
    // Integrate a turn rate only while an edge is engaged. Releasing the
    // key holds the exact line, even as the rider's weight settles back.
    if (steer) {
      const grip = this.board.edge * (ice ? 0.7 : 1) * (1 - 0.16 * this.tuck)
      const bite = 0.42 + 0.58 * Math.max(0, steer * this.steer)
      const rate = 1.85 - 0.4 * clamp((this.speed - 8) / 25) + (carving ? 3.4 * pressure : 0)
      this.heading = clamp(this.heading + steer * grip * bite * rate * dt, -1.45, 1.45)
    }

    // Project gravity onto the downhill tangent. Pumping recovers from
    // low speed; a tuck cuts drag, trading tighter turns for higher speed.
    const rise = this._forward
    const v = this.speed
    const gravity = (-9.81 * rise) / (1 + rise * rise)
    const pump = this.lean * 1.92 + 2.3 * clamp(1 - v / 8)
    const friction = (ice ? 0.08 : 0.47) + (ice ? 8.8 : 13.5) * this.brake
    const drag = this.board.drag * (0.00465 - 0.00124 * this.tuck) * (ice ? 0.78 : 1)
    const skid = (this.steer ** 2 + pressure * 1.85) * v * (ice ? 0.022 : 0.055)
    const accel = Math.max(gravity + pump, 2.5 - 1.2 * v) - friction - drag * v * v - skid
    this.speed = clamp(v + accel * dt, 0, 42)

    const pitch = Math.atan(rise)
    this.pitch = damp(this.pitch, pitch, 18, dt)
    this.roll = damp(
      this.roll,
      Math.atan(this._side * Math.cos(pitch)) - 0.14 * this.steer - 0.25 * this.carve,
      14,
      dt,
    )
    const skidYaw = -this._edge * this.brake * 1.22
    this.spin = damp(this.spin, skidYaw - this.carve * 0.16 - 0.1 * this.steer, 12, dt)
    this.flip = damp(this.flip, 0, 17, dt)
    this.grab = damp(this.grab, 0, 17, dt)
    this.air = damp(this.air, 0, 16, dt)

    const ds = this.speed * dt * Math.cos(this.heading)
    const dx = this.speed * dt * Math.sin(this.heading)
    const slopeSpeed = this.speed * rise
    const lip = ramp && this.s + ds >= ramp.s && rampHeight(ramp, this.x, this.s) > 0.27
    if (this._release || lip) {
      // At the physical edge of a jump the board must leave the snow.
      // Use a held charge here too, so a late release never loses the pop.
      const pop = this.charge ? 4 + 2.45 * clamp(this.speed / 5) + this._extraLift() : 0
      // Carry a kicker's tangent through the drop. A deliberate jump on
      // its face adds lift, but the steepest lips need no button press.
      const launch = lip ? clamp(slopeSpeed, -1, 6) : clamp(slopeSpeed, -15, 7)
      this._launch(launch + pop, !!ramp, true, this._release)
    } else if (!ramp && this.speed > 9 && this.vy - slopeSpeed > G * dt) {
      // A rounded ridge can fall away faster than gravity can hold the
      // board to it. Probe a little beyond the nose to filter out the tiny
      // powder ripples that would otherwise cause chatter.
      const t = 0.2
      const ahead = height(this.x + (dx * t) / dt, this.s + (ds * t) / dt)
      const ballistic = this.y + this.vy * t - 0.5 * G * t * t
      if (ballistic > ahead + 0.45 && this.vy > -18) {
        this._launch(Math.min(this.vy, 9), false, false)
      }
    }
    this.x += dx
    this.s += ds
    const ground = height(this.x, this.s)
    if (!this.airborne && this.y + slopeSpeed * dt - ground > 0.055) {
      this._launch(slopeSpeed, false, false)
    }
    if (this.airborne) this.y += this.vy * dt
    else {
      this.vy = slopeSpeed
      this.y = ground
    }
  }

  _extraLift() {
    const f = clamp((this.charge - 0.1) / 0.9)
    return 2.8 * f * f * (3 - 2 * f)
  }

  _launch(vy, ramp, deliberate, manual = false) {
    this.vy = vy
    this.airborne = true
    this._scorable = deliberate
    this.airTime = this._grabTime = 0
    this._exitSpin = this.spin
    this.flip = 0
    this._yaw = new Rotation(PI, 0.377 * this.board.turnTime)
    this._somersault = new Rotation(TAU, 0.655 * this.board.turnTime)
    const tap = manual && this.charge < 0.26
    const spin = this._spinKey || (tap ? this._tapSpin : 0)
    const flip = this._flipKey || (tap ? this._tapFlip : 0)
    const carriedSpin =
      !this._touchSpin && this._prevSpinKey === spin && !(tap && this._tapSpin === spin)
    const carriedFlip =
      !this._touchFlip && this._prevFlipKey === flip && !(tap && this._tapFlip === flip)
    this._yaw.launch(spin, carriedSpin, deliberate, tap)
    this._somersault.launch(flip, carriedFlip, deliberate, tap)
    const charge = this.charge
    this.cancelCharge()
    this.landing = 0
    this._special = false
    this.emit('jump', { ramp, charge })
  }

  _fly(dt, keys) {
    this.airTime += dt
    this.air = damp(this.air, 1, 11, dt)
    // Conserve horizontal momentum. Rotating the board changes its pose only.
    const vx = this.speed * Math.sin(this.heading)
    const vs = this.speed * Math.cos(this.heading)
    this.x += vx * dt
    this.s += vs * dt
    this.y += (this.vy - 0.5 * G * dt) * dt
    this.vy -= G * dt
    const ground = height(this.x, this.s)
    const clearance = this.y - ground
    const roomFor = (t) =>
      this.y + this.vy * t - 0.5 * G * t * t > height(this.x + vx * t, this.s + vs * t) + 0.12

    this._yaw.advance(dt, this._spinKey, roomFor)
    this._somersault.advance(dt, this._flipKey, roomFor)
    this._exitSpin = damp(this._exitSpin, 0, 13, dt)
    this.spinRate = this._yaw.rate
    this.flipRate = this._somersault.rate
    this.spinWind = this._yaw.wind
    this.flipWind = this._somersault.wind
    this.spin = this._yaw.angle + this._exitSpin
    this.flip = this._somersault.angle
    const grabbing = keys.has('KeyF')
    this.grab = damp(this.grab, +grabbing, 15, dt)
    if (grabbing) this._grabTime += dt
    const spin = Math.round(this.spin / PI)
    const flip = Math.round(this.flip / TAU)
    // Show the first rotation as the rider commits. Landing and points
    // still use the actual orientation at contact.
    if (this.airTime > 0.13)
      this.trick = this._name(
        spin || (Math.abs(this._yaw.angle) > 0.12 * PI ? this._yaw.dir : 0),
        flip || (Math.abs(this.flip) > 0.12 * TAU ? this._somersault.dir : 0),
      )
    if (
      !this._special &&
      (Math.abs(this.spin) >= 2.65 * PI ||
        Math.abs(this.flip) >= 1.7 * TAU ||
        (Math.abs(this.flip) >= 0.78 * TAU && spin))
    ) {
      this._special = true
      this.emit('special', {})
    }

    // Let the board float level in midair, then match the local slope on
    // descent. Player-controlled rotation remains fully independent.
    this._slope()
    const closing = this.speed * this._forward - this.vy
    this.landing = damp(
      this.landing,
      closing > 0 ? clamp(1 - clearance / (closing * 0.31 + 0.05)) : 0,
      19,
      dt,
    )
    const landing = this.landing
    const pitch = Math.atan(this._forward)
    this.pitch = damp(this.pitch, landing * pitch + (1 - landing) * 0.05, 5 + 12 * landing, dt)
    this.roll = damp(
      this.roll,
      landing * Math.atan(this._side * Math.cos(pitch)) - 0.11 * this.steer,
      8,
      dt,
    )
    if (clearance <= 0) this._land(ground, this._forward)
  }

  _name(spin, flip) {
    const parts = []
    if (spin) {
      const fs = spin > 0 !== this.switchStance
      parts.push((fs ? 'FS ' : 'BS ') + Math.abs(spin * 180))
    }
    if (flip) {
      const count = Math.abs(flip)
      const prefix = count === 1 ? '' : count === 2 ? 'Double ' : count + '× '
      parts.push(prefix + (flip > 0 ? 'Backflip' : 'Frontflip'))
    }
    if (this._grabTime >= 0.12) parts.push('Indy Grab')
    return parts.join(' + ') || 'Straight Air'
  }

  _land(y, slope) {
    this.y = y
    this.airborne = false
    this.trick = ''
    const spin = Math.round(this.spin / PI)
    const flip = Math.round(this.flip / TAU)
    this.spin -= spin * PI
    this.flip -= flip * TAU
    const spinError = Math.abs(this.spin),
      flipError = Math.abs(this.flip)
    const impact = clamp((this.speed * slope - this.vy) / 15)
    this.vy = this.speed * slope
    if (flipError > 1.06 || spinError > 0.97) {
      if (spin % 2) this.switchStance = !this.switchStance
      this._bail(flipError > 1.06 ? 'Under-rotated flip' : 'Caught an edge')
      return
    }

    const perfect =
      spinError < 0.14 &&
      flipError < 0.22 &&
      Math.abs(this.steer) < 0.5 &&
      Math.abs(Math.atan(slope) - this.pitch) < 0.28
    if (!perfect) this.speed *= 1 - 0.18 * Math.max(spinError, flipError)
    this.compress = clamp(0.23 + impact * 0.81)
    this.emit('land', { impact, perfect })

    const grab = this._grabTime >= 0.12
    if ((this._scorable && this.airTime > 0.25) || grab || spin || flip) {
      const base =
        40 +
        Math.floor(this.airTime * 20) * 5 +
        120 * Math.abs(spin) +
        320 * Math.abs(flip) +
        (grab ? 120 + Math.floor(this._grabTime * 60) : 0)
      this._bank(
        this._name(spin, flip),
        base,
        perfect,
        Math.abs(spin) * 180,
        Math.abs(flip),
        grab,
        false,
      )
    }
    if (spin % 2) this.switchStance = !this.switchStance
    this.airTime = 0
  }

  _bank(name, base, perfect, spin, flips, grab, grind) {
    this.combo = this.comboTime > 0 ? Math.min(8, this.combo + 1) : 1
    this.comboTime = 6
    const flow = 0.15 + 0.85 * clamp(this.speed / 5)
    const points = Math.round(base * flow * this.combo * (perfect ? 1.5 : 1))
    this.score += points
    this.emit('trick', { name, points, combo: this.combo, perfect, spin, flips, grab, grind })
  }

  _contact() {
    for (const obj of this._near) {
      const dx = this.x - obj.x
      const ds = this.s - obj.s
      if (obj.type === 'rail') {
        if (
          ds < 0 ||
          ds > obj.length - 1.5 ||
          Math.abs(dx) > 1.1 ||
          this.speed < 3 ||
          Math.abs(this.heading) > 0.78 ||
          obj === this._lastRail
        )
          continue
        const y = obj.y + obj.dy * ds
        if (this.airborne) {
          const falling = this.vy < obj.dy * this.speed
          if (!falling || this.y > y + 0.24 || this.y < y - 0.6) continue
          this._land(y, obj.dy)
          if (this.bailing) return
        } else if (ds > 1.5 || Math.abs(this.y - y) > 1.45) continue
        this.rail = this._lastRail = obj
        this._railTime = 0
        this._entry = ds
        this.y = y
        this.trick = 'Boardslide'
        this.emit('rail', {})
        return
      }
      if (this._cooldown > 0 || (obj.type !== 'rock' && obj.type !== 'tree')) continue
      const radius = obj.radius + 0.18
      if (dx * dx + ds * ds < radius * radius && this.y < obj.y + obj.height) {
        this._bail(obj.type === 'tree' ? 'Tree collision' : 'Rock collision')
        return
      }
    }
  }

  _slide(dt) {
    const bar = this.rail
    this._railTime += dt
    this.speed = clamp(this.speed + (-8 * bar.dy - 0.0042 * this.speed ** 2) * dt, 4, 42)
    this.s += this.speed * dt
    this.x = damp(this.x, bar.x, 25, dt)
    this.heading = damp(this.heading, 0, 16, dt)
    this.roll = damp(this.roll, 0.06 * Math.sin(this._railTime * 6), 9, dt)
    this.pitch = damp(this.pitch, Math.atan(bar.dy), 18, dt)
    this.y = bar.y + bar.dy * (this.s - bar.s)
    this.vy = this.speed * bar.dy
    this.spin = damp(this.spin, PI * 0.5, 18, dt)
    this.flip = damp(this.flip, 0, 18, dt)
    this.grab = damp(this.grab, 0, 16, dt)
    this.air = damp(this.air, 0, 12, dt)

    const end = this.s >= bar.s + bar.length
    const jump = this._release || (end && this.charge > 0)
    if (!end && !jump && !(this._railTime > 0.26 && (this.brake > 0.6 || Math.abs(this.steer) > 0.8)))
      return
    const length = Math.min(this.s - bar.s, bar.length) - this._entry
    if (length > 1) this._bank('Boardslide', Math.round(length * 25), false, 0, 0, false, true)
    this.rail = null
    this.trick = ''
    this._launch(this.vy + (jump ? 6.2 + this._extraLift() : 1.2), false, jump, this._release)
  }

  _bail(reason) {
    this.cancelCharge()
    this.bailing = true
    this.airborne = false
    this.rail = null
    this.trick = ''
    this.combo = 1
    this.fall = 0.001
    this.comboTime = this.airTime = 0
    this.spin -= TAU * Math.round(this.spin / TAU)
    this.flip -= TAU * Math.round(this.flip / TAU)
    this._fallSide = Math.sign(this.spin || -this.steer || 1)
    this.vy = Math.min(this.vy, 0)
    this.speed *= 0.53
    if (this.mode === 'endless') this.lives--
    this.emit('bail', { reason, lives: this.lives })
  }

  _tumble(dt) {
    this.speed = damp(this.speed, 1, 2.2, dt)
    this.x += Math.sin(this.heading) * this.speed * dt
    this.s += Math.cos(this.heading) * this.speed * dt
    this.vy -= G * dt
    const ground = height(this.x, this.s)
    this.y = Math.max(ground, this.y + this.vy * dt)
    // Retain the failed rotation at impact, then skid broadside as the
    // rider folds. Never stand up in midair after clipping a tall pine.
    this.fall = clamp(this.fall + dt / 1.42, 0, this.y > ground + 0.2 ? 0.68 : 1)
    const skid = this._fallSide * Math.sin(PI * this.fall ** 0.65)
    this.spin = damp(this.spin, 1.55 * skid, 14, dt)
    this.flip = damp(this.flip, 0, 13, dt)
    this.air = damp(this.air, 0, 10, dt)
    this.grab = damp(this.grab, 0, 10, dt)
    this.heading = damp(this.heading, 0, 3, dt)
    this._slope()
    this.pitch = damp(this.pitch, Math.atan(this._forward), 10, dt)
    this.roll = damp(this.roll, Math.atan(this._side * Math.cos(this.pitch)) + 0.12 * skid, 10, dt)
    if (this.fall < 1) return
    if (!this.lives) return this._finish()
    const stance = this.switchStance
    this._spawn(this.x, this.s, 5)
    this.switchStance = stance
    this._cooldown = 1.15
  }

  _race(x, s, dt) {
    if (this.gateIndex >= 15) return
    const marker = gate(this.gateIndex)
    if (this.s < marker.s) return
    const t = clamp((marker.s - s) / Math.max(0.00001, this.s - s))
    const hit = Math.abs(x + (this.x - x) * t - marker.x) <= marker.width / 2
    const index = this.gateIndex++
    if (hit) this.hits++
    else this.penalty += 3
    this.emit('gate', { hit, index, penalty: hit ? 0 : 3 })
    if (this.gateIndex === 15) {
      this.elapsed -= (1 - t) * dt
      this._finish()
    }
  }

  _finish() {
    if (this.finished) return
    this.finished = true
    this.emit('finish', {})
  }
}
