import { kit } from './style-kit.js'

// All achievements use cumulative or personal-best numbers. Only completed
// competitive runs count toward the race, timed and survival results.
export const modeNames = {
  free: 'Freeride',
  race: 'Downhill Race',
  trick: 'Trick Attack',
  endless: 'Endless Descent',
}
export const boards = [
  ['Summit 158', 'Balanced edge and pop', '#33d8ee'],
  ['Vector 162', 'Higher speed, wider turns', '#f4ca4d'],
  ['Pulse 152', 'Quick carves and faster spins', '#ed58cf'],
]
const wardrobe = { ...kit, board: boards }
export const challenges = [
  {
    name: 'First tracks',
    desc: 'Ride 500 m in total',
    stat: 'metres',
    goal: 500,
    reward: 'Glacier outfit',
    outfit: 1,
  },
  {
    name: 'Fast line',
    desc: 'Reach 90 km/h',
    stat: 'speed',
    goal: 90,
    reward: 'Vector 162 board',
    board: 1,
  },
  {
    name: 'In rotation',
    desc: 'Land a 540 or higher',
    stat: 'rotation',
    goal: 540,
    reward: 'Pulse 152 board',
    board: 2,
  },
  {
    name: 'Chain reaction',
    desc: 'Build a ×4 combo',
    stat: 'combo',
    goal: 4,
    reward: 'Twilight outfit',
    outfit: 2,
  },
  { name: 'On the rails', desc: 'Land 3 boardslides', stat: 'rails', goal: 3 },
  { name: 'Clean sweep', desc: 'Pass all 15 gates in one race', stat: 'gates', goal: 15 },
  { name: 'Perfect form', desc: 'Stick 10 perfect landings', stat: 'perfect', goal: 10 },
  { name: 'Sky high', desc: 'Score 10,000 in Trick Attack', stat: 'attack', goal: 10000 },
  { name: 'Long haul', desc: 'Ride 2 km in one Endless Descent', stat: 'survival', goal: 2000 },
]
const file = 'whiteout.profile.v1'
export const number = (n) => Math.round(n).toLocaleString('en-US')
export const metres = (n) => (n < 1000 ? number(n) + ' m' : (n / 1000).toFixed(2) + ' km')
export function clock(sec, decimals = true) {
  const total = Math.max(0, Math.round(sec * 100))
  const digits = (v) => String(v).padStart(2, '0')
  return (
    digits(Math.floor(total / 6000)) +
    ':' +
    digits(Math.floor(total / 100) % 60) +
    (decimals ? '.' + digits(total % 100) : '')
  )
}
export class Profile {
  constructor() {
    let data = {}
    this.persist = true
    try {
      data = JSON.parse(localStorage.getItem(file)) || {}
    } catch {
      this.persist = false
    }
    this.settings = Object.assign(
      {
        master: 0.8,
        effects: 0.87,
        ambient: 0.77,
        mute: false,
        quality: 'auto',
        weather: 'auto',
        light: 'auto',
        camera: 0,
        shake: true,
        slow: true,
        hints: true,
        map: true,
      },
      data.settings,
    )
    this.stats = Object.assign(
      {
        speed: 0,
        metres: 0,
        score: 0,
        combo: 0,
        perfect: 0,
        rotation: 0,
        rails: 0,
        race: 0,
        gates: 0,
        attack: 0,
        survival: 0,
        events: 0,
      },
      data.stats,
    )
    // Existing saves only specify a board and jacket. New slots default to
    // the original look. Ignore invalid indices from older or corrupt saves.
    this.gear = {}
    for (const [key, choices] of Object.entries(wardrobe)) {
      const id = data.gear?.[key]
      this.gear[key] = Number.isInteger(id) && choices[id] ? id : 0
    }
    this.unlocked = new Set(data.unlocked)
    this.runMetres = 0
    this.sinceSave = 0
  }
  save() {
    const { stats, settings, gear } = this
    try {
      localStorage.setItem(
        file,
        JSON.stringify({ settings, stats, gear, unlocked: [...this.unlocked] }),
      )
    } catch {
      this.persist = false
    }
  }
  locked(kind, id) {
    if (id === 0) return null
    return challenges.find((c) => c[kind] === id && !this.unlocked.has(c.name))
  }
  recordTrick(t) {
    const s = this.stats
    s.score = Math.max(s.score, t.total)
    s.combo = Math.max(s.combo, t.combo)
    if (t.perfect) s.perfect++
    s.rotation = Math.max(s.rotation, t.spin)
    if (t.grind) s.rails++
  }
  finish(sim) {
    const s = this.stats
    s.events++
    const t = sim.elapsed + sim.penalty
    let best = false
    if (sim.mode === 'race') {
      best = !s.race || t < s.race
      if (best) s.race = t
      s.gates = Math.max(s.gates, sim.hits)
    }
    if (sim.mode === 'trick') {
      best = sim.score > s.attack
      if (best) s.attack = sim.score
    }
    if (sim.mode === 'endless') {
      best = sim.distance > s.survival
      if (best) s.survival = sim.distance
    }
    this.save()
    return best
  }
  update(sim, notify) {
    const s = this.stats
    s.metres += Math.max(0, sim.distance - this.runMetres)
    this.runMetres = sim.distance
    s.speed = Math.max(s.speed, Math.round(sim.peakSpeed * 3.6))
    for (const c of challenges)
      if (!this.unlocked.has(c.name) && s[c.stat] >= c.goal) {
        this.unlocked.add(c.name)
        notify(c)
        this.save()
      }
    if (sim.elapsed > this.sinceSave + 3) {
      this.save()
      this.sinceSave = sim.elapsed
    }
  }
}
