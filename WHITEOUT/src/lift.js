// A looping pair of gondola cables. All fixed structures at a crossing are
// one mesh. The moving cabins share a single instanced draw.
import * as T from 'three'
import { trail, height } from './terrain.js'

const first = 76,
  spacing = 620,
  distance = 345
const span = 175,
  turn = 2.3,
  arc = Math.PI * turn
const loop = 4 * span + 2 * arc
const cars = 17
const red = 0xf3481a,
  light = 0xff682e,
  frame = 0x132237,
  silver = 0x788ba0
const white = 0xeef7ff,
  blue = 0x18435c,
  glass = 0x102b45

class Shapes {
  positions = []
  colors = []
  indices = []
  tint = new T.Color()
  face(points, color) {
    this.tint.setHex(color)
    const i = this.positions.length / 3
    for (const point of points) {
      this.positions.push(...point)
      this.colors.push(this.tint.r, this.tint.g, this.tint.b)
    }
    for (let j = 2; j < points.length; j++) this.indices.push(i, i + j - 1, i + j)
  }
  walls(a, b, color) {
    for (let j = 0; j < a.length; j++) {
      const k = (j + 1) % a.length
      this.face([a[j], a[k], b[k], b[j]], color)
    }
  }
  box(x, y, z, w, h, d, color) {
    const rect = (v) => [
      [x - w, v, z - d],
      [x + w, v, z - d],
      [x + w, v, z + d],
      [x - w, v, z + d],
    ]
    const a = rect(y - h),
      b = rect(y + h)
    this.face(a, color)
    this.walls(a, b, color)
    this.face(b, color)
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    g.setIndex(this.indices)
    return g
  }
}

function cabin(low) {
  const body = new Shapes()
  const rim = (y, w, d) => {
    if (low)
      return [
        [-w, y, d],
        [w, y, d],
        [w, y, -d],
        [-w, y, -d],
      ]
    const cut = 0.27
    return [
      [-w + cut, y, d],
      [w - cut, y, d],
      [w, y, d - cut],
      [w, y, -d + cut],
      [w - cut, y, -d],
      [-w + cut, y, -d],
      [-w, y, -d + cut],
      [-w, y, d - cut],
    ]
  }
  let previous = rim(-4, 1.13, 0.93)
  body.face(previous, frame)
  const bands = low
    ? [
        [-3.85, 1.24, 1.01, frame],
        [-2.94, 1.44, 1.17, red],
        [-2.1, 1.415, 1.145, glass],
        [-1.65, 1.37, 1.1, blue],
        [-1.26, 1.19, 0.94, red],
      ]
    : [
        [-3.85, 1.24, 1.01, frame],
        [-3.04, 1.43, 1.16, red],
        [-2.94, 1.44, 1.17, light],
        [-2.83, 1.44, 1.17, frame],
        [-2.1, 1.415, 1.145, glass],
        [-1.65, 1.37, 1.1, blue],
        [-1.58, 1.39, 1.11, frame],
        [-1.34, 1.31, 1.05, red],
        [-1.26, 1.19, 0.94, white],
      ]
  for (const [y, w, d, color] of bands) {
    const next = rim(y, w, d)
    body.walls(previous, next, color)
    previous = next
  }
  body.face(previous, white)
  for (const sign of [-1, 1]) {
    // Window mullions follow the taper of the cabin.
    if (!low)
      for (const x of [-1.08, 0, 1.08]) {
        body.face(
          [
            [x - 0.04, -2.88, 1.18 * sign],
            [x + 0.04, -2.88, 1.18 * sign],
            [x + 0.04, -1.59, 1.11 * sign],
            [x - 0.04, -1.59, 1.11 * sign],
          ],
          frame,
        )
      }
    body.face(
      [
        [-0.83, -2.48, 1.173 * sign],
        [-0.19, -2.08, 1.154 * sign],
        [-0.19, -1.76, 1.126 * sign],
        [-0.83, -2.04, 1.153 * sign],
      ],
      0x3b637a,
    )
    body.face(
      [
        [-0.5, -3.71, 1.049 * sign],
        [0.03, -3.21, 1.14 * sign],
        [0.5, -3.71, 1.049 * sign],
        [0.2, -3.71, 1.049 * sign],
        [0.03, -3.53, 1.082 * sign],
        [-0.19, -3.71, 1.049 * sign],
      ],
      white,
    )
  }
  if (low) {
    body.box(0, -0.63, 0, 0.1, 0.64, 0.1, frame)
  } else {
    body.box(0, -1.2, 0, 0.55, 0.12, 0.37, frame)
    body.box(0, -0.57, 0, 0.09, 0.57, 0.09, silver)
    body.box(0, 0, 0, 0.39, 0.13, 0.13, frame)
  }
  return body.geometry()
}

const circle = (x, y, r, n) =>
  Array.from({ length: n }, (_, j) => {
    const a = (Math.PI * 2 * j) / n
    return [x + r * Math.cos(a), y, r * Math.sin(a)]
  })

function tower(batch, x, base, top, low) {
  const n = low ? 4 : 6
  batch.walls(circle(x, base - 2, 0.76, n), circle(x, top - 0.6, 0.4, n), silver)
  batch.walls(circle(x, base - 0.62, 0.81, n), circle(x, base + 1.65, 0.8, n), red)
  batch.box(x, top - 0.71, 0, 0.39, 0.25, 2.75, frame)
  for (const sign of [-1, 1]) {
    if (low) {
      const z = sign * turn
      batch.face(
        [
          [x - 1, top, z],
          [x + 1, top, z],
          [x + 1, top - 0.52, z],
          [x - 1, top - 0.52, z],
        ],
        silver,
      )
      continue
    }
    batch.box(x, top - 0.24, sign * turn, 1.09, 0.18, 0.26, silver)
    for (const offset of [-0.26, 0.26]) {
      batch.face(
        [
          [x + offset, top - 3.2, 0],
          [x + offset, top - 0.87, sign * 2.13],
          [x + offset, top - 0.87, sign * 1.59],
          [x + offset, top - 2.56, 0],
        ],
        frame,
      )
    }
  }
  if (Math.abs(x) === span) {
    // Return sheave beneath the terminal's snow-covered canopy.
    batch.walls(circle(x, top - 0.16, turn, 2 * n), circle(x, top + 0.16, turn, 2 * n), silver)
    batch.box(x, top + 0.39, 0, 3.38, 0.31, 3.62, red)
    batch.box(x, top + 0.79, 0, 3.46, 0.1, 3.69, white)
  }
}

function cable(batch, a, b, low) {
  const steps = low ? 6 : 12
  for (const z of [-turn, turn]) {
    let prev = [a.x, a.top]
    for (let j = 1; j <= steps; ++j) {
      const t = j / steps
      const next = [a.x + (b.x - a.x) * t, cableY(a, b, t)]
      const [x, y] = prev,
        [u, v] = next
      batch.face(
        [
          [x, y - 0.059, z],
          [u, v - 0.059, z],
          [u, v + 0.059, z],
          [x, y + 0.059, z],
        ],
        frame,
      )
      batch.face(
        [
          [x, y, z - 0.059],
          [u, v, z - 0.059],
          [u, v, z + 0.059],
          [x, y, z + 0.059],
        ],
        frame,
      )
      prev = next
    }
  }
}

function cableY(a, b, t) {
  return a.top + (b.top - a.top) * t - 7.4 * t * (1 - t)
}

function supports(x, s) {
  const poles = [-span, -110, -40, 40, 110, span].map((dx) => {
    const y = height(x + dx, s)
    return { x: dx, y, top: y + 16 }
  })
  // Adapt each pair of supports to the ridge below. Reserve extra clearance
  // over the main trail for the camera and jumps.
  for (let i = 1; i < poles.length; ++i) {
    const a = poles[i - 1],
      b = poles[i]
    let lift = 0
    for (let j = 0; j <= 24; j++) {
      const t = j / 24,
        u = x + a.x + (b.x - a.x) * t
      const surface = Math.max(height(u, s - turn), height(u, s + turn))
      const clearance = i === 3 ? 17.2 : 12.5
      lift = Math.max(lift, surface + clearance - cableY(a, b, t))
    }
    a.top += lift
    b.top += lift
  }
  return poles
}

function crossing(scene, geometry, material, s, low) {
  const x = trail(s)
  const poles = supports(x, s)
  const obstacles = [],
    batch = new Shapes()
  poles.forEach((p, i) => {
    tower(batch, p.x, p.y, p.top, low)
    if (i) cable(batch, poles[i - 1], p, low)
    obstacles.push({ x: x + p.x, s, y: p.y, height: p.top - p.y, type: 'rock', radius: 0.8 })
  })
  const rig = new T.Mesh(batch.geometry(), material)
  const cabins = new T.InstancedMesh(geometry, material, cars)
  cabins.instanceMatrix.setUsage(T.DynamicDrawUsage)
  cabins.castShadow = rig.castShadow = true
  rig.position.set(x, 0, -s)
  rig.add(cabins)
  scene.add(rig)
  const transform = new T.Matrix4()
  return {
    s,
    low,
    obstacles,
    move(distance) {
      for (let j = 0; j < cars; ++j) {
        const d = (distance + (j * loop) / cars) % loop
        const sign = d < loop / 2 ? 1 : -1
        const t = d % (loop / 2)
        let x, y, z, angle
        if (t < 2 * span) {
          x = sign * (t - span)
          z = sign * turn
          let i = 1
          while (poles[i].x < x) i++
          const a = poles[i - 1],
            b = poles[i]
          y = cableY(a, b, (x - a.x) / (b.x - a.x))
          angle = 0
        } else {
          angle = (t - 2 * span) / turn
          x = sign * (span + turn * Math.sin(angle))
          y = sign === 1 ? poles[poles.length - 1].top : poles[0].top
          z = sign * turn * Math.cos(angle)
        }
        transform.makeRotationY(angle + (sign === 1 ? 0 : Math.PI))
        transform.setPosition(x, y, z)
        cabins.setMatrixAt(j, transform)
      }
      cabins.instanceMatrix.needsUpdate = true
    },
    dispose() {
      scene.remove(rig)
      rig.geometry.dispose()
      cabins.dispose()
    },
  }
}

export class Lift {
  constructor(scene) {
    this.scene = scene
    this.cars = cabin(false)
    this.simpleCars = cabin(true)
    this.material = new T.MeshLambertMaterial({
      vertexColors: true,
      flatShading: true,
      side: T.DoubleSide,
    })
    this.active = new Map()
    this.phase = 6
  }
  update(x, s, dt = 0, low = false) {
    this.phase = (this.phase + dt * 5.7) % loop
    const near = (row) => Math.hypot(row - s, Math.max(0, Math.abs(x - trail(row)) - span)) < distance
    for (const [row, line] of this.active) {
      if (line.low !== low || !near(row)) {
        line.dispose()
        this.active.delete(row)
      }
    }
    const start = Math.ceil((s - first - distance) / spacing)
    for (let i = start; i <= (s - first + distance) / spacing; ++i) {
      const row = first + i * spacing
      if (!near(row)) continue
      if (!this.active.has(row)) {
        const model = low ? this.simpleCars : this.cars
        this.active.set(row, crossing(this.scene, model, this.material, row, low))
      }
      this.active.get(row).move(this.phase)
    }
  }
  nearby(x, s, radius, out) {
    for (const line of this.active.values()) {
      for (const p of line.obstacles) {
        if (Math.hypot(p.x - x, p.s - s) <= radius + p.radius) out.push(p)
      }
    }
  }
}
