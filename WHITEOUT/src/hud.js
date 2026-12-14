import { trail, gate } from './terrain.js'
import { icon } from './icons.js'
import { number, clock, metres, modeNames } from './progress.js'
const id = (name) => document.getElementById(name)
export const touch = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0
const key = (s) => '<kbd>' + s + '</kbd>'
const set = (el, s) => {
  if (el.textContent !== s) el.textContent = s
}

export class HUD {
  constructor() {
    this.ctx = document.querySelector('#map canvas').getContext('2d')
    this.messages = []
    id('touch').hidden = !touch
    document.body.classList.toggle('touch', touch)
  }
  reset(mode) {
    id('runMode').textContent = modeNames[mode]
    for (const n of ['trickText', 'notes', 'announce', 'runTime', 'modeData']) id(n).replaceChildren()
    this.messages = []
    this.noted = this.announced = this.landed = this.mapped = -10
    this.live = ''
    this.t = 0
    const story = {
      free: 'Find your line',
      race: '15 gates · +3s per miss',
      trick: 'Score big in 2 minutes',
      endless: 'Three lives · Ride as far as you can',
    }
    this.say(story[mode], 1.95)
    id('altimeter').innerHTML = icon('mountain') + '<span></span>'
    this.alt = id('altimeter').querySelector('span')
    id('runTime').hidden = mode === 'free'
    this.hintMode = ''
  }
  hints(sim, settings) {
    const el = id('hints')
    const showAir = sim.airborne
    const visible = settings.hints && !touch && sim.elapsed < 15
    el.classList.toggle('show', visible)
    if (!visible) return
    const mode = showAir ? 'air' : 'snow'
    if (this.hintMode === mode) return
    this.hintMode = mode
    el.innerHTML = showAir
      ? '<strong>Air</strong>' +
        key('W') +
        ' Frontflip ' +
        key('S') +
        ' Backflip ' +
        key('A') +
        key('D') +
        ' Spin ' +
        key('F') +
        ' Grab'
      : '<strong>Snow</strong>' +
        key('W') +
        ' Lean ' +
        key('S') +
        ' Carve ' +
        key('A') +
        key('D') +
        ' Turn ' +
        key('Space') +
        ' Hold & release'
  }
  note(msg) {
    this.messages.push(msg)
  }
  say(text, time = 1.1) {
    const el = id('announce')
    el.textContent = text
    el.className = 'show'
    this.announced = this.t + time
  }
  event(type, d) {
    if (type === 'gate') this.say(d.hit ? 'Gate ' + (d.index + 1) + ' / 15' : 'Missed gate  +3 s', 0.95)
    if (type === 'recover') this.say('Back on course')
    if (type === 'bail' || type === 'trick') {
      const el = id('trickText')
      this.live = ''
      this.landed = this.t + (type === 'bail' ? 1.25 : 1.66)
      const label = type === 'bail' ? d.reason : d.name
      const caption =
        type === 'bail' ? 'Wipeout' : (d.perfect ? 'Perfect  ×1.5    ' : '') + '+' + number(d.points)
      el.innerHTML = '<b>' + label + '</b><span>' + caption + '</span>'
      el.className = 'landed' + (type === 'bail' ? ' bail' : '')
      el.animate(
        [
          { transform: 'scale(.8) translateY(14px)' },
          { transform: 'scale(1.04)' },
          { transform: 'none' },
        ],
        { duration: 260 },
      )
    }
  }
  draw(sim, world, dt, settings) {
    const t = (this.t += dt)
    const meter = id('charge')
    meter.classList.toggle('show', sim.charge > 0.1)
    if (sim.charge > 0) {
      meter.classList.toggle('ready', sim.charge === 1)
      meter.style.setProperty('--load', sim.charge)
      set(meter.firstElementChild, sim.charge === 1 ? 'Release to jump' : 'Charging')
    }
    const v = Math.round(sim.speed * 3.6)
    set(id('speed'), String(v))
    id('speedArc').style.strokeDashoffset = 100 - Math.min(v / 1.4, 100)
    const altitude = 3840 + sim.y
    const level = Math.max(0, Math.ceil((320 - altitude) / 3520))
    set(this.alt, number(altitude + 3520 * level) + ' m' + (level ? ' · Range ' + (level + 1) : ''))
    set(id('score'), number(sim.score))
    set(id('combo'), '×' + sim.combo)
    id('chain').firstElementChild.style.transform = 'scaleX(' + sim.comboTime / 6 + ')'
    id('chain').style.opacity = sim.comboTime > 0.05 ? 1 : 0
    let run = '',
      data = ''
    if (sim.mode === 'race') {
      run = clock(sim.elapsed + sim.penalty)
      const next = gate(sim.gateIndex)
      const dx = next.x - sim.x
      data =
        sim.hits +
        ' / 15 gates   ·   ' +
        (dx < -next.width * 0.5 ? '← ' : dx > next.width * 0.5 ? '→ ' : '') +
        Math.max(0, Math.ceil(next.s - sim.s)) +
        ' m'
    } else if (sim.mode === 'trick') {
      run = clock(Math.ceil(120 - sim.elapsed), false)
    } else if (sim.mode === 'endless') {
      run = metres(sim.distance)
      data = '◆ '.repeat(sim.lives) + '◇ '.repeat(3 - sim.lives)
    }
    set(id('modeData'), data)
    set(id('runTime'), run)
    if (sim.trick) {
      if (sim.trick !== this.live) {
        this.live = sim.trick
        const el = id('trickText')
        el.className = 'live'
        el.innerHTML = '<b>' + sim.trick + '</b>'
        el.animate(
          [
            { opacity: 0.55, transform: 'translateY(5px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 110 },
        )
      }
    } else if (t > this.landed) {
      id('trickText').className = ''
      this.live = ''
    }
    if (t > this.announced) id('announce').className = ''
    if (t > this.noted) {
      const msg = this.messages.shift(),
        el = id('notes')
      el.classList.toggle('show', !!msg)
      if (msg) {
        this.noted = t + 2.6
        el.innerHTML = icon('award') + '<div>' + msg + '</div>'
      }
    }
    this.hints(sim, settings)
    id('map').hidden = !settings.map
    if (settings.map && t - this.mapped > 0.083) {
      this.mapped = t
      this.map(sim, world)
    }
  }
  map(s, world) {
    const ctx = this.ctx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, 340, 340)
    ctx.save()
    ctx.translate(170, 222)
    ctx.scale(1.32, -1.32)
    const valley = Math.round((s.x - trail(s.s)) / 158)
    ctx.lineCap = 'round'
    for (let j = -1; j <= 1; j++) {
      ctx.beginPath()
      for (let i = -94; i < 193; i += 5) ctx.lineTo(trail(s.s + i) + (valley + j) * 158 - s.x, i)
      ctx.lineWidth = 26
      ctx.strokeStyle = '#63859e6e'
      ctx.stroke()
      ctx.lineWidth = 2.2
      ctx.strokeStyle = '#c0dcf291'
      ctx.stroke()
    }
    for (const item of world.nearby(s.x, s.s + 47, 128)) {
      const x = item.x - s.x,
        y = item.s - s.s
      if (item.type === 'rail') {
        ctx.fillStyle = '#ffe0a6'
        ctx.fillRect(x - 2, y, 4, item.length)
      } else if (item.type === 'ramp') {
        ctx.fillStyle = '#64e8ff'
        ctx.beginPath()
        ctx.moveTo(x - 5.6, y - 5)
        ctx.lineTo(x, y + 4)
        ctx.lineTo(x + 5.6, y - 5)
        ctx.fill()
      } else {
        const rock = item.type === 'rock',
          r = rock ? 1.85 : 1.38
        ctx.fillStyle = rock ? '#a7bcd14c' : '#91b6c462'
        ctx.fillRect(x - r, y - r, r * 2, r * 2)
      }
    }
    if (s.mode === 'race') {
      ctx.fillStyle = '#ff652a'
      for (let i = s.gateIndex; i < 15; i++) {
        const g = gate(i)
        if (g.s > s.s + 180) break
        ctx.fillRect(g.x - s.x - g.width * 0.5, g.s - s.s - 2, g.width, 5)
      }
    }
    ctx.rotate(-s.heading)
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#193654'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(0, 13)
    ctx.lineTo(10, -10)
    ctx.lineTo(0, -6)
    ctx.lineTo(-10, -10)
    ctx.closePath()
    ctx.stroke()
    ctx.fill()
    ctx.restore()
    set(
      id('mapText'),
      s.onIce
        ? 'Frozen lake'
        : valley === 0
          ? 'Kestrel Peak'
          : valley < 0
            ? 'West Ridge'
            : 'East Ridge',
    )
  }
}
