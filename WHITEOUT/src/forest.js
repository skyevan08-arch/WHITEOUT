// Unit-height scenery templates, shared by all the instances in a chunk.
// Angles advance from +X towards -Z, so the upper caps wind anticlockwise.
import * as THREE from 'three'

const tau = 2 * Math.PI
const palette = {
  bark: new THREE.Color(0x443534),
  shade: new THREE.Color(0x102530),
  needles: new THREE.Color(0x23525a),
  powdered: new THREE.Color(0xb8d4e6),
  snow: new THREE.Color(0xeaf6ff),
  slate: new THREE.Color(0x39445b),
  shale: new THREE.Color(0x57667a),
}

function template(seed) {
  const positions = [],
    colors = [],
    indices = []
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  function point([x, y, z], tint, brightness = 1) {
    positions.push(x, y, z)
    colors.push(tint.r * brightness, tint.g * brightness, tint.b * brightness)
    return positions.length / 3 - 1
  }
  function join(low, high) {
    for (let j = 0; j < low.length; j++) {
      const k = (j + 1) % low.length
      indices.push(low[j], low[k], high[j], high[j], low[k], high[k])
    }
  }
  function cap(ring, tip, bottom = false) {
    for (let j = 0; j < ring.length; j++) {
      const a = ring[j],
        b = ring[(j + 1) % ring.length]
      if (bottom) indices.push(b, a, tip)
      else indices.push(a, b, tip)
    }
  }
  function finish() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    g.setIndex(indices)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
  return { random, point, join, cap, finish }
}

const pineLayers = [
  // y, crown radius, branch count
  [
    [0.136, 0.212, 6],
    [0.276, 0.196, 6],
    [0.394, 0.168, 5],
    [0.533, 0.14, 5],
    [0.664, 0.099, 5],
    [0.796, 0.067, 4],
  ],
  [
    [0.14, 0.215, 5],
    [0.293, 0.194, 5],
    [0.45, 0.165, 4],
    [0.621, 0.125, 4],
    [0.775, 0.079, 3],
  ],
  [
    [0.14, 0.21, 4],
    [0.39, 0.18, 4],
    [0.63, 0.112, 4],
  ],
]

export function pineGeometry(lod = 0, variant = 0) {
  const { random, point, join, cap, finish } = template(143 + variant * 1373)
  if (lod < 2) {
    const count = lod === 0 ? 6 : 3
    const trunk = (y, r) =>
      Array.from({ length: count }, (_, i) => {
        const a = (i * tau) / count
        return point([Math.cos(a) * r, y, -Math.sin(a) * r], palette.bark)
      })
    join(trunk(-0.24, 0.025), trunk(0.36, 0.012))
  } else {
    const foot = [0, tau / 3, (2 * tau) / 3].map((a) =>
      point([0.036 * Math.cos(a), -0.12, -0.036 * Math.sin(a)], palette.bark),
    )
    cap(foot, point([0, 0.47, 0], palette.bark))
  }
  const layers = pineLayers[lod]
  layers.forEach(([y, width, branches], level) => {
    const top = level === layers.length - 1
    const start = level * 2.4 + random()
    const count = lod === 0 ? 2 * branches : branches
    const bottom = [],
      tips = [],
      upper = [],
      snow = []
    // At close range, alternate long drooping boughs with shorter, higher
    // branch forks. Offset each snow shelf independently from the needles.
    for (let j = 0; j < count; j++) {
      const fork = lod === 0 && j & 1
      const a = start + ((j + (random() - 0.5) * 0.36) * tau) / count
      const radius = width * ((fork ? 0.34 : 0.72) + 0.39 * random())
      const h = y + (0.092 * random() - 0.048 + (fork ? 0.05 : 0)) * (top ? 0.61 : 1)
      const polar = (r, y) => [r * Math.cos(a), y, -r * Math.sin(a)]
      const tip = polar(radius, h)
      bottom.push(point(tip, palette.shade))
      if (lod < 2) {
        const wind = random()
        const edge = polar(radius * (1.08 - 0.43 * wind), h + 0.012 + 0.079 * wind)
        tips.push(point(tip, palette.needles, 0.74 + 0.61 * random()))
        upper.push(point(edge, palette.shade))
        snow.push(point(edge, palette.snow, 0.63 + 0.37 * random()))
      } else {
        snow.push(point(tip, j % 2 ? palette.needles : palette.powdered, 0.42))
      }
    }
    cap(bottom, point([0, y + 0.07, 0], palette.shade), true)
    if (lod < 2) join(tips, upper)
    const peak = top ? 1 : y + [0.274, 0.31, 0.485][lod]
    cap(snow, point([0.01 * (random() - 0.5), peak, 0], top ? palette.snow : palette.powdered))
  })
  return finish()
}

export function rockGeometry(lod = 0, variant = 0) {
  const { random, point, join, cap, finish } = template(3101 + variant * 997)
  // Offset, tilted slabs form broken basalt outcrops, with sheared fracture
  // lines and a separately coloured snow cornice over the exposed faces.
  function slab(cx, cz, width, depth, height, sides, angle, fracture) {
    const foot = [],
      breakLine = [],
      rim = [],
      crust = [],
      crest = []
    for (let j = 0; j < sides; j++) {
      const a = angle + ((j + 0.26 * random()) * tau) / sides
      const x = width * Math.cos(a),
        z = -depth * Math.sin(a)
      const p = (r, y) => [cx + r * x + 0.16 * y, y, cz + r * z - 0.12 * y]
      const bend = 0.65 + random() * 0.43
      const h = height * (0.59 - 0.19 * x + 0.14 * random())
      const edge = p(bend * 0.87, h)
      foot.push(point(p(1.08, -0.65), palette.slate, 0.65))
      if (fracture) {
        breakLine.push(
          point(
            p(0.84 + 0.22 * bend, h * (0.4 + random() * 0.34)),
            palette.shale,
            0.54 + random() * 0.81,
          ),
        )
      }
      rim.push(point(edge, palette.slate, 0.76 + 0.72 * random()))
      crust.push(point(edge, palette.powdered, 0.64 + random() * 0.24))
      crest.push(point(p(bend * 0.62, Math.min(0.97 * height, h + 0.157 * height)), palette.snow))
    }
    if (fracture) join(foot, breakLine)
    join(fracture ? breakLine : foot, rim)
    join(crust, crest)
    cap(crest, point([cx + 0.03, height, cz - 0.07], palette.snow))
  }
  slab(-0.11, 0, 0.83, 0.9, 1, [8, 6, 4][lod], 0.29, lod === 0)
  if (lod === 0) slab(0.45, 0.17, 0.52, 0.68, 0.62, 5, -0.1, false)
  return finish()
}
