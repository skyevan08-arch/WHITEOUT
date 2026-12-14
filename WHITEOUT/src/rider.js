import * as THREE from 'three'
import { kit, extraCoats, helmets, mirrors, trouserColors } from './style-kit.js'

const TAU = 2 * Math.PI
const V = (x, y, z) => new THREE.Vector3(x, y, z)
const clamp = THREE.MathUtils.clamp
const mix = THREE.MathUtils.lerp
const ink = 0x101629,
  shell = 0x202c42,
  slate = 0x324259,
  seam = 0x53627a
const white = 0xf4faff,
  rubber = 0x080f1d
const coats = [
  { base: 0xff4d0a, light: 0xff7514, shadow: 0xc72b0d, panel: shell, pants: 0x242f47 },
  { base: 0x04bcd7, light: 0x80f8ff, shadow: 0x037694, panel: 0x174671, pants: 0x193953 },
  { base: 0x8b46ec, light: 0xff519a, shadow: 0x5427ac, panel: 0x302454, pants: 0x292041 },
  ...extraCoats,
]
const boards = [
  ['#071829', '#17548a', '#14e2f5', '#ff542b'],
  ['#131017', '#42334b', '#ffd535', '#ff7034'],
  ['#1b0b31', '#6232cf', '#fd43b5', '#51fbff'],
]

// Each rigid piece gets a single triangle batch, including its seams, decals and fasteners.
class Tailor {
  constructor() {
    this.pos = []
    this.col = []
    this.color = new THREE.Color()
  }
  tri(a, b, c, tint) {
    this.pos.push(...a, ...b, ...c)
    const { r, g, b: blue } = this.color.setHex(tint)
    for (let i = 0; i < 3; i++) this.col.push(r, g, blue)
  }
  quad(a, b, c, d, tint) {
    this.tri(a, b, c, tint)
    this.tri(a, c, d, tint)
  }
  // Cut fabric around a set of elliptical sections [height, depth, width, offsetX, offsetZ].
  loft(rings, color, n = 12, power = 1, ripple = 0) {
    const signedPow = (x) => Math.sign(x) * Math.abs(x) ** power
    const points = rings.map(([y, rx, rz = rx, x = 0, z = 0], j) =>
      Array.from({ length: n }, (_, i) => {
        const phase = (i * TAU) / n
        const fold = ripple * Math.sin(phase * 3 + 1.9 * j)
        return [
          x + signedPow(Math.cos(phase)) * (rx + fold),
          y + 1.5 * fold,
          z + signedPow(Math.sin(phase)) * (rz + fold),
        ]
      }),
    )
    const tint = (j, i) => (typeof color === 'function' ? color(j, ((i + 0.5) * TAU) / n, i) : color)
    for (let j = 0; j < points.length; j++) {
      const ring = points[j]
      const next = points[j + 1]
      for (let i = 0; i < n; i++) {
        const k = (i + 1) % n
        if (next) this.quad(ring[i], next[i], next[k], ring[k], tint(j, i))
        if (i > 0 && i < n - 1) {
          if (j === 0) this.tri(ring[0], ring[i], ring[k], tint(0, i))
          if (!next) this.tri(ring[0], ring[k], ring[i], tint(j - 1, i))
        }
      }
    }
  }
  oval(point, size, color, sides = 10, steps = 6, power = 1) {
    const [x, y, z] = point,
      [rx, ry, rz] = size
    this.loft(
      Array.from({ length: steps + 1 }, (_, j) => {
        const a = (j / steps - 0.5) * Math.PI
        return [y + ry * Math.sin(a), rx * Math.cos(a), rz * Math.cos(a), x, z]
      }),
      color,
      sides,
      power,
    )
  }
  box(point, size, color, angles = [0, 0, 0]) {
    const [w, h, d] = size
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...angles))
    const corners = Array.from({ length: 8 }, (_, i) =>
      V((i & 1 ? 0.5 : -0.5) * w, (i & 2 ? 0.5 : -0.5) * h, (i & 4 ? 0.5 : -0.5) * d)
        .applyQuaternion(q)
        .add(V(...point))
        .toArray(),
    )
    for (const face of [
      [1, 3, 7, 5],
      [2, 6, 7, 3],
      [4, 5, 7, 6],
      [0, 4, 6, 2],
      [0, 1, 5, 4],
      [0, 2, 3, 1],
    ]) {
      this.quad(...face.map((i) => corners[i]), color)
    }
  }
  // Small raised double-peak badge, scalable to the chest, helmet and cuffs.
  badge([x, y, z], size, face, color) {
    const point = (u, v) => [x, y + v * size, z - face * u * size]
    this.tri(point(-0.5, 0), point(-0.11, 0), point(-0.305, 0.295), color)
    this.tri(point(-0.075, 0), point(0.5, 0), point(0.095, 0.48), color)
    this.tri(point(-0.25, 0.15), point(-0.095, 0.035), point(0.095, 0.48), color)
  }
  finish(material) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.computeVertexNormals()
    const mesh = new THREE.Mesh(g, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  }
}

function paint(w, h, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d'), w, h)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}

function polygon(ctx, c, ...points) {
  ctx.fillStyle = c
  ctx.beginPath()
  for (const [x, y] of points) ctx.lineTo(x, y)
  ctx.closePath()
  ctx.fill()
}

function graphic(index, base) {
  return paint(2048, 448, (ctx, w, h) => {
    const [bg, mid, snow, hot] = boards[index]
    const shade = ctx.createLinearGradient(0, 0, 0, h)
    shade.addColorStop(0, mid)
    shade.addColorStop(0.44, bg)
    shade.addColorStop(1, '#081327')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, w, h)
    // Directional, screen-printed arêtes under the type.
    for (let i = 0; i < 15; i++) {
      const x = -360 + i * 172
      const y = 80 + 64 * Math.sin(i * 5.65) + (i > 3 && i < 11 ? 182 : 0)
      polygon(ctx, mid, [x - 280, h], [x + 125, y], [x + 325, h])
      polygon(ctx, snow, [x - 215, h], [x + 125, y], [x + 25, y + 188], [x + 74, y + 166], [x - 40, h])
      polygon(ctx, '#def7ff', [x - 88, y + 174], [x + 125, y], [x + 15, y + 132], [x + 35, y + 86])
      polygon(ctx, bg, [x + 125, y], [x + 258, y + 160], [x + 226, y + 137], [x + 302, h])
    }
    polygon(ctx, hot, [-5, -5], [267, -5], [-5, h + 5])
    polygon(ctx, hot, [1850, h + 5], [2142, -5], [2142, h + 5])
    for (const x of [1882, 1927]) polygon(ctx, snow, [x, 0], [x + 25, 0], [x - 285, h], [x - 310, h])
    if (base) {
      ctx.save()
      ctx.translate(1016, 225)
      ctx.transform(1, 0, -0.23, 1, 0, 0)
      ctx.font = '1000 252px Arial, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.letterSpacing = '-6px'
      ctx.scale(1230 / ctx.measureText('WHITEOUT').width, 1)
      ctx.fillStyle = '#fff'
      ctx.lineWidth = 8
      ctx.strokeStyle = '#fff'
      ctx.strokeText('WHITEOUT', 0, 0)
      ctx.fillText('WHITEOUT', 0, 0)
      ctx.restore()
    } else {
      polygon(ctx, bg, [400, 0], [1720, 0], [1480, h], [165, h])
      polygon(ctx, hot, [700, h], [1130, 0], [1167, 0], [737, h])
      polygon(ctx, snow, [805, h], [1235, 0], [1485, 0], [1055, h])
      ctx.font = 'italic 900 60px Arial, sans-serif'
      ctx.fillStyle = '#fff'
      ctx.fillText('W', 258, 244)
    }
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i === 4 ? hot : '#fff'
      ctx.fillRect(130 + i * 11, 176, i === 4 ? 12 : 4, 88)
    }
  })
}

function decal(vertices, uvs, indices, texture, brightness = 1) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return new THREE.Mesh(
    g,
    new THREE.MeshBasicMaterial({
      map: texture,
      side: THREE.DoubleSide,
      color: new THREE.Color(brightness, brightness, brightness),
    }),
  )
}

function snowboard(index, material) {
  const t = new Tailor()
  const lower = [],
    upper = [],
    uvs = [],
    faces = []
  const segments = 84
  for (let i = 0; i <= segments; i++) {
    const z = 0.88 - (i * 1.76) / segments
    const end = clamp((Math.abs(z) - 0.654) / 0.226, 0, 1)
    const r = (0.154 + Math.min(0.03, z * z * 0.065)) * Math.sqrt(1 - end ** 3.3)
    const y = 0.006 + 0.116 * end ** 2
    for (const x of [-r, r]) {
      upper.push(x, y + 0.023, z)
      lower.push(x, y, z)
      uvs.push(i / segments, 0.5 + x / 0.37)
    }
    if (i === 0) continue
    const j = 2 * i
    faces.push(j - 2, j, j + 1, j - 2, j + 1, j - 1)
    for (const side of [0, 1]) {
      const k = (j + side) * 3
      const p = (off, h) => [lower[k + off], lower[k + off + 1] + h, lower[k + off + 2]]
      for (const [a, b, color] of [
        [0, 0.006, 0x33415b],
        [0.006, 0.019, white],
        [0.019, 0.023, 0x8298af],
      ]) {
        const u = side ? 0 : -6,
          v = -6 - u
        t.quad(p(u, a), p(u, b), p(v, b), p(v, a), color)
      }
    }
  }
  const board = t.finish(material)
  board.add(decal(lower, uvs, faces, graphic(index, true), 0.98))
  const deck = decal(upper, uvs, faces, graphic(index, false), 0.91)
  deck.castShadow = true
  board.add(deck)
  return board
}

// The entire curved lens shares one procedural alpine reflection.
function visor(index) {
  const palette = mirrors[index]
  const tex = paint(768, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 14, h)
    const stops = [0, 0.28, 0.5, 0.65, 1]
    stops.forEach((offset, i) => g.addColorStop(offset, palette[i]))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 2; i++) {
      const ridge = Array.from({ length: 44 }, (_, j) => [
        j * 18,
        154 + i * 42 + 16 * Math.sin(j * 4.4 + i) + 28 * Math.cos(j * 0.62 + i),
      ])
      polygon(ctx, palette[5 + i], [0, h], ...ridge, [w, h])
    }
    const glint = ctx.createRadialGradient(423, 126, 4, 423, 126, 73)
    glint.addColorStop(0, '#fff')
    glint.addColorStop(1, '#fff99300')
    ctx.fillStyle = glint
    ctx.fillRect(0, 0, w, h)
    for (const x of [230, 270, 650])
      polygon(ctx, '#ffffff44', [x, 0], [x + 18, 0], [x - 80, h], [x - 110, h])
    polygon(ctx, '#fff8', [110, 14], [416, 16], [124, 24])
  })
  const v = [],
    uv = [],
    idx = []
  for (let i = 0; i <= 24; i++) {
    const a = (i / 12 - 1) * 1.21
    const f = Math.abs(a)
    const half = 0.055 - 0.016 * (f / 1.21) ** 6
    for (const sign of [-1, 1]) {
      const bridge = sign < 0 ? 0.028 * Math.max(0, 1 - f * 3.2) : 0
      v.push(0.017 + 0.155 * Math.cos(a), -0.021 + sign * half + bridge, 0.148 * Math.sin(a))
      uv.push(i / 24, (sign + 1) / 2)
    }
    const j = 2 * i
    if (i) idx.push(j - 2, j - 1, j, j, j - 1, j + 1)
  }
  return decal(v, uv, idx, tex)
}

function beanie(t, pom) {
  const base = pom ? 0xea365d : 0x1cb8a7
  const rib = pom ? 0xb92350 : 0x098d89
  const trim = pom ? 0xffcda7 : 0x96f3d4
  // Soft crown folds back above a ribbed cuff. The strap goes over the cuff.
  t.loft(
    [
      [-0.052, 0.13, 0.122, -0.005],
      [0.043, 0.146, 0.131, -0.006],
      [0.089, 0.138, 0.128, -0.012],
      [0.103, 0.134, 0.124, -0.016],
      [0.138, 0.11, 0.102, -0.027],
      [0.161, 0.075, 0.072, -0.043],
      [0.175, 0.035, 0.034, -0.049],
    ],
    (j) => (j === 2 ? trim : j === 5 ? rib : base),
    18,
    1,
    0.002,
  )
  t.loft(
    [
      [0.015, 0.144, 0.135, -0.003],
      [0.038, 0.156, 0.14, -0.004],
      [0.076, 0.153, 0.137, -0.005],
      [0.083, 0.143, 0.13, -0.005],
    ],
    (j, a, i) => (j === 2 ? trim : i % 2 ? base : rib),
    36,
  )
  t.box([0.152, 0.058, 0], [0.009, 0.036, 0.057], ink)
  t.badge([0.158, 0.048, 0], 0.042, 1, white)
  if (pom) t.oval([-0.05, 0.201, 0], [0.052, 0.05, 0.052], trim, 10, 5)
}

function helmet(c, material, headwear) {
  const t = new Tailor()
  // Balaclava, lower mask and shell.
  t.loft(
    [
      [-0.151, 0.073, 0.074, 0.009],
      [-0.114, 0.119, 0.096, 0.023],
      [-0.06, 0.129, 0.112, 0.012],
      [0.01, 0.122, 0.117],
    ],
    ink,
  )
  t.loft(
    [
      [-0.137, 0.073, 0.095, 0.041],
      [-0.122, 0.099, 0.111, 0.033],
      [-0.077, 0.114, 0.112, 0.03],
      [-0.062, 0.109, 0.104, 0.036],
    ],
    shell,
  )
  for (let i = -2; i <= 2; i++)
    t.box([0.142 - Math.abs(i) * 0.003, -0.096, i * 0.011], [0.003, 0.014, 0.004], rubber)
  const cap = helmets[headwear]
  if (!cap) beanie(t, headwear === 4)
  else
    t.loft(
      [
        [-0.053, 0.132, 0.129, -0.008],
        [0.018, 0.153, 0.136, -0.003],
        [0.052, 0.154, 0.133],
        [0.099, 0.125, 0.113, -0.003],
        [0.129, 0.083, 0.076, -0.005],
        [0.139, 0.038, 0.034],
      ],
      (j) => (j === 0 ? cap[1] : cap[0]),
      18,
    )
  t.loft(
    [
      [-0.036, 0.144, 0.136],
      [0.012, 0.144, 0.136],
      [0.019, 0.145, 0.137],
    ],
    (j) => (j ? c.base : rubber),
    18,
  )
  if (cap)
    t.loft(
      [
        [0.031, 0.158, 0.135, 0.016],
        [0.043, 0.158, 0.135, 0.016],
        [0.054, 0.149, 0.129, 0.004],
      ],
      (j) => (j ? cap[2] : rubber),
      18,
    )
  for (const s of [-1, 1]) {
    t.oval([-0.016, -0.063, s * 0.109], [0.064, 0.072, 0.027], rubber)
    t.box([-0.012, -0.009, s * 0.138], [0.041, 0.026, 0.006], white)
    t.box([-0.012, -0.009, s * 0.142], [0.007, 0.027, 0.003], shell, [0, 0, -0.42])
    if (!cap) continue
    for (let i = 0; i < 3; i++) {
      t.box([-0.073 + i * 0.029, 0.078, s * (0.105 + i * 0.006)], [0.009, 0.021, 0.009], rubber, [
        s * -0.36,
        0,
        -0.42,
      ])
    }
  }
  // Goggle rim and back pad cover the bridge between helmet and lens.
  t.loft(
    [
      [-0.087, 0.089, 0.085, 0.046],
      [-0.075, 0.113, 0.131, 0.042],
      [-0.047, 0.129, 0.137, 0.034],
      [0.024, 0.13, 0.137, 0.033],
      [0.04, 0.115, 0.132, 0.031],
    ],
    (j) => (j === 0 ? shell : rubber),
    24,
  )
  return t.finish(material)
}

// Webbing and bags share the torso's rigid batch so that they follow every
// carve, tumble and grab without another draw call or an animation constraint.
function cargo(t, index) {
  if (index === 1) {
    // A diagonal sling, with a back strap and a zipped front pouch.
    t.box([-0.152, 0.267, -0.003], [0.02, 0.45, 0.047], ink, [-0.68, 0, 0])
    t.box([0.139, 0.374, -0.067], [0.022, 0.232, 0.045], ink, [-0.69, 0, 0])
    t.box([0.124, 0.172, 0.113], [0.023, 0.179, 0.049], ink, [-0.98, 0, 0])
    t.box([0, 0.49, -0.139], [0.257, 0.039, 0.046], ink)
    const tilt = [0.27, 0, 0]
    t.box([0.178, 0.285, 0], [0.079, 0.136, 0.255], rubber, tilt)
    t.box([0.218, 0.285, 0], [0.021, 0.116, 0.228], 0x364960, tilt)
    t.box([0.231, 0.322, 0.01], [0.009, 0.011, 0.22], ink, tilt)
    t.box([0.237, 0.288, 0.083], [0.01, 0.031, 0.012], 0xff7926, tilt)
    t.badge([0.23, 0.271, -0.065], 0.062, 1, white)
    return
  }

  const color = index === 2 ? 0x1978da : 0xf66626
  const accent = index === 2 ? 0x67f7fc : 0xffca66
  for (const side of [-1, 1]) {
    // Shoulder padding flattens into a chest strap with a side buckle.
    t.box([0.131, 0.35, 0.111 * side], [0.034, 0.232, 0.052], ink, [0.024 * side, 0, -0.078])
    t.box([0.144, 0.395, 0.11 * side], [0.021, 0.082, 0.034], slate)
    t.box([0.143, 0.315, 0.111 * side], [0.02, 0.028, 0.046], color)
    t.box([0.048, 0.497, 0.129 * side], [0.186, 0.035, 0.049], ink, [0, 0, -0.34])
    t.box([0.085, 0.194, 0.149 * side], [0.037, 0.183, 0.043], ink, [-0.57 * side, 0, -0.64])
  }
  t.box([0.165, 0.345, 0], [0.012, 0.022, 0.202], ink)
  t.box([0.174, 0.345, -0.033], [0.016, 0.035, 0.042], slate)
  t.loft(
    [
      [0.078, 0.061, 0.107, -0.204],
      [0.106, 0.089, 0.148, -0.206],
      [0.152, 0.093, 0.153, -0.21],
      [0.343, 0.084, 0.147, -0.213],
      [0.401, 0.078, 0.137, -0.213],
      [0.436, 0.054, 0.104, -0.21],
    ],
    (j, a) => (j < 2 ? ink : Math.cos(a) < -0.5 ? color : shell),
    12,
    0.65,
  )
  t.box([-0.301, 0.216, 0], [0.059, 0.17, 0.218], ink)
  t.box([-0.328, 0.214, 0], [0.019, 0.147, 0.207], color)
  t.box([-0.338, 0.266, 0], [0.007, 0.012, 0.204], rubber)
  t.box([-0.345, 0.248, 0.078], [0.009, 0.037, 0.012], accent)
  t.badge([-0.339, 0.179, 0], 0.106, -1, white)
  t.box([-0.297, 0.369, 0], [0.013, 0.02, 0.166], accent)
  for (const side of [-1, 1]) {
    t.box([-0.22, 0.201, side * 0.15], [0.094, 0.124, 0.041], slate)
    t.box([-0.22, 0.262, side * 0.154], [0.1, 0.025, 0.04], ink)
    t.box([-0.22, 0.287, side * 0.153], [0.062, 0.026, 0.028], accent)
  }
}

function jacket(c, material, pack) {
  const t = new Tailor()
  // Tapered anorak. Leave a little volume over the waist and beneath the hood.
  t.loft(
    [
      [-0.059, 0.144, 0.183],
      [-0.037, 0.156, 0.193],
      [0.006, 0.165, 0.199],
      [0.036, 0.169, 0.194, 0.006],
      [0.069, 0.149, 0.179],
      [0.099, 0.162, 0.19, -0.008],
      [0.164, 0.146, 0.17],
      [0.33, 0.15, 0.192, 0.006],
      [0.403, 0.162, 0.213, 0.005],
      [0.47, 0.142, 0.222, 0.005],
      [0.518, 0.105, 0.193, 0.005],
      [0.544, 0.076, 0.112],
    ],
    (j, a) =>
      c.band && j === 7
        ? c.band
        : j === 0
          ? c.panel
          : j === 1 || j === 4
            ? c.shadow
            : j >= 8 && Math.cos(a) < -0.55
              ? c.panel
              : j >= 9
                ? c.light
                : c.base,
    16,
    0.88,
    0.002,
  )
  // Zips and storm flaps.
  t.box([0.156, 0.25, 0], [0.018, 0.21, 0.016], ink, [0, 0, -0.06])
  t.box([0.165, 0.392, 0], [0.013, 0.12, 0.016], ink, [0, 0, -0.057])
  t.box([0.172, 0.422, -0.004], [0.012, 0.057, 0.019], slate)
  t.box([0.18, 0.398, -0.004], [0.005, 0.01, 0.019], white)
  t.box([0.153, 0.331, 0.084], [0.016, 0.124, 0.012], c.shadow, [0, -0.36, 0])
  t.box([0.158, 0.381, 0.086], [0.009, 0.047, 0.008], ink, [0, -0.36, 0])
  for (const side of [-1, 1]) {
    t.box([0.118, 0.184, side * 0.126], [0.017, 0.122, 0.013], ink, [0.46 * side, -side * 0.58, 0.43])
    t.box([0.104, 0.224, side * 0.148], [0.012, 0.031, 0.012], slate, [0, 0, 0.43])
  }
  if (!pack) {
    t.badge([0.163, 0.366, -0.081], 0.084, 1, c.band === 0xedf7ff ? ink : white)
    t.badge([-0.151, 0.242, 0], 0.13, -1, c.base === 0xeff7ff ? c.panel : white)
  }
  // Hollow rolled hood with high rear and a fleece-lined collar.
  t.loft(
    [
      [0.328, 0.048, 0.08, -0.138],
      [0.409, 0.073, 0.176, -0.151],
      [0.479, 0.095, 0.194, -0.136],
      [0.532, 0.107, 0.178, -0.116],
      [0.576, 0.096, 0.13, -0.095],
      [0.589, 0.073, 0.113, -0.08],
    ],
    (j) => [c.shadow, c.base, c.base, c.light, c.shadow][j],
    14,
    0.94,
    0.004,
  )
  t.loft(
    [
      [0.446, 0.165, 0.167],
      [0.49, 0.166, 0.16],
      [0.548, 0.16, 0.142, 0.019],
      [0.563, 0.15, 0.129, 0.016],
    ],
    (j) => (j === 2 ? c.shadow : c.base),
    14,
  )
  t.loft(
    [
      [0.514, 0.127, 0.125, 0.019],
      [0.593, 0.124, 0.112, 0.024],
      [0.66, 0.097, 0.097, 0.03],
    ],
    ink,
  )
  if (pack) cargo(t, pack)
  return t.finish(material)
}

function sleeve(c, material, upper, side) {
  const t = new Tailor()
  if (upper) {
    t.loft(
      [
        [-0.339, 0.065],
        [-0.302, 0.089],
        [-0.28, 0.082],
        [-0.269, 0.093],
        [-0.226, 0.087],
        [-0.21, 0.093],
        [-0.086, 0.097],
        [-0.059, 0.11],
        [0.006, 0.107],
        [0.055, 0.086],
        [0.085, 0.05],
      ],
      (j, a) => (j < 2 ? c.shadow : j > 5 && Math.cos(a) < 0.25 ? c.panel : j === 9 ? c.light : c.base),
      12,
      1,
      0.003,
    )
    if (side < 0) {
      t.loft(
        [
          [-0.192, 0.097],
          [-0.177, 0.097],
          [-0.165, 0.097],
          [-0.134, 0.099],
        ],
        (j) => (j === 1 ? c.base : c.band || white),
        12,
      )
    } else {
      t.box([0.074, -0.134, 0.049], [0.04, 0.091, 0.091], c.shadow, [0, -0.53, 0])
      t.box([0.081, -0.127, 0.054], [0.036, 0.083, 0.087], c.panel, [0, -0.53, 0])
      t.badge([0.115, -0.145, 0.046], 0.044, 1, white)
    }
  } else {
    t.loft(
      [
        [-0.317, 0.055],
        [-0.307, 0.066],
        [-0.273, 0.065],
        [-0.258, 0.078],
        [-0.24, 0.078],
        [-0.22, 0.07],
        [-0.19, 0.081],
        [-0.11, 0.082],
        [-0.074, 0.091],
        [-0.055, 0.081],
        [0, 0.086],
        [0.026, 0.074],
        [0.043, 0.04],
      ],
      (j, a) =>
        j < 2
          ? ink
          : j === 2
            ? c.light
            : j === 5
              ? c.shadow
              : j === 11 || (j > 6 && Math.cos(a) < 0.35)
                ? c.panel
                : c.base,
      12,
      1,
      0.0035,
    )
    t.box([0.05, -0.293, 0.024], [0.024, 0.029, 0.062], slate, [0, -0.46, 0])
  }
  return t.finish(material)
}

function mitten(material, side) {
  const t = new Tailor()
  t.loft(
    [
      [-0.155, 0.031, 0.029, -0.009],
      [-0.14, 0.048, 0.036],
      [-0.085, 0.059, 0.039],
      [-0.05, 0.052, 0.043],
      [-0.022, 0.044, 0.041],
      [0.009, 0.05, 0.046],
      [0.035, 0.048, 0.046],
    ],
    (j, a) => (j === 4 ? slate : j === 3 || Math.sin(a) * side > 0.55 ? shell : ink),
    10,
    0.71,
  )
  t.oval([0.049, -0.077, -0.023 * side], [0.024, 0.052, 0.021], ink, 8)
  t.box([0.003, -0.065, 0.037 * side], [0.056, 0.013, 0.011], seam)
  return t.finish(material)
}

function pants(c, material, upper, side) {
  const t = new Tailor()
  const shell = c.guard || 0x202c42,
    slate = c.flap || 0x324259
  if (upper) {
    t.loft(
      [
        [-0.467, 0.076],
        [-0.439, 0.114],
        [-0.388, 0.109],
        [-0.37, 0.119],
        [-0.348, 0.108],
        [-0.31, 0.112],
        [-0.155, 0.12],
        [-0.098, 0.126],
        [-0.065, 0.121],
        [0.022, 0.133],
        [0.056, 0.129],
        [0.115, 0.089],
        [0.141, 0.044],
      ],
      (j, a) => (j < 2 && Math.cos(a) > 0.6 ? slate : j === 1 || j === 3 ? shell : c.pants),
      12,
      0.93,
      0.004,
    )
    // Outboard cargo pockets.
    t.box([0, -0.212, 0.116 * side], [0.146, 0.138, 0.032], shell)
    t.box([0, -0.153, 0.132 * side], [0.152, 0.041, 0.021], slate)
    t.box([0.031, -0.157, 0.143 * side], [0.053, 0.015, 0.003], ink)
    t.box([0.056, -0.157, 0.145 * side], [0.006, 0.015, 0.003], white)
  } else {
    t.loft(
      [
        [-0.387, 0.068],
        [-0.371, 0.092],
        [-0.34, 0.098],
        [-0.314, 0.106],
        [-0.27, 0.094],
        [-0.248, 0.103],
        [-0.21, 0.091],
        [-0.166, 0.108],
        [-0.11, 0.098],
        [-0.078, 0.105],
        [-0.037, 0.116],
        [0.011, 0.11],
        [0.055, 0.098],
        [0.084, 0.065],
      ],
      (j, a) =>
        j === 0 || j === 3 || j === 5 || j === 8
          ? shell
          : j >= 8 && Math.cos(a) > 0.35
            ? slate
            : c.pants,
      12,
      0.92,
      0.005,
    )
  }
  return t.finish(material)
}

function boot(c, material) {
  const t = new Tailor()
  t.loft(
    [
      [0.029, 0.167, 0.079, 0.028],
      [0.047, 0.174, 0.081, 0.031],
      [0.059, 0.17, 0.077, 0.032],
      [0.071, 0.161, 0.074, 0.029],
      [0.106, 0.155, 0.072, 0.029],
      [0.131, 0.124, 0.067, 0.011],
      [0.164, 0.1, 0.066, -0.012],
      [0.209, 0.093, 0.068, -0.02],
      [0.233, 0.091, 0.07, -0.021],
    ],
    (j) => [ink, white, slate, ink, shell, ink, shell, ink][j],
    12,
    0.63,
  )
  t.box([-0.124, 0.15, 0], [0.025, 0.239, 0.132], ink, [0, 0, 0.14])
  t.box([-0.143, 0.259, 0], [0.022, 0.042, 0.126], c.light, [0, 0, 0.14])
  t.box([-0.145, 0.201, 0], [0.018, 0.087, 0.052], slate, [0, 0, 0.14])
  for (const s of [-1, 1]) {
    t.box([-0.031, 0.081, s * 0.077], [0.202, 0.086, 0.023], slate)
    t.box([-0.065, 0.113, s * 0.079], [0.078, 0.097, 0.02], ink, [0, 0, 0.14])
    t.box([-0.065, 0.133, s * 0.091], [0.024, 0.024, 0.009], seam)
    t.box([0.079, 0.118, s * 0.076], [0.038, 0.064, 0.022], white, [0, 0, -0.65])
  }
  t.box([0.132, 0.109, 0], [0.06, 0.041, 0.152], ink, [0, 0, -0.25])
  t.box([0.144, 0.126, 0], [0.019, 0.02, 0.151], white, [0, 0, -0.25])
  t.box([0.06, 0.165, 0], [0.055, 0.036, 0.157], slate, [0, 0, -0.58])
  return t.finish(material)
}

// Aim a tailored segment down its local -Y axis. The reference direction keeps pockets
// facing outwards even as the elbows and knees fold.
const down = V(),
  forward = V(),
  lateral = V(),
  previous = V(),
  basis = new THREE.Matrix4()
function segment(mesh, from, to, length, facing, step) {
  down.subVectors(from, to)
  mesh.scale.y = down.length() / length
  down.normalize()
  lateral.crossVectors(facing, down).normalize()
  // Carry the previous sleeve/glove orientation across a change of axis.
  // Directly rebuilding it from a pole alone would let it flip 180 degrees.
  if (step !== undefined) {
    previous.set(0, 0, 1).applyQuaternion(mesh.quaternion)
    previous.addScaledVector(down, -down.dot(previous)).normalize()
    const twist = Math.atan2(down.dot(forward.crossVectors(previous, lateral)), previous.dot(lateral))
    lateral.copy(previous).applyAxisAngle(down, clamp(twist, -10 * step, 10 * step))
  }
  forward.crossVectors(down, lateral)
  mesh.quaternion.setFromRotationMatrix(basis.makeBasis(forward, down, lateral))
  mesh.position.copy(from)
}

// Two-bone IK pins the boots to the deck and the grabbing palm to the near edge.
const axis = V(),
  offset = V()
function bend(out, a, b, pole, upper, lower) {
  axis.subVectors(b, a)
  const d = Math.max(0.00001, axis.length())
  axis.normalize()
  const along = (upper * upper - lower * lower + d * d) / (2 * d)
  const height = Math.sqrt(Math.max(0.0001, upper * upper - along * along))
  offset.copy(pole).addScaledVector(axis, -axis.dot(pole)).normalize()
  out.copy(a).addScaledVector(axis, along).addScaledVector(offset, height)
}

function refit(piece, replacement) {
  piece.geometry.dispose()
  piece.geometry = replacement.geometry
}

function validChoice(options, index) {
  return Number.isInteger(index) && index >= 0 && index < options.length ? index : 0
}

export class Rider {
  constructor() {
    this.root = new THREE.Group()
    this.cloth = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 9, specular: 0x0a0c11 })
    this.equip(0, 0)
  }
  equip(boardIndex = 0, outfitIndex = 0, style = {}) {
    boardIndex = validChoice(boards, boardIndex)
    outfitIndex = validChoice(coats, outfitIndex)
    const legs = validChoice(kit.pants, style?.pants)
    const headwear = validChoice(kit.headwear, style?.headwear)
    const lens = validChoice(kit.lens, style?.lens)
    const pack = validChoice(kit.pack, style?.pack)
    const before = this.style
    const changedBoard = boardIndex !== this.boardIndex
    const changedCoat = outfitIndex !== this.outfitIndex
    this.boardIndex = boardIndex
    this.outfitIndex = outfitIndex
    this.style = { pants: legs, headwear, lens, pack }
    const coat = coats[outfitIndex],
      colors = trouserColors[legs]
    const c = colors ? { ...coat, pants: colors[0], guard: colors[1], flap: colors[2] } : coat,
      mat = this.cloth
    // Keep the rig and spring history in place during locker changes. In
    // particular, a clothing swap must not repaint the two large board maps.
    if (before) {
      if (changedBoard) {
        this.board.children.forEach((decal, i) => {
          decal.material.map.dispose()
          decal.material.map = graphic(boardIndex, i === 0)
        })
      }
      if (changedCoat || pack !== before.pack) refit(this.body, jacket(c, mat, pack))
      if (changedCoat || headwear !== before.headwear) refit(this.head, helmet(c, mat, headwear))
      if (lens !== before.lens) {
        const previous = this.head.children[0]
        previous.geometry.dispose()
        previous.material.map.dispose()
        previous.material.dispose()
        this.head.remove(previous)
        this.head.add(visor(lens))
      }
      for (const limb of this.limbs) {
        if (changedCoat) {
          refit(limb.boot, boot(c, mat))
          refit(limb.upper, sleeve(c, mat, true, limb.s))
          refit(limb.lower, sleeve(c, mat, false, limb.s))
        }
        if (legs !== before.pants || (!legs && changedCoat)) {
          refit(limb.thigh, pants(c, mat, true, limb.s))
          refit(limb.shin, pants(c, mat, false, limb.s))
        }
      }
      return
    }
    this.board = snowboard(boardIndex, mat)
    this.body = jacket(c, mat, pack)
    this.head = helmet(c, mat, headwear)
    this.head.add(visor(lens))
    this.root.add(this.board, this.body, this.head)
    this.limbs = [-1, 1].map((s) => {
      const pieces = {
        boot: boot(c, mat),
        thigh: pants(c, mat, true, s),
        shin: pants(c, mat, false, s),
        upper: sleeve(c, mat, true, s),
        lower: sleeve(c, mat, false, s),
        hand: mitten(mat, s),
      }
      this.root.add(...Object.values(pieces))
      pieces.boot.position.set(0, 0, s * 0.308)
      pieces.boot.rotation.y = -0.31 * s
      return { ...pieces, s, ankle: V(-0.022, 0.145, s * 0.308), legFront: V(0.92, 0, s * 0.39) }
    })
    this.pose(this.lastPose || {})
  }
  // Closed-form damped spring, stable at low frame rates and in slow motion.
  // The leg drive responds first. Shoulders, elbows and wrists follow with
  // progressively less damping, so a change of edge carries through the body.
  ease(key, goal, omega, damping = 0.78) {
    const c = this.channels[key]
    if (!c || this.resetPose) {
      this.channels[key] = { x: goal, v: 0 }
      return goal
    }
    const a = damping * omega,
      w = Math.sqrt(1 - damping * damping) * omega
    const e = Math.exp(-a * this.step),
      cosine = e * Math.cos(w * this.step),
      sine = (e * Math.sin(w * this.step)) / w
    const x = c.x - goal
    c.x = goal + x * cosine + (c.v + a * x) * sine
    c.v = c.v * cosine - (a * c.v + omega * omega * x) * sine
    return c.x
  }
  pose(state) {
    this.lastPose = state
    if (state.hero) {
      this.coverPose(state.time || 0)
      this.lastTime = undefined
      return
    }
    const {
      time = 0,
      dt = time - this.lastTime,
      steer = 0,
      carve = steer,
      tuck = 0,
      brake = 0,
      air = 0,
      airTime = 0,
      grab = 0,
      grind = 0,
      compress = 0,
      fall = 0,
      switchStance = false,
      lean = 0,
      speed = 0,
      spinRate = 0,
      flipRate = 0,
      spinWind = 0,
      flipWind = 0,
      charge = 0,
      landing = 0,
      load = 0,
      bump = 0,
      pitch = 0,
      roll = 0,
    } = state
    this.channels ??= Object.create(null)
    this.resetPose = this.lastTime === undefined || time < this.lastTime || time - this.lastTime > 0.34
    this.step = Number.isFinite(dt) ? clamp(dt, 0, 0.2) : 0
    this.lastTime = time
    const direction = switchStance ? -1 : 1
    const travel = clamp(this.ease('stance', direction, 19, 0.88), -1, 1)
    const v = clamp(speed / 31, 0, 1)
    const hit = Math.sin(Math.PI * Math.pow(clamp(fall, 0, 1), 0.72))
    const ride = (1 - air) * (1 - hit)
    const edge = clamp(0.36 * steer + 0.64 * carve, -1, 1) * ride
    const pressure = Math.abs(edge)
    const drive = lean * ride * (1 - brake)
    const low = tuck * ride * (1 - 0.6 * brake)
    const coast = (1 - 0.6 * pressure) * (1 - low) * (1 - brake)
    const release = 1 - landing
    // Sit back into the bindings as the jump loads. Blend to a fixed
    // height, so advancing onto the face of a kicker won't make us bob.
    const sit = clamp(this.ease('sit', ride * THREE.MathUtils.smoothstep(charge, 0, 1), 36, 0.87), 0, 1)
    const pop = air * release * Math.exp(-((airTime - 0.09) ** 2) / 0.009)
    const hang = air * release * THREE.MathUtils.smoothstep(airTime, 0.09, 0.34)
    const spin = hang * spinRate,
      flip = hang * flipRate
    // The gaze leads the rotation, then the shoulders unwind and the
    // hands follow. Signed inputs let a frontside wind-up mirror a backside.
    const wind = spinWind * release * (1 - hit)
    const coil = flipWind * release * (1 - hit)
    const rotation = Math.min(1, Math.abs(spin) + Math.abs(flip))
    const reach = clamp(this.ease('grab', grab * (1 - 0.87 * landing), 32, 0.91), 0, 1)
    // Push the nose away during the float, drawing up the rear knee.
    // Pull back in for fast rotations and release both legs before contact.
    const float = Math.sin(Math.min(Math.PI, Math.max(0, airTime - 0.24) * 3.1))
    const extend = hang * (0.33 + 0.67 * float) * (1 - 0.73 * rotation)
    const scissor = extend * 0.266 + 0.076 * spin - 0.072 * flip
    // Keep grabbing with the original hand through the release of a switch landing.
    if (this.resetPose || reach < 0.055) this.grabSide = direction
    const handSide = this.grabSide
    const edgeLag = this.ease('balance', edge, 9, 0.74)
    const transfer = edge - edgeLag
    const impact = this.ease('compression', compress, 32, 0.63)
    const terrain = this.ease('suspension', bump * ride, 19, 0.64)
    const speedPhase = (this.stride = this.resetPose ? 0 : this.stride + this.step * (2.2 + 3.7 * v))
    const sway = Math.sin(speedPhase) * 0.69 + Math.sin(speedPhase * 1.69 + 0.33) * 0.31
    const breathe = Math.sin(2.3 * time)
    const balance = Math.sin(speedPhase * 0.63 + 1.1)
    const dip = (0.009 + 0.014 * v) * sway * ride + 0.008 * breathe
    const knees = clamp(
      0.055 * v +
        0.1 * drive +
        0.215 * low +
        0.159 * brake +
        0.12 * pressure +
        0.094 * grind +
        0.136 * load +
        0.24 * impact +
        0.043 * terrain +
        0.22 * hang +
        0.127 * rotation -
        0.127 * pop -
        0.155 * extend -
        0.047 * landing * air,
      -0.055,
      0.403,
    )
    const height = mix(clamp(0.873 - knees + dip, 0.43, 0.903), 0.397 + 0.004 * breathe, sit)
    const hipX =
      -0.105 -
      knees * 0.46 +
      0.202 * edge +
      0.063 * transfer -
      0.072 * brake +
      0.025 * balance * ride -
      0.025 * terrain
    const hipZ =
      (-0.033 -
        0.108 * drive -
        0.052 * low +
        0.12 * brake +
        0.058 * impact -
        0.044 * pressure +
        0.064 * flip +
        scissor) *
        travel +
      0.021 * sway * coast
    const hip = this.body.position
    hip.set(
      this.ease('hipX', mix(mix(hipX, -0.266 + 0.144 * edge, sit), -0.203, reach) - hit * 0.19, 24),
      this.ease('hipY', mix(height, 0.434, reach) * (1 - hit) + hit * 0.298, 31, 0.72),
      this.ease(
        'hipZ',
        mix(mix(hipZ, -0.021 * travel, sit), -0.079 * handSide, reach) + hit * 0.117,
        21,
      ),
    )
    // Enforce reach of both legs before solving the knees. When weighted over
    // the front binding, it is the trailing leg that limits pelvis height.
    for (const { s, ankle } of this.limbs) {
      const dx = hip.x + s * 0.029 * travel - ankle.x,
        dz = hip.z + s * 0.104 - ankle.z
      const limit = ankle.y + Math.sqrt(Math.max(0.01, 0.832 ** 2 - dx * dx - dz * dz))
      hip.y = Math.min(hip.y, limit)
    }
    const leanX = Math.min(
      1.04,
      0.255 +
        0.088 * v +
        0.39 * low +
        0.19 * drive +
        0.202 * pressure +
        0.18 * edge +
        0.15 * brake +
        0.18 * impact +
        0.207 * hang +
        0.27 * Math.abs(flip) +
        0.15 * load +
        0.059 * sway +
        0.15 * transfer +
        0.061 * terrain,
    )
    const incline =
      (-0.086 -
        0.303 * drive -
        0.344 * low +
        0.306 * brake -
        0.093 * pressure +
        0.345 * flip +
        0.18 * coil -
        0.22 * extend +
        0.12 * impact +
        0.035 * balance +
        0.084 * terrain -
        0.07 * pitch) *
      travel
    // Torso unwinds into the line of travel; the head spots a turn before
    // the trailing shoulder catches it. Braking opens the chest into the skid.
    const twist =
      (0.643 -
        0.462 * edge -
        0.18 * transfer +
        0.177 * drive -
        0.31 * low +
        0.19 * brake +
        0.081 * balance +
        0.029 * breathe) *
        travel +
      0.66 * spin +
      0.39 * wind -
      0.24 * extend * travel -
      0.46 * grind
    const fold = mix(leanX, 0.83 + 0.097 * edge, sit) - 0.148 * pop
    const sweep = mix(incline, -0.28 * travel + 0.113 * coil, sit)
    const turn = mix(twist, (0.489 - 0.28 * edge) * travel + 0.34 * wind, sit)
    this.body.rotation.set(
      this.ease('spineX', mix(sweep, (0.067 + 0.126 * flip) * handSide, reach) + hit * 0.62, 18, 0.71),
      this.ease('spineY', mix(turn, 0.542 * handSide + 0.162 * spin, reach) - hit * 0.67, 16, 0.74),
      this.ease('spineZ', -mix(fold, 0.81, reach) + hit * 1.69, 18, 0.72),
      'ZXY',
    )
    const local = (x, y, z) => V(x, y, z).applyQuaternion(this.body.quaternion).add(hip)
    this.head.position.copy(local(0.043, 0.628, -0.019 * travel)).add(V(0.006, 0.06, 0))
    this.head.rotation.set(
      this.ease(
        'headX',
        (0.051 + 0.21 * edge + 0.115 * roll + 0.068 * balance) * travel +
          0.29 * flip +
          0.13 * coil +
          0.28 * hit,
        19,
      ),
      this.ease(
        'headY',
        mix(
          (1.31 - 0.565 * edge - 0.15 * transfer + 0.087 * sway) * travel +
            0.52 * spin +
            0.31 * wind -
            0.62 * grind,
          0.91 * handSide + 0.336 * spin,
          reach,
        ),
        24,
      ),
      this.ease(
        'headZ',
        -0.14 -
          0.135 * low -
          0.124 * drive -
          0.101 * pressure -
          0.209 * sit -
          0.24 * hang -
          0.147 * reach +
          0.237 * flip +
          0.1 * coil +
          0.167 * pop +
          0.19 * landing +
          0.03 * breathe +
          0.71 * hit,
        19,
      ),
      'YXZ',
    )
    const twistStep = this.resetPose ? undefined : this.step
    for (const limb of this.limbs) {
      const { s, ankle, legFront, thigh, shin, upper, lower, hand } = limb
      const front = (1 - s * travel) * 0.5
      const grabs = s === handSide
      const socket = V(hip.x + s * 0.029 * travel, hip.y, hip.z + s * 0.104)
      const knee = V()
      const offset = this.ease(
        'knee' + s,
        0.41 +
          0.21 * pressure * (1 - front) -
          0.19 * front * drive +
          0.23 * brake +
          0.19 * hang +
          0.119 * sway * s * ride -
          0.142 * s * transfer +
          0.13 * grind +
          (0.172 - 0.12 * front) * sit +
          (1 - 2 * front) * scissor,
        21,
      )
      const poleZ = s * mix(offset, grabs ? 0.75 : 0.48, reach)
      bend(knee, socket, ankle, V(0.96, 0, poleZ), 0.432, 0.412)
      legFront.set(0.92, 0.82, poleZ)
      segment(thigh, socket, knee, 0.432, legFront, twistStep)
      legFront.y = 0
      segment(shin, knee, ankle, 0.412, legFront, twistStep)
      // Independent hand targets. The leading hand follows the snow while
      // the trailing hand arcs upward to counterbalance the turn.
      const shoulder = local(0.003, 0.466, s * 0.193)
      const phase = speedPhase * 0.74 + s * 0.82
      const drift = Math.sin(phase) * 0.056 + 0.035 * Math.cos(phase * 1.68)
      const high = 1 - 2 * front
      const open = 0.26 + 0.061 * v + 0.116 * pressure + 0.179 * brake + 0.18 * hang + 0.235 * grind
      const out = V(
        -0.086 +
          0.336 * front +
          0.285 * edge * front +
          0.35 * Math.max(0, -edge) * front -
          0.307 * pressure * (1 - front) -
          0.24 * transfer -
          0.162 * drive -
          0.163 * brake +
          drift +
          0.156 * spin * s,
        -0.412 +
          0.064 * v +
          0.19 * pressure +
          0.307 * brake +
          0.254 * hang +
          0.35 * grind +
          high * (0.246 * edge + 0.14 * brake - 0.18 * transfer + 0.064 * balance + 0.264 * flip) +
          drift -
          0.204 * impact +
          0.225 * pop,
        s * (open + 0.041 * sway) + travel * (0.177 * drive - 0.09 * pressure) + 0.1 * spin,
      )
      out.lerp(V(-0.218, -0.216 + drift, s * 0.194 + 0.37 * travel), low)
      out.lerp(V(-0.412 + 0.106 * front, -0.141 + 0.032 * sway, s * 0.264 + 0.261 * travel), sit)
      // Throw the arms on release. Let one hand float outward while the
      // other gathers close to the chest to carry a flip or spin.
      out.x += (0.128 * wind - 0.253 * spin) * s + 0.135 * pop
      out.y += (front - 0.47) * (0.44 * pop + 0.39 * extend + 0.234 * coil) + 0.148 * landing * air
      out.z -= travel * (0.21 * pop + 0.141 * extend)
      const gathered = clamp(0.5 + s * (0.33 * spin + 0.24 * flip), 0, 1)
      out.lerp(
        V(
          0.043 + 0.363 * gathered,
          0.096 - 0.394 * gathered + 0.12 * flip * s,
          s * (0.54 - 0.408 * gathered) - 0.09 * spin,
        ),
        rotation,
      )
      out.lerp(V(-0.288, 0.32 + s * 0.194 * Math.sin(fall * 17), s * 0.391), hit)
      const wrist = shoulder.clone().add(out)
      wrist.lerp(
        grabs
          ? V(0.21, 0.121, 0.089 * handSide)
          : V(
              0.185 + 0.153 * spin,
              0.777 + 0.071 * sway + 0.177 * flip + 0.223 * extend,
              -0.792 * handSide,
            ),
        reach,
      )
      const rate = 14 + 3 * front + 15 * reach
      wrist.set(
        this.ease('wx' + s, wrist.x, rate, 0.68),
        this.ease('wy' + s, wrist.y, rate, 0.68),
        this.ease('wz' + s, wrist.z, rate, 0.68),
      )
      wrist.sub(shoulder).clampLength(0.23, 0.608).add(shoulder)
      const elbow = V()
      const pole = V(-0.84, -0.39, s * 0.69).lerp(
        grabs ? V(0.81, -0.11, 0.49 * handSide) : V(-0.79, 0.44, -0.12 * handSide),
        reach,
      )
      bend(elbow, shoulder, wrist, pole, 0.308, 0.306)
      const facing = V(0.86, -0.18, -0.46 * travel)
      segment(upper, shoulder, elbow, 0.308, facing, twistStep)
      segment(lower, elbow, wrist, 0.306, facing, twistStep)
      const finger = wrist.clone().sub(elbow).normalize()
      finger.y -= 0.22 + 0.11 * breathe
      finger.lerp(grabs ? V(-0.52, -0.88, 0) : V(0.33, -0.56, -0.78 * handSide), reach)
      const tip = V(
        this.ease('fx' + s, finger.x, 23),
        this.ease('fy' + s, finger.y, 23),
        this.ease('fz' + s, finger.z, 23),
      )
        .setLength(0.15)
        .add(wrist)
      segment(hand, wrist, tip, 0.15, facing, twistStep)
    }
  }
  // Fixed key pose for the cover composition. It does not share any of
  // the gameplay springs or their history.
  coverPose(time) {
    const cycle = Math.sin(time * 2.7)
    const swing = cycle * 0.008 + Math.sin(time * 5.4) * 0.004
    const hip = this.body.position.set(-0.203, 0.434, -0.079)
    this.body.rotation.set(0.067, 0.542, -0.81, 'ZXY')
    const local = (x, y, z) => V(x, y, z).applyQuaternion(this.body.quaternion).add(hip)
    this.head.position.copy(local(0.043, 0.628, -0.019)).add(V(0.006, 0.06, 0))
    this.head.rotation.set(0.05, 0.908, -0.57 + cycle * 0.023, 'YXZ')
    for (const { s, ankle, legFront, thigh, shin, upper, lower, hand } of this.limbs) {
      const lead = s < 0
      const socket = V(hip.x + s * 0.028, hip.y, hip.z + s * 0.104)
      const knee = V()
      legFront.set(0.92, 0, 0.39 * s)
      bend(knee, socket, ankle, V(0.96, 0, s * (lead ? 0.48 : 0.75)), 0.432, 0.412)
      segment(thigh, socket, knee, 0.431, legFront)
      segment(shin, knee, ankle, 0.433, legFront)
      const shoulder = local(0.003, 0.466, s * 0.193)
      const wrist = lead ? V(0.185, 0.777 + swing, -0.792) : V(0.21, 0.121, 0.089)
      const pole = lead ? V(-0.79, 0.44, -0.12) : V(0.81, -0.11, 0.49)
      const elbow = V(),
        facing = V(0.86, -0.18, -0.46)
      bend(elbow, shoulder, wrist, pole, 0.308, 0.306)
      segment(upper, shoulder, elbow, 0.307, facing)
      segment(lower, elbow, wrist, 0.304, facing)
      segment(
        hand,
        wrist,
        lead ? V(0.235, 0.693 + swing, -0.91) : V(0.132, -0.011, 0.091),
        0.15,
        facing,
      )
    }
  }
}
