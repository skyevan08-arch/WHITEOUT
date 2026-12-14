import * as T from 'three'
import { trail, gate, section, ground, hash, noise, smooth, parkInRect, rampHeight } from './terrain.js'
import { pineGeometry, rockGeometry } from './forest.js'
import { Lift } from './lift.js'

const SIZE = 48
const HALF = SIZE / 2
const { floor, round, abs, min, max, sin, cos } = Math
const tileIndex = (v) => floor((v + HALF) / SIZE)
const tileKey = (i, j) => i + '/' + j
const tileLeft = (i) => i * SIZE - HALF
const snow = 0xf8fdff,
  white = 0xffffff,
  blue = 0x009ed1,
  mint = 0x48e5fb
const red = 0xff4f21,
  charcoal = 0x102e47,
  steel = 0x8295aa
const colors = new Map()
function color(id) {
  if (!colors.has(id)) colors.set(id, new T.Color(id))
  return colors.get(id)
}

// Batch park, sign and lift geometry together. These meshes use double-sided
// materials, with all coordinates in (x, elevation, distance) order here.
class Batch {
  positions = []
  colors = []
  indices = []
  face(points, id) {
    const start = this.positions.length / 3
    const { r, g, b } = color(id)
    for (const point of points) {
      this.positions.push(point[0], point[1], -point[2])
      this.colors.push(r, g, b)
    }
    for (let i = 2; i < points.length; ++i) {
      this.indices.push(start, start + i - 1, start + i)
    }
  }
  box(x, y, s, width, h, length, id, slope = 0) {
    const x0 = x - width / 2,
      x1 = x + width / 2,
      d = length / 2
    const y0 = y - slope * d - h / 2,
      y1 = y + slope * d - h / 2
    const a = [x0, y0, s - d],
      b = [x1, y0, s - d],
      c = [x1, y1, s + d],
      e = [x0, y1, s + d]
    const A = [x0, y0 + h, s - d],
      B = [x1, y0 + h, s - d],
      C = [x1, y1 + h, s + d],
      E = [x0, y1 + h, s + d]
    this.face([A, B, C, E], id)
    this.face([b, a, e, c], id)
    this.face([a, b, B, A], id)
    this.face([b, c, C, B], id)
    this.face([c, e, E, C], id)
    this.face([e, a, A, E], id)
  }
  geometry() {
    if (!this.positions.length) return null
    const geom = new T.BufferGeometry()
    geom.setIndex(this.indices)
    geom.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geom.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geom.computeVertexNormals()
    return geom
  }
}

// Low contrast wind ripples, snow grain and ice glitter. The texture is
// world-aligned so it doesn't shift as tiles stream in or change resolution.
function powderMap() {
  const width = 256,
    data = new Uint8Array(width * width * 4)
  for (let i = 0; i < width; ++i) {
    for (let j = 0; j < width; ++j) {
      const x = (i * Math.PI * 2) / width,
        y = (j * Math.PI * 2) / width
      const gust = sin(x * 8 + y * 2 + 2 * sin(y * 4 + x) + cos(x * 11))
      const flecks = hash(i, j, 70)
      const value = 243 + 13 * (flecks - 0.5) + 4 * gust + 2 * sin(44 * x + 4 * cos(y))
      const id = (i + width * j) * 4
      data[id] = value
      data[id + 1] = min(255, value + 4)
      data[id + 2] = min(255, value + 9)
      data[id + 3] = 255
    }
  }
  const tex = new T.DataTexture(data, width, width)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.generateMipmaps = true
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.anisotropy = 2
  tex.needsUpdate = true
  return tex
}

// The same cell always produces the same props regardless of quality or
// traversal direction. Their tree trunks and rock bounds are the colliders.
function scatter(x0, s0) {
  const result = parkInRect(x0, s0, x0 + SIZE, s0 + SIZE)
  const info = {}
  for (let j = s0 / 4; j < (s0 + SIZE) / 4; ++j) {
    for (let i = x0 / 4; i < (x0 + SIZE) / 4; ++i) {
      const x = 4 * (i + 0.11 + hash(i, j, 7) * 0.78)
      const s = 4 * (j + 0.11 + hash(i, j, 20) * 0.78)
      const row = section(s),
        y = ground(x, row, info)
      const { dx, rough, ridge, lake, roll } = info
      const gateApproach = abs(s - 100 * round(s / 100)) < 7
      const edge = max(13.8, row.width + 0.8) + (gateApproach ? 3.25 : 0)
      if (dx < edge || lake < 1.17 || (s < 152 && abs(x) < 6)) continue
      // Unmarked switchbacks open up wide traverses between bowls. They
      // connect the marked park runs through the gentler mountain saddles.
      if (ridge < 7.5) {
        const left = s + 0.78 * x - 197 + 5 * sin(0.06 * s)
        const right = s - 0.69 * x - 113 + 7 * cos(0.047 * s)
        if (abs(sin(0.012 * left)) < 0.085 || abs(sin(0.011 * right)) < 0.067) continue
      }
      const crossing = 76 + 620 * round((s - 76) / 620)
      if (abs(s - crossing) < 3.4 && abs(x - trail(crossing)) < 177) continue
      const angle = hash(i, j, 12) * 6.28,
        a = hash(i, j, 152)
      const weight = hash(i, j, 1154)
      const chance = hash(i, j, 892)
      if (ridge > 7 && weight < smooth(5, 17, ridge) * (0.17 + 0.46 * roll)) {
        // Staggered outcrops build long, broken flanks on the steeper ridges.
        const radius = 2.9 + 2.8 * a
        const h = 3.1 + 10 * chance * min(1, ridge / 16) + 4.2 * roll
        result.push({ x, s, y, type: 'rock', angle, height: h, radius, shade: 0.65 + 0.34 * weight })
      } else if (weight < 0.049 * rough) {
        const radius = 0.9 + 1.6 * a
        result.push({
          x,
          s,
          y,
          type: 'rock',
          angle,
          height: radius * (0.8 + chance),
          radius,
          shade: 0.85 + 0.14 * chance,
        })
      } else {
        const cover = noise(x * 0.024 + 72, s * 0.034 + 19)
        const density = (0.13 + 0.68 * smooth(0.27, 0.73, cover)) * (1 - smooth(6, 16, ridge))
        if (weight > density || ridge > 13) continue
        const h = 3 + 8 * a * (1 - smooth(5, 15, ridge)) + 2.9 * roll
        result.push({
          x,
          s,
          y,
          type: 'tree',
          angle,
          height: h,
          radius: 0.22 + 0.048 * h,
          shade: 0.65 + 0.35 * chance,
        })
      }
    }
  }
  return result
}

function terrainMesh(x0, s0, step, objects) {
  const n = SIZE / step,
    stride = n + 1
  const count = stride * stride + n * 4
  const positions = new Float32Array(count * 3)
  const colors = new Float32Array(count * 3)
  const uv = new Float32Array(count * 2)
  const indices = new Uint16Array((n * n + n * 4) * 6)
  const tint = new T.Color()
  const info = {}
  let k = 0
  function quad(a, b, c, d) {
    indices[k++] = a
    indices[k++] = b
    indices[k++] = d
    indices[k++] = b
    indices[k++] = c
    indices[k++] = d
  }
  for (let j = 0; j <= n; ++j) {
    const s = s0 + step * j
    const row = section(s)
    for (let i = 0; i <= n; ++i) {
      const x = x0 + step * i
      const id = j * stride + i
      const h = ground(x, row, info)
      const { dx, wind, rough, lake, roll, ridge } = info
      positions[id * 3] = x
      positions[id * 3 + 1] = h
      positions[id * 3 + 2] = -s
      uv[id * 2] = (x % 1e6) / 10
      uv[id * 2 + 1] = (s % 1e6) / 10
      // A pale packed piste, lightly shaded verges and mottled powder.
      const rim = 1 - smooth(0, 2.9, abs(dx - row.width + 0.6 + 0.75 * wind))
      tint
        .copy(color(0xf7fbff))
        .lerp(
          color(0x9db7de),
          0.2 * rim + (0.22 + 0.78 * rough) * (1 - roll) * 0.28 + 0.06 * wind + 0.013 * ridge,
        )
      if (lake < 1.18) {
        const ice = 0.57 * roll + 0.43 * wind
        tint.lerp(
          color(ice > 0.45 ? 0x7ed2e7 : 0x62b6d9),
          (1 - smooth(0.7, 1.13, lake)) * (0.53 + 0.47 * ice),
        )
      }
      tint.toArray(colors, id * 3)
      if (i && j) {
        const a = id - stride - 1
        if ((i + j) & 1) quad(a, a + 1, id, id - 1)
        else quad(a + 1, id, id - 1, a)
      }
    }
  }
  // Bake short-range occlusion where trees, boulders and cliffs touch snow,
  // including in the far field beyond the moving sun shadow.
  for (const item of objects) {
    if (item.type !== 'tree' && item.type !== 'rock') continue
    const radius = item.type === 'tree' ? item.height * 0.33 : item.radius * 1.55
    const cx = (item.x - x0) / step,
      cz = (item.s - s0) / step
    const r = radius / step
    for (let j = max(0, Math.ceil(cz - r)); j <= min(n, cz + r); ++j) {
      for (let i = max(0, Math.ceil(cx - r)); i <= min(n, cx + r); ++i) {
        const a = max(0, 1 - ((cx - i) ** 2 + (cz - j) ** 2) / (r * r))
        const offset = (j * stride + i) * 3
        colors[offset] *= 1 - 0.56 * a
        colors[offset + 1] *= 1 - 0.43 * a
        colors[offset + 2] *= 1 - 0.27 * a
      }
    }
  }
  // Skirts cover cracks along the edge between high and low LOD neighbours.
  const edge = []
  for (let i = 0; i < n; ++i) edge.push(i)
  for (let i = 0; i < n; ++i) edge.push(i * stride + n)
  for (let i = n; i > 0; --i) edge.push(n * stride + i)
  for (let i = n; i > 0; --i) edge.push(i * stride)
  const e0 = stride * stride
  for (let j = 0; j < edge.length; ++j) {
    const a = edge[j],
      b = e0 + j,
      c = (j + 1) % edge.length
    for (let k = 0; k < 3; ++k) {
      positions[b * 3 + k] = positions[a * 3 + k] - (k === 1 ? 4 : 0)
      colors[b * 3 + k] = colors[a * 3 + k]
    }
    uv[b * 2] = uv[a * 2]
    uv[b * 2 + 1] = uv[a * 2 + 1] - 0.4
    quad(a, b, e0 + c, edge[c])
  }
  const geometry = new T.BufferGeometry()
  geometry.setIndex(new T.BufferAttribute(indices, 1))
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new T.BufferAttribute(uv, 2))
  geometry.computeVertexNormals()
  return geometry
}

// Angular fabric sails carry the mountain mark on pistes and gates.
function banner(batch, x, s, side, high, wide, id) {
  const y = ground(x, section(s))
  const p = (u, v, z = 0) => [x + side * u * wide, y + v * high, s + z]
  const w = 0.026 + 0.008 * high
  batch.box(x, y + high * 0.48, s, w, high * 1.15, w, charcoal)
  batch.box(x, y + high * 0.2, s, w * 1.8, high * 0.44, w * 1.8, id)
  batch.box(x, y + high * 0.17, s, w * 1.95, high * 0.072, w * 1.95, white)
  batch.face([p(0, 0.4), p(1.02, 0.47, 0.08), p(0.97, 0.92, 0.12), p(0.65, 1, 0.1), p(0, 1)], id)
  batch.face(
    [p(0.1, 0.51, -0.02), p(0.85, 0.56, -0.02), p(0.85, 0.58, -0.02), p(0.1, 0.53, -0.02)],
    white,
  )
  for (let i = 0; i < 2; ++i) {
    const u = 0.07 + 0.25 * i,
      h = 0.71 + 0.078 * i
    batch.face(
      [
        p(u, 0.65, -0.018),
        p(u + 0.31, h, -0.018),
        p(u + 0.51, 0.65, -0.018),
        p(u + 0.31, h - 0.05, -0.018),
      ],
      white,
    )
  }
}

function kicker(batch, f) {
  const { x, s, length, width } = f
  const d = width / 2
  const p = (u, t, lift = 0) => {
    const z = s + t
    return [x + u, ground(x + u, section(z)) + rampHeight(f, x + u, z) + lift, z]
  }
  const edge = [-d, -d + 1.15, -d + 1.45, 0, d - 1.45, d - 1.15, d]
  for (let t = -length; t < 0; ++t) {
    for (let i = 1; i < edge.length; ++i) {
      const a = edge[i - 1],
        b = edge[i]
      const side = i === 1 || i === edge.length - 1
      const id = t === -1 ? mint : side ? 0xabcce7 : i === 2 || i === 5 ? blue : snow
      batch.face([p(a, t), p(b, t), p(b, t + 1), p(a, t + 1)], id)
    }
  }
  batch.face([p(-d, 0, -0.18), p(-d + 1.15, 0), p(0, 0), p(d - 1.15, 0), p(d, 0, -0.18)], 0xa3cbe5)
  for (const side of [-1, 1]) {
    banner(batch, x + side * (d + 0.15), s, side, 3.6, 0.8, blue)
    for (let j = 0; j < 2; ++j) {
      const t = -5.2 + j * 2
      const w = side * (d - 1.65) * 0.75
      batch.face(
        [p(0, t, 0.029), p(w, t - 1, 0.029), p(w, t - 1.65, 0.029), p(0, t - 0.65, 0.029)],
        0x36c9e4,
      )
    }
  }
}

function bar(batch, f) {
  const { x, y, s, length, dy, width } = f
  const l = length / 2
  const strip = (offset, w, h, id) => batch.box(x, y + l * dy + offset, s + l, w, h, length, id, dy)
  strip(-0.16, width, 0.31, charcoal)
  strip(-0.06, width + 0.03, 0.11, mint)
  strip(0, width + 0.045, 0.035, white)
  strip(-0.265, width + 0.015, 0.07, blue)
  for (let i = 0; i <= 4; ++i) {
    const d = 0.26 + (i * (length - 0.52)) / 4
    batch.box(x, y + dy * d - 0.85, s + d, 0.24, 1.22, 0.24, steel)
    if (i === 0 || i === 4) batch.box(x, y + dy * d - 0.145, s + d, 0.535, 0.31, 0.52, red, dy)
  }
}

function courseMarkers(batch, x0, s0, racing) {
  const inTile = (x, s) => x >= x0 && x < x0 + SIZE && s >= s0 && s < s0 + SIZE
  if (racing) {
    for (let i = 0; i < 15; ++i) {
      const { x, s, width } = gate(i)
      if (!inTile(x, s)) continue
      const id = i % 2 === 0 ? red : blue
      for (const side of [-1, 1]) {
        const px = x + (width / 2) * side
        banner(batch, px, s, side, 5.8, 1.72, id)
        const y = ground(px, section(s))
        batch.box(px, y + 0.47, s, 0.54, 1.55, 0.56, id)
        batch.box(px, y + 0.82, s, 0.55, 0.17, 0.575, white)
      }
      const row = section(s)
      const p = (u, d) => [x + u, ground(x + u, section(s + d)) + 0.055, s + d]
      for (let j = 0; j < 24; ++j) {
        const a = width * (j / 24 - 0.5),
          b = width * ((j + 1) / 24 - 0.5)
        batch.face([p(a, 0), p(a, -0.32), p(b, -0.32), p(b, 0)], id)
      }
      if (i === 14) {
        const y = ground(x, row)
        for (const dir of [-1, 1]) {
          batch.box(x + (dir * width) / 2, y + 3.8, s, 0.52, 8, 0.52, charcoal)
        }
        batch.box(x, y + 7, s, width + 0.55, 1.65, 0.42, charcoal)
        for (let j = 0; j < 60; ++j) {
          batch.box(
            x + width * (j / 60 - 0.5) + 0.25,
            y + (j % 2 ? 0.25 : -0.25) + 7,
            s - 0.215,
            0.5,
            0.5,
            0.02,
            white,
          )
        }
      }
    }
  } else {
    for (let idx = Math.ceil((s0 - 15) / 33); idx * 33 + 15 < s0 + SIZE; ++idx) {
      const s = idx * 33 + 15
      for (const dir of [-1, 1]) {
        const x = trail(s) + dir * (section(s).width - 0.5)
        if (!inTile(x, s)) continue
        if (idx % 4 === 0) banner(batch, x, s, dir, 4.9, 1.09, blue)
        else {
          const y = ground(x, section(s))
          batch.box(x, y + 0.84, s, 0.072, 2.5, 0.072, blue)
          batch.box(x, y + 1.9, s, 0.084, 0.2, 0.084, white)
        }
      }
    }
  }
}

function iceDetails(batch, x0, s0) {
  const epoch = round((s0 + HALF - 300) / 600)
  const s = 300 + 600 * epoch
  if (s < s0 || s >= s0 + SIZE) return
  const row = section(s)
  const x = row.lakeX + round((x0 + HALF - row.lakeX) / 158) * 158
  if (x < x0 || x >= x0 + SIZE) return
  const y = row.level + 0.018
  // Shallow zig-zag fissures across the translucent blue surface.
  for (let i = 0; i < 20; ++i) {
    const angle = hash(i, epoch, 916) * 6.28
    const r = 0.18 + hash(i, epoch, 775) * 0.73
    let a = x + cos(angle) * 28 * r,
      b = s + sin(angle) * 15 * r
    let w = 0.06 + 0.1 * hash(i, epoch, 8)
    for (let j = 0; j < 4; ++j) {
      const u = a + 5 * (hash(i, j, 2) - 0.48)
      const v = b + 5 * (hash(i, j, 744) - 0.48)
      batch.face(
        [
          [a, y, b],
          [u, y, v],
          [u + w * 0.7, y, v - w * 0.7],
          [a + w, y, b - w],
        ],
        0xb6e9f7,
      )
      a = u
      b = v
      w *= 0.68
    }
  }
}

// Past the treeline in the camera's middle distance, keep the outline and
// warm/cool patches of light with a few faces per tree instead of a full
// branch mesh. Batch them with distant markers to amortize the draw cost.
function backdrop(batch, list, eyeX, eyeS) {
  for (const item of list) {
    const { type, x, y, s, angle, height: h } = item
    if (type !== 'tree' && type !== 'rock') continue
    const dx = x - eyeX,
      ds = s - eyeS,
      distance = Math.hypot(dx, ds)
    const right = ds / distance,
      forward = dx / distance
    const radius = type === 'tree' ? 0.22 * h : item.radius
    const p = (u, v, t = 0) => [
      x + right * u * radius + forward * t,
      y + h * v,
      s - forward * u * radius + right * t,
    ]
    if (type === 'tree') {
      const light = angle > 3 ? 0xd2e4f2 : 0xb9d1e5
      batch.face([p(-0.2, -0.18), p(0.2, -0.18), p(0, 0.55)], 0x324456)
      batch.face([p(-1, 0.11), p(1, 0.11), p(0, 0.73, 0.4)], 0x274758)
      batch.face([p(-1, 0.23, -0.2), p(1, 0.23, -0.2), p(0, 0.76, 0.4)], light)
      batch.face([p(-0.78, 0.41, -0.17), p(0.78, 0.41, -0.17), p(0, 0.94, 0.36)], 0x284857)
      batch.face([p(-0.77, 0.51, -0.25), p(0.77, 0.51, -0.25), p(0, 1, 0.42)], light)
    } else {
      const a = p(-1, -0.4),
        b = p(1, -0.4),
        c = p(0.88, 0.65)
      const d = p((angle - 3) * 0.15, 1, 0.3),
        e = p(-0.91, 0.69),
        f = p(0.12, 0.61, -0.72)
      batch.face([a, b, c, f], 0x445773)
      batch.face([a, f, e], 0x4f657f)
      batch.face([e, f, c, d], 0xc2d6eb)
    }
  }
}

function instances(list, type, template, material, lod) {
  const subset = list.filter((o) => o.type === type)
  if (subset.length === 0) return null
  const mesh = new T.InstancedMesh(template, material, subset.length)
  const proxy = new T.Object3D(),
    light = new T.Color()
  subset.forEach((item, i) => {
    const { x, s, y, angle, radius, height: h, shade } = item
    proxy.position.set(x, y, -s)
    proxy.rotation.y = angle
    if (type === 'tree') {
      const scale = h * (0.77 + 0.3 * shade)
      proxy.scale.set(scale, h, scale)
    } else proxy.scale.set(radius, h, radius * 1.09)
    proxy.updateMatrix()
    mesh.setMatrixAt(i, proxy.matrix)
    mesh.setColorAt(i, light.setRGB(shade, shade, min(1, shade * 1.05)))
  })
  mesh.castShadow = lod === 0
  mesh.receiveShadow = lod === 0
  return mesh
}

// Chunks share materials and instanced geometry, and own only their unique
// terrain and park buffers. A narrow hysteresis band avoids LOD thrashing.
export class World {
  constructor(scene) {
    this.group = new T.Group()
    scene.add(this.group)
    this.lift = new Lift(this.group)
    this.chunks = new Map()
    this.data = new Map()
    this.templates = [0, 1, 2].map((lod) => ({
      tree: pineGeometry(lod),
      rock: rockGeometry(lod),
    }))
    const opts = { vertexColors: true, flatShading: true }
    this.snow = new T.MeshLambertMaterial({ ...opts, map: powderMap() })
    this.prop = new T.MeshLambertMaterial(opts)
    this.park = new T.MeshLambertMaterial({ ...opts, side: T.DoubleSide })
    this.x = this.s = Infinity
  }

  _objects(i, j) {
    const key = tileKey(i, j)
    let list = this.data.get(key)
    if (!list) {
      list = scatter(tileLeft(i), tileLeft(j))
      this.data.set(key, list)
    }
    return list
  }

  nearby(x, s, radius) {
    const out = []
    const r2 = radius * radius
    const i1 = tileIndex(x + radius + 6),
      j1 = tileIndex(s + radius + 12)
    for (let j = tileIndex(s - radius - 17); j <= j1; ++j) {
      for (let i = tileIndex(x - radius - 6); i <= i1; ++i) {
        for (const item of this._objects(i, j)) {
          const dx = max(abs(x - item.x) - item.radius, 0)
          if (dx > radius) continue
          let ds = s - item.s
          if (item.type === 'rail') ds = max(-ds, ds - item.length, 0)
          else if (item.type === 'ramp') ds = max(ds, -ds - item.length, 0)
          else ds = max(0, abs(ds) - item.radius)
          if (dx * dx + ds * ds <= r2) out.push(item)
        }
      }
    }
    this.lift.nearby(x, s, radius, out)
    return out
  }

  _makeChunk(i, j, lod) {
    const group = new T.Group()
    const x0 = tileLeft(i),
      s0 = tileLeft(j)
    const list = this._objects(i, j)
    const step = (this.low ? [2, 4, 8] : [1, 3, 8])[lod]
    const terrain = new T.Mesh(terrainMesh(x0, s0, step, list), this.snow)
    terrain.receiveShadow = lod === 0
    group.add(terrain)
    const batch = new Batch()
    if (lod === 2) backdrop(batch, list, this.x, this.s)
    else {
      const templates = this.templates[this.low ? lod + 1 : lod]
      for (const type of ['tree', 'rock']) {
        const mesh = instances(list, type, templates[type], this.prop, lod)
        if (mesh) group.add(mesh)
      }
    }
    for (const f of list) {
      if (f.type === 'ramp') kicker(batch, f)
      if (f.type === 'rail') bar(batch, f)
    }
    courseMarkers(batch, x0, s0, this.racing)
    if (lod < 2) iceDetails(batch, x0, s0)
    const geo = batch.geometry()
    if (geo) {
      const mesh = new T.Mesh(geo, this.park)
      mesh.castShadow = mesh.receiveShadow = lod === 0
      group.add(mesh)
    }
    this.group.add(group)
    return { i, j, lod, group }
  }

  _remove(chunk) {
    this.group.remove(chunk.group)
    for (const mesh of chunk.group.children) {
      if (mesh.isInstancedMesh) mesh.dispose()
      else mesh.geometry.dispose()
    }
  }

  update(x, s, mode, quality = 'high', dt = 1 / 60) {
    this.lift.update(x, s, dt, quality === 'low')
    const low = quality === 'low',
      racing = mode === 'race'
    const changed = low !== this.low || racing !== this.racing
    if (!changed && (x - this.x) ** 2 + (s - this.s) ** 2 < 25) return
    this.x = x
    this.s = s
    this.low = low
    this.racing = racing
    const near = low ? 57 : 72,
      mid = low ? 95 : 143,
      far = low ? 223 : 329
    const next = new Set()
    const i0 = tileIndex(x - far),
      i1 = tileIndex(x + far)
    const j0 = tileIndex(s - 108),
      j1 = tileIndex(s + far)
    for (let j = j0; j <= j1; ++j) {
      for (let i = i0; i <= i1; ++i) {
        const dist = Math.hypot(i * SIZE - x, j * SIZE - s)
        if (dist > far) continue
        const key = tileKey(i, j)
        next.add(key)
        const prev = this.chunks.get(key)
        const lod =
          dist < near + (prev?.lod === 0 ? 10 : 0) ? 0 : dist < mid + (prev?.lod === 1 ? 10 : 0) ? 1 : 2
        if (!changed && prev && prev.lod === lod) continue
        if (prev) this._remove(prev)
        this.chunks.set(key, this._makeChunk(i, j, lod))
      }
    }
    for (const [key, chunk] of this.chunks) {
      if (next.has(key)) continue
      this._remove(chunk)
      this.chunks.delete(key)
    }
    for (const key of this.data.keys()) if (!next.has(key)) this.data.delete(key)
  }
}
