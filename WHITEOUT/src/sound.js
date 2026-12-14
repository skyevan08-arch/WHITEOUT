// Procedural mountain ambience, board contact and game cues. All voices use
// the audio clock so short transients stay in time even on slow frames.
const clamp = (n) => Math.max(0, Math.min(1, n))
const glide = (param, value, time, tau = 0.045) => param.setTargetAtTime(value, time, tau)

// Shared source material. The irregular, millisecond-scale clusters in the
// mono buffer give snow its crunch, independent of the smooth stereo wind.
function noiseBuffer(ctx, snow) {
  const rate = 32000
  const buffer = ctx.createBuffer(snow ? 1 : 2, rate * (snow ? 3 : 5), rate)
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const samples = buffer.getChannelData(c)
    let envelope = 1
    for (let i = 0; i < samples.length; i++) {
      if (snow) {
        envelope *= 0.992
        if (Math.random() < 0.004) envelope = 0.12 + Math.random() * 1.6
      }
      samples[i] = (Math.random() * 2 - 1) * envelope
    }
  }
  return buffer
}

export class Sound {
  constructor() {
    this.ctx = null
    this.mix(0.8, 1, 0.85)
    this.elapsed = 0
    this.nextHover = 0
    this.nextCall = 18
    this.nextClack = 0
  }

  // Must be called synchronously from a pointer/key gesture.
  unlock() {
    if (!this.ctx) {
      const Context = window.AudioContext || window.webkitAudioContext
      if (!Context) return
      try {
        this.ctx = new Context({ latencyHint: 'interactive' })
      } catch {
        return
      }
      this.init()
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {})
  }

  init() {
    const c = this.ctx
    this.master = c.createGain()
    this.effects = c.createGain()
    this.ambient = c.createGain()
    this.effects.connect(this.master)
    this.ambient.connect(this.master)
    // Keep simultaneous impact, combo and unlock sounds comfortable.
    const compressor = c.createDynamicsCompressor()
    compressor.threshold.value = -13
    compressor.knee.value = 8
    compressor.ratio.value = 5
    compressor.attack.value = 0.004
    compressor.release.value = 0.16
    this.master.connect(compressor).connect(c.destination)
    this.master.gain.value = 0
    this.mix(...this.levels)
    document.addEventListener('visibilitychange', () => this.mix(...this.levels))

    // One soft reflection in the valley for tonal sounds only.
    this.echo = c.createDelay()
    this.echo.delayTime.value = 0.172
    const reflection = c.createGain()
    reflection.gain.value = 0.105
    this.echo.connect(reflection).connect(this.effects)

    this.air = noiseBuffer(c, false)
    this.snow = noiseBuffer(c, true)
    this.valley = this.loop(this.air, this.ambient, 0.78)
    this.whistle = this.loop(this.air, this.ambient, 7)
    this.wind = this.loop(this.air, this.ambient, 0.65)
    this.rumble = this.loop(this.air, this.ambient, 1)
    this.base = this.loop(this.snow, this.effects, 0.72)
    this.spray = this.loop(this.air, this.effects, 0.96)
    this.edge = this.loop(this.snow, this.effects, 6)
  }

  mix(master, effects, ambient) {
    this.levels = [master, effects, ambient].map(clamp)
    if (!this.ctx) return
    const t = this.ctx.currentTime
    glide(this.master.gain, document.hidden ? 0 : this.levels[0], t)
    glide(this.effects.gain, this.levels[1], t)
    glide(this.ambient.gain, this.levels[2], t)
  }

  loop(buffer, bus, q) {
    const c = this.ctx
    const src = c.createBufferSource()
    const filter = c.createBiquadFilter()
    const gain = c.createGain()
    const pan = c.createStereoPanner?.()
    src.buffer = buffer
    src.loop = true
    filter.type = 'bandpass'
    filter.Q.value = q
    gain.gain.value = 0
    src.connect(filter).connect(gain)
    if (pan) gain.connect(pan).connect(bus)
    else gain.connect(bus)
    src.start(0, Math.random() * buffer.duration)
    return (t, volume, hz, rate, position, tau = 0.05) => {
      glide(gain.gain, volume, t, tau)
      glide(filter.frequency, hz, t)
      glide(src.playbackRate, rate, t, 0.12)
      if (pan) glide(pan.pan, position, t, 0.09)
    }
  }

  update(dt, sim, playing) {
    const c = this.ctx
    if (!c || c.state !== 'running') return
    // Smooth automation at 30 Hz is enough for continuous sounds.
    this.elapsed += dt
    if (this.elapsed < 1 / 30 && playing === this.playing) return
    this.elapsed = 0
    this.playing = playing
    const t = c.currentTime
    const moving = playing && sim
    const v = moving ? clamp(sim.speed / 33) : 0
    const turn = moving ? sim.steer : 0
    const pressure = moving ? clamp(Math.abs(turn) * 0.52 + Math.abs(sim.carve) * 0.48 + sim.brake) : 0
    const grinding = moving && sim.rail
    const riding = moving && !sim.airborne && !sim.bailing && !grinding
    const contact = riding ? Math.sqrt(v) : 0
    const ice = riding && sim.onIce

    // Several independent periods keep environmental swells from repeating.
    const gust = 0.52 + 0.23 * Math.sin(t * 0.53) + 0.18 * Math.sin(t * 1.29) + 0.07 * Math.sin(t * 4.4)
    const drift = Math.sin(t * 0.38)
    const exposure = !moving ? 0 : sim.bailing ? 0.35 : sim.airborne ? 1.18 : 1 - 0.12 * sim.tuck
    const rush = v * (exposure + 0.15 * gust)
    this.valley(t, 0.12 + 0.09 * gust, 135 + 40 * gust, 0.78, drift * 0.25, 0.5)
    this.whistle(t, 0.035 + 0.075 * gust, 390 + 145 * gust, 0.97, -drift * 0.5, 0.38)
    this.wind(t, 0.16 * rush, 430 + 470 * rush, 0.93 + 0.3 * v, turn * 0.2, 0.15)
    this.rumble(t, 0.36 * rush * v, 94 + 42 * gust, 0.65 + 0.4 * v, 0, 0.18)

    // Powder, hard ice and steel each respond differently to edge pressure.
    this.base(
      t,
      contact * (0.2 + 0.36 * pressure),
      (ice ? 790 : 290) + 300 * v,
      0.56 + 0.83 * v,
      -turn * 0.28,
    )
    this.spray(
      t,
      grinding ? 0.095 : contact * (0.04 + 0.15 * pressure) * (ice ? 0.4 : 1),
      grinding ? 3500 : 1400 + v * 950,
      0.8 + v * 0.36,
      -turn * 0.48,
    )
    this.edge(
      t,
      grinding ? 0.6 : ice ? contact * (0.15 + 0.4 * pressure) : 0,
      grinding ? 1680 + v * 500 : 2600 + 900 * pressure,
      0.9 + v,
      0,
    )
    if (grinding && t > this.nextClack) {
      this.tone(640, 0.031, 0.085, 0, 485)
      this.burst(2300, 720, 0.18, 0.055)
      this.nextClack = t + 3.5 / Math.max(5, sim.speed)
    }

    // Distant, infrequent calls are audible between gusts.
    if (t > this.nextCall && v < 0.52) {
      this.tone(1560, 0.006, 0.44, 0, 1020, this.ambient)
      this.tone(1390, 0.004, 0.33, 0.31, 960, this.ambient)
      this.nextCall = t + 23 + Math.random() * 32
    }
  }

  // One-shot sources stop themselves, so idle voices don't accumulate.
  tone(hz, volume, length, delay = 0, endHz = hz, bus = this.effects) {
    const c = this.ctx
    const t = c.currentTime + delay
    const oscillator = c.createOscillator()
    const gain = c.createGain()
    oscillator.frequency.setValueAtTime(hz, t)
    oscillator.frequency.exponentialRampToValueAtTime(endHz, t + length)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume, t + Math.min(0.035, length * 0.045))
    gain.gain.exponentialRampToValueAtTime(0.00001, t + length)
    oscillator.connect(gain).connect(bus)
    if (bus === this.effects && length > 0.25) gain.connect(this.echo)
    oscillator.start(t)
    oscillator.stop(t + length)
  }

  bell(hz, volume, delay = 0, length = 0.86) {
    this.tone(hz, volume, length, delay)
    this.tone(hz * 2.01, volume * 0.31, length * 0.6, delay)
    this.tone(hz * 3.72, volume * 0.085, length * 0.31, delay)
  }

  burst(from, to, volume, length, delay = 0, buffer = this.snow, attack = 0.01) {
    const c = this.ctx
    const t = c.currentTime + delay
    const src = c.createBufferSource()
    const filter = c.createBiquadFilter()
    const gain = c.createGain()
    src.buffer = buffer
    filter.type = 'bandpass'
    filter.Q.value = 0.75
    filter.frequency.setValueAtTime(from, t)
    filter.frequency.exponentialRampToValueAtTime(to, t + length)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume, t + attack)
    gain.gain.exponentialRampToValueAtTime(volume * 0.012, t + length * 0.85)
    gain.gain.linearRampToValueAtTime(0, t + length)
    src.connect(filter).connect(gain).connect(this.effects)
    src.start(t, Math.random() * (buffer.duration - length), length)
  }

  play(event, data = {}) {
    if (!this.ctx) return
    switch (event) {
      case 'hover':
        if (this.ctx.currentTime < this.nextHover) break
        this.nextHover = this.ctx.currentTime + 0.075
        this.tone(1050, 0.025, 0.06, 0, 820)
        this.burst(2400, 980, 0.095, 0.055, 0, this.air, 0.002)
        break
      case 'select':
        this.burst(1500, 480, 0.21, 0.085, 0, this.air, 0.002)
        this.bell(880, 0.063, 0, 0.24)
        this.bell(1318.5, 0.035, 0.045, 0.32)
        break
      case 'back':
        this.tone(780, 0.046, 0.11, 0, 580)
        this.tone(440, 0.044, 0.2, 0.045)
        break
      case 'start':
        this.burst(240, 2700, 0.33, 0.84, 0, this.air, 0.16)
        this.bell(293.66, 0.079, 0, 1.45)
        this.bell(440, 0.061, 0.09, 1.35)
        this.bell(659.25, 0.049, 0.18, 1.2)
        break
      case 'jump':
        this.burst(480, 2400, 0.5, 0.35)
        this.burst(820, 220, 0.24, 0.56, 0.04, this.air, 0.085)
        this.tone(158, data.ramp ? 0.125 : 0.085, 0.19, 0, 59)
        break
      case 'land': {
        const hit = 0.29 + 0.71 * clamp(data.impact ?? 0.5)
        this.tone(138, hit * 0.22, 0.32, 0, 42)
        this.burst(730, 130, hit * 1.26, 0.4)
        this.burst(2890, 540, hit * 0.42, 0.64, 0.028, this.air, 0.04)
        break
      }
      case 'rail':
        this.burst(2480, 890, 0.42, 0.2)
        this.tone(470, 0.088, 0.44, 0, 415)
        this.tone(1540, 0.052, 0.28, 0, 1490)
        this.nextClack = this.ctx.currentTime + 0.18
        break
      case 'bail':
        this.burst(980, 130, 0.92, 1.12, 0, this.air)
        for (const delay of [0, 0.21, 0.53]) {
          this.tone(136, 0.23 * (1 - delay), 0.36, delay, 38)
          this.burst(760, 280, 1.14 * (1 - delay), 0.62, delay)
        }
        break
      case 'special':
        this.burst(1800, 90, 0.34, 1.08, 0, this.air, 0.13)
        this.tone(116, 0.155, 1.2, 0.08, 46)
        this.bell(880, 0.043, 0.1, 1.75)
        break
      case 'trick': {
        const hz = [440, 493.88, 587.33, 659.25, 880][Math.min(4, (data.combo || 1) - 1)]
        this.bell(hz, 0.071, 0.055)
        this.bell(hz * 1.5, 0.051, 0.145)
        if (data.perfect) this.bell(hz * 2, 0.049, 0.235, 1.15)
        break
      }
      case 'gate':
        if (data.hit) this.bell((data.index || 0) % 2 ? 880 : 659.25, 0.074, 0, 0.65)
        else this.tone(295, 0.095, 0.32, 0, 155)
        break
      case 'finish':
      case 'achievement': {
        const finish = event === 'finish'
        const notes = finish ? [293.66, 440, 587.33, 739.99, 880] : [659.25, 880, 1174.66]
        notes.forEach((note, i) =>
          this.bell(
            note,
            0.075 - i * 0.005,
            i * 0.12 + (finish ? 0 : 0.32),
            i === notes.length - 1 ? 2 : 1.18,
          ),
        )
        break
      }
    }
  }
}
