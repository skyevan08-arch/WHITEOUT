// Coordinates everywhere in the simulation are metres east (x) and downhill (s).
// World-space z is -s. Sampling is independent of the set of loaded chunks.
const { abs, cos, sin, floor, round } = Math
const WIDTH = 158
export const clamp01 = (t) => Math.max(0, Math.min(1, t))
const ease = (t) => t * t * (3 - 2 * t)
export const smooth = (a, b, t) => ease(clamp01((t - a) / (b - a)))

// 2-D lattice hash, also used to pick repeatable terrain park layouts.
export function hash(x, y, seed = 0) {
  let n = Math.imul(x, 0x1f1f1f1f) ^ Math.imul(y, 0x488289ab) ^ seed
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

export function noise(x, y) {
  const i = floor(x),
    j = floor(y),
    u = ease(x - i),
    v = ease(y - j)
  return (
    (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) +
    (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
  )
}

// The marked piste is one of many interconnected bowls. Steering off either
// side into a glade, couloir, or neighbouring valley is always possible.
export function trail(s) {
  return (22 * sin(s * 0.0138) + 7.4 * sin(s * 0.0236) * sin(s * 0.008)) * smooth(16, 116, abs(s))
}

export function gate(index) {
  const s = (index + 1) * 100
  return { x: trail(s), s, width: index === 14 ? 30 : index < 3 ? 27 : 24 }
}

function datum(s) {
  return -0.303 * s + 2.75 * (cos(s * 0.03) - 1) + 0.58 * (cos(s * 0.088) - 1)
}

// One row can be shared by every vertex in a strip of the terrain mesh.
export function section(s) {
  const lakeIndex = round((s - 300) / 600)
  const centre = 300 + lakeIndex * 600
  const dz = s - centre
  const lake = abs(dz) < 48
  return {
    s,
    axis: trail(s),
    datum: datum(s),
    width: 13.6 + 2.2 * sin(0.026 * s) + 1.4 * sin(0.052 * s),
    lake,
    dz,
    centre,
    level: lake ? datum(centre) : 0,
    lakeX: lake ? trail(centre) + (lakeIndex % 2 ? -21 : 12) : 0,
  }
}

function basin(x, row) {
  const dx = x - row.lakeX + 0.33 * row.dz
  const du = dx - WIDTH * round(dx / WIDTH)
  return (
    (du * du) / (33 * 33) +
    (row.dz * row.dz) / (19 * 19) +
    (noise(x * 0.07 + 120, row.s * 0.09) - 0.5) * 0.23
  )
}

export function isIce(x, s) {
  const r = section(s)
  return r.lake && basin(x, r) < 1
}

// 'info' lets terrain generation reuse the same fields for surface colour,
// tree placement, and rocks. Physics just requests the numerical elevation.
export function ground(x, row, info) {
  const { s, axis, width } = row
  const t = x - axis
  const dx = abs(t - WIDTH * round(t / WIDTH))
  const rough = smooth(width - 5, width + 12, dx)
  const roll = noise(x * 0.044 + 14, s * 0.055)
  const wind = noise(x * 0.21 - 10, s * 0.16)
  let h = row.datum + 0.22 * (roll - 0.5) + 0.045 * (wind - 0.5)
  let ridge = 0
  if (rough > 0) {
    // Heterogeneous broken ridges that open up into broad, flatter saddles.
    const wall = smooth(width - 7, 79, dx)
    const range = noise(x * 0.011 + 50, s * 0.009 + 12)
    const crag = noise(x * 0.027, s * 0.026)
    const channel = smooth(-0.78, 0.72, cos(s * 0.016 + sin(x * 0.014) * 2 + 0.7))
    ridge = wall * (2 + smooth(0.19, 0.86, range) * (19 + crag * 26)) * channel
    h -= wall * (1 - channel) * 3
    h +=
      rough * ((roll - 0.42) * 2.6 + (wind - 0.5) * 0.38 + (crag - 0.5) * 2.4) +
      ridge * (0.89 + 0.22 * roll + 0.025 * wind)
  }
  let lake = 10
  if (row.lake) {
    lake = basin(x, row)
    const edge = smooth(1.06, 5.5, lake)
    h = row.level + (h - row.level) * edge
    ridge *= edge
  }
  if (info) {
    info.dx = dx
    info.rough = rough
    info.ridge = ridge
    info.lake = lake
    info.wind = wind
    info.roll = roll
  }
  return h
}

function railAt(x, s, length) {
  const y = ground(x, section(s)) + 0.88
  const dy = (ground(x, section(s + length)) + 0.88 - y) / length
  return { x, s, y, dy, length, width: 0.48, radius: 0.24, type: 'rail' }
}

function rampAt(x, s, length, width, rise) {
  return { x, s, width, length, rise, radius: width / 2, type: 'ramp' }
}

// Each valley has different obstacles. Features are deterministic across
// resets and mesh quality changes. Each block owns its ramp lip or rail start.
const parks = new Map()
function park(column, block) {
  const key = column + '/' + block
  if (parks.has(key)) return parks.get(key)
  const objects = []
  const start = block * 100,
    offset = column * WIDTH
  const bias = block === 0 && column === 0 ? 0 : hash(column, block, 842)
  const side = hash(column, block, 337) > 0.5 ? -1 : 1
  const approach = (s, d = 0) => offset + trail(start + s) + side * d
  const beforeIce = ((block % 6) + 6) % 6 === 2
  const afterIce = ((block % 6) + 6) % 6 === 3
  const lip = afterIce ? 57 : bias < 0.55 ? 43 : 48
  const high = hash(column, block, 8) < 0.5
  const length = high ? 12 : 10
  const shift = bias < 0.35 ? 0 : bias > 0.75 ? -6 : 6
  const centre = block === 0 && column === 0 ? 0 : approach(lip - 4, shift)
  objects.push(rampAt(centre, start + lip, length, bias < 0.35 ? 11 : 8, high ? 3.2 : 2.2))
  if (shift !== 0) {
    // Side-by-side park lines let the rider choose a kicker or a flat bar.
    objects.push(railAt(approach(lip - 4, -shift), start + lip - 11, 16))
  }
  if (!beforeIce) {
    const position = shift === 0 ? 4 : 0
    objects.push(railAt(approach(82, position), start + 74, 17))
    if (bias > 0.28) objects.push(rampAt(approach(80, -8), start + 85, 9, 7, 1.85))
  }
  if (parks.size >= 80) parks.delete(parks.keys().next().value)
  parks.set(key, objects)
  return objects
}

export function parkInRect(x0, s0, x1, s1) {
  const result = []
  for (let j = floor(s0 / 100); j <= floor(s1 / 100); ++j) {
    for (let i = round(x0 / WIDTH); i <= round(x1 / WIDTH); ++i) {
      for (const f of park(i, j)) {
        if (f.x >= x0 && f.x < x1 && f.s >= s0 && f.s < s1) result.push(f)
      }
    }
  }
  return result
}

export function rampHeight(ramp, x, s) {
  const t = (s - ramp.s + ramp.length) / ramp.length
  if (t < 0 || t > 1) return 0
  const edge = clamp01((ramp.width * 0.5 - abs(x - ramp.x)) / 1.15)
  return t * t * edge * ramp.rise
}

export function height(x, s) {
  const base = ground(x, section(s))
  for (const f of park(round(x / WIDTH), floor(s / 100))) {
    if (f.type === 'ramp' && s <= f.s && s >= f.s - f.length) {
      return base + rampHeight(f, x, s)
    }
  }
  return base
}
