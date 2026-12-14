import * as T from 'three'
import { height, smooth } from './terrain.js'
import { World } from './world.js'
import { Effects } from './effects.js'
import { Sim } from './sim.js'
import { Rider } from './rider.js'
import { AlpineSky, addSunlight } from './sky.js'

// Draw between the last two physics samples, even at high refresh rates and
// in slow motion. Angles that wrap when landing use the short arc.
const tick = 1 / 120
const continuous = [
  'elapsed',
  'x',
  'y',
  's',
  'heading',
  'pitch',
  'roll',
  'speed',
  'steer',
  'tuck',
  'lean',
  'brake',
  'carve',
  'air',
  'grab',
  'grind',
  'compress',
  'fall',
  'bump',
  'load',
  'charge',
  'landing',
  'spinRate',
  'flipRate',
  'spinWind',
  'flipWind',
]
const yawOf = (state) => state.spin + (state.switchStance ? Math.PI : 0)
const arc = (from, to, f) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * f
const clamp = T.MathUtils.clamp
const damp = T.MathUtils.damp
const vec = new T.Vector3(),
  turn = new T.Quaternion(),
  axis = new T.Vector3(1, 0, 0),
  vertical = new T.Vector3(0, 1, 0)

function contactShadow() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, '#15233e')
  g.addColorStop(0.35, '#20314da0')
  g.addColorStop(1, '#25334b00')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const geo = new T.PlaneGeometry(1.36, 2.55)
  geo.rotateX(-Math.PI * 0.5)
  return new T.Mesh(
    geo,
    new T.MeshBasicMaterial({ transparent: true, depthWrite: false, map: new T.CanvasTexture(canvas) }),
  )
}

const dawnTint = new T.Color(0xffd2a2),
  dayTint = new T.Color(0xfff6e7)
const dawnAir = new T.Color(0xc4cfe0),
  dayAir = new T.Color(0xbed6ed),
  stormAir = new T.Color(0xaebecf)
const warmBounce = new T.Color(0xd0dcff),
  coldBounce = new T.Color(0xc9e3ff)
export class Ride {
  constructor(renderer, settings, event) {
    this.r = renderer
    this.settings = settings
    const scene = (this.scene = new T.Scene())
    scene.fog = new T.FogExp2(0xc8d3e2, 0.005)
    this.camera = new T.PerspectiveCamera(60, innerWidth / innerHeight, 0.095, 3000)
    this.light = addSunlight(scene)
    this.sky = new AlpineSky(scene)
    this.world = new World(scene)
    this.fx = new Effects(scene)
    this.rider = new Rider()
    this.contact = contactShadow()
    scene.add(this.rider.root, this.contact)
    this.sim = new Sim(this.world, (type, data) => {
      if (type === 'land') this.kick = data.impact
      if (type === 'bail') this.kick = 0.9
      if (type === 'recover') {
        this.snap = true
        this.slow = this.focus = 0
        this.previous = null
        this.fx.reset()
      }
      if (type === 'special' && settings.slow) this.slow = 0.74
      this.fx.burst(type, data, this.sim)
      event(type, data)
    })
  }
  reset(mode, board, outfit, gear) {
    this.slow = this.kick = this.accum = this.follow = this.focus = this.impact = 0
    this.previous = null
    this.display = Object.create(this.sim)
    this.rider.lastTime = undefined
    this.snap = true
    this.camMode = this.settings.camera
    this.rider.equip(board, outfit, gear)
    this.sim.reset(mode, board)
    this.fx.reset()
  }
  step(dt, keys, pressed) {
    this.focus = smooth(0, 0.12, 0.74 - this.slow) * smooth(0, 0.26, this.slow)
    const scale = 1 - 0.63 * this.focus
    this.slow = Math.max(0, this.slow - dt)
    const step = tick
    this.accum += dt * scale
    // A quick tap may start and finish entirely between two rendered frames.
    // The first physics step still sees every key-down edge.
    while (this.accum >= step) {
      if (this.accum < 2 * step) {
        const last = (this.previous ??= {})
        for (const key of continuous) last[key] = this.sim[key]
        last.yaw = yawOf(this.sim)
        last.flip = this.sim.flip
      }
      this.sim.step(step, pressed.size ? new Set([...keys, ...pressed]) : keys)
      pressed.clear()
      this.accum -= step
    }
    this.render(dt * scale)
  }
  interpolate() {
    const sim = this.sim,
      last = this.previous,
      dst = this.display
    const f = clamp(this.accum / tick, 0, 1)
    if (last) {
      for (const key of continuous) dst[key] = last[key] + (sim[key] - last[key]) * f
      dst.spin = arc(last.yaw, yawOf(sim), f) - (sim.switchStance ? Math.PI : 0)
      dst.flip = arc(last.flip, sim.flip, f)
    } else {
      for (const key of continuous) dst[key] = sim[key]
      dst.spin = sim.spin
      dst.flip = sim.flip
    }
    return dst
  }
  cycle() {
    this.camMode = (this.camMode + 1) % 3
    this.snap = true
  }
  weather() {
    const time = this.sim.elapsed
    const settings = this.settings
    const dial =
      settings.light === 'auto'
        ? (time * Math.PI) / 140
        : { dawn: 0, noon: Math.PI * 0.5, sunset: Math.PI }[settings.light]
    const noon = Math.abs(Math.sin(dial))
    const west = 0.5 - 0.5 * Math.cos(dial)
    const storm =
      settings.weather === 'auto'
        ? smooth(0.05, 1, Math.sin(time * 0.064 - 0.85))
        : { clear: 0, snow: 0.5, storm: 1 }[settings.weather]
    this.snow = settings.weather === 'clear' ? 0 : Math.min(1, 0.2 + storm * 0.8)
    const scene = this.scene
    const { fill, sun } = this.light
    const { x, y, s } = this.sim
    sun.color.copy(dawnTint).lerp(dayTint, noon)
    sun.intensity = (2.0 + 0.25 * noon) * (1 - storm * 0.66)
    fill.color.copy(warmBounce).lerp(coldBounce, noon)
    fill.intensity = 1.95 + storm * 0.48
    // Snap the shadow frustum to texels as the snowboarder advances.
    sun.target.position.set(Math.round(x), Math.round(y) - 4, -Math.round(s) - 12)
    sun.position.set(-51 + west * 102, 36 + noon * 30, 19).add(sun.target.position)
    scene.fog.color.copy(dawnAir).lerp(dayAir, noon).lerp(stormAir, storm)
    scene.fog.density = (this.quality === 'low' ? 0.0078 : 0.0057) + 0.007 * storm
    this.sky.update(this.camera, time, noon, storm, west, this.quality)
  }
  pose(dt, s) {
    const root = this.rider.root
    root.visible = this.camMode !== 2 || s.bailing
    // Keep the steel edge on the snow while banking, then let the nose
    // rise off the lip and settle into the landing slope.
    const bank = (0.14 * s.steer + 0.25 * s.carve) * (1 - s.air)
    const free = s.air * (1 - s.landing)
    const pop = s.airborne ? free * (1 - smooth(0.05, 0.39, s.airTime)) : 0
    const facing = s.switchStance ? -1 : 1
    // Lay the spin slightly off axis, pulling the nose up into a grab.
    // Tweak the board during the float, then square up for touchdown.
    const arc = free * smooth(0.02, 0.25, s.airTime) * (1 - s.landing)
    const spin = s.spinRate,
      flip = s.flipRate
    const pull = arc * (0.15 * s.grab + 0.09 * Math.abs(spin))
    const cant = arc * (0.21 * spin + 0.16 * flip + facing * 0.16 * s.grab)
    const tweak = arc * s.grab * (0.24 * facing - 0.12 * spin)
    root.position.set(s.x, s.y + 0.048 + 0.138 * Math.abs(Math.sin(bank)), -s.s)
    root.rotation.set(s.pitch + 0.16 * pop + pull, -s.heading, s.roll + cant, 'YXZ')
    // Somersault about the centre of gravity. Spin around the board normal.
    const centre = 0.69 - arc * (0.12 * Math.abs(flip) + 0.08 * s.grab)
    vec.set(0, centre, 0).applyQuaternion(root.quaternion)
    root.position.add(vec)
    root.quaternion.multiply(turn.setFromAxisAngle(axis, s.flip))
    vec.set(0, centre, 0).applyQuaternion(root.quaternion)
    root.position.sub(vec)
    root.quaternion.multiply(
      turn.setFromAxisAngle(vertical, s.spin + tweak + (s.switchStance ? Math.PI : 0)),
    )
    this.rider.pose({
      time: s.elapsed,
      dt,
      speed: s.speed,
      airTime: s.airTime,
      pitch: s.pitch,
      roll: facing * s.roll,
      steer: facing * s.steer,
      carve: facing * clamp(0.62 * s.steer + 0.46 * s.carve, -1, 1),
      load: s.load,
      charge: s.charge,
      bump: s.bump,
      landing: s.landing,
      spinRate: s.spinRate,
      flipRate: s.flipRate,
      spinWind: s.spinWind,
      flipWind: s.flipWind,
      tuck: s.tuck,
      brake: s.brake,
      lean: s.lean,
      switchStance: s.switchStance,
      air: s.air,
      grab: s.grab,
      grind: s.grind,
      compress: s.compress,
      fall: s.fall,
    })
    const floor = height(s.x, s.s)
    const contact = this.contact
    contact.position.set(s.x, floor + 0.055, -s.s)
    const pitch = Math.atan(height(s.x, s.s + 0.5) - height(s.x, s.s - 0.5))
    const roll = Math.atan(height(s.x + 0.5, s.s) - height(s.x - 0.5, s.s))
    contact.rotation.set(pitch, 0, roll, 'XZY')
    contact.rotateY(-s.heading + s.spin)
    contact.material.opacity = 0.55 / (1 + Math.max(0, s.y - floor))
    contact.visible = !s.rail && s.y - floor < 3
    this.updateCamera(dt, s)
  }
  updateCamera(dt, s) {
    const camera = this.camera
    const fp = this.camMode === 2 && !s.bailing,
      wide = this.camMode === 1
    const k = this.snap ? 3 : dt
    const v = clamp(s.speed / 37, 0, 1)
    const off = fp ? 0 : wide ? 7.4 : 4.65 + v * 0.64
    const ease = fp ? 10 : 6.9
    this.follow = damp(this.follow, s.heading * (fp ? 1 : 0.94), ease, k)
    const yaw = this.follow
    const aimX = s.x - Math.sin(yaw) * off,
      aimS = s.s - Math.cos(yaw) * off
    let rise = fp
      ? 1.45 - Math.max(0.43 * s.tuck, 0.55 * s.charge) - 0.18 * s.compress
      : wide
        ? 5.08
        : 3.1 - 0.18 * s.charge
    if (!fp) rise = Math.max(rise, height(aimX, aimS) - s.y + 1.32)
    this.impact = damp(this.impact, this.kick, 23, dt)
    const landing = this.settings.shake ? this.impact : 0
    this.kick = damp(this.kick, 0, 6, dt)
    if (this.snap) this.chaseY = s.y + rise
    this.chaseY = damp(this.chaseY, s.y + rise, fp ? 21 : 12, k)
    const y = Math.max(this.chaseY, height(aimX, aimS) + 0.86)
    camera.position.set(aimX, y - landing * 0.22, -aimS)
    const lookX = s.x + Math.sin(yaw) * 13,
      lookS = s.s + Math.cos(yaw) * 13
    const slope = clamp(Math.atan2(s.y - height(lookX, lookS), 13), -0.1, 0.65)
    const depression = fp ? 0.055 + 0.76 * slope : (wide ? 0.296 : 0.19) + slope * 0.43
    this.angle = damp(this.angle || 0, -depression, fp ? 9 : 5, k)
    camera.rotation.set(
      this.angle + landing * 0.019,
      -yaw,
      -s.steer * (fp ? 0.079 : 0.026) - s.carve * 0.032 + landing * Math.sin(s.elapsed * 47) * 0.012,
      'YXZ',
    )
    camera.fov = damp(
      camera.fov,
      (fp ? 76 : 61) +
        v * (fp ? 12 : 14) +
        s.tuck * 2.8 +
        (camera.aspect < 1 ? 9 : 0) -
        this.focus * 6.5,
      5,
      k,
    )
    camera.updateProjectionMatrix()
    this.snap = false
  }
  render(dt) {
    const r = this.r
    const high = this.quality === 'high'
    r.shadowMap.enabled = high
    this.light.sun.castShadow = high
    r.shadowMap.type = T.PCFSoftShadowMap
    const s = this.interpolate()
    this.world.update(s.x, s.s, s.mode, this.quality, dt)
    this.pose(dt, s)
    this.weather()
    this.fx.update(dt, s, this.camera, this.snow, this.quality)
    r.render(this.scene, this.camera)
  }
}
