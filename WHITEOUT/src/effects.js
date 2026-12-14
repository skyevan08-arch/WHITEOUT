import * as THREE from 'three'
import { height } from './terrain.js'

const { sin, cos, abs, random, min, max } = Math
const saturate = (t) => min(1, max(0, t))

// All airborne snow is drawn in two batches, regardless of weather or speed.
function billboards(scene, name, uniforms, vertexShader, fragmentShader, order) {
  const quad = new THREE.PlaneGeometry(2, 2)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setIndex(quad.index)
  geometry.setAttribute('position', quad.attributes.position)
  geometry.instanceCount = 0
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = name
  mesh.frustumCulled = false
  mesh.renderOrder = order
  scene.add(mesh)
  return geometry
}

const FLAKES = 4300
class Snowfall {
  constructor(scene) {
    this.lastCamera = new THREE.Vector3()
    this.delta = new THREE.Vector3()
    this.uniforms = {
      clock: { value: 0 },
      population: { value: 0 },
      drift: { value: new THREE.Vector2() },
      wind: { value: new THREE.Vector3() },
      cameraSpeed: { value: new THREE.Vector3() },
    }

    // Each seed follows a wind-blown trajectory in world space. Wrap it in a
    // cube about the camera, fading to zero before it crosses any of the faces.
    this.geometry = billboards(
      scene,
      'Spindrift',
      this.uniforms,
      `
      attribute vec4 seed;
      uniform float clock, population;
      uniform vec2 drift;
      uniform vec3 wind, cameraSpeed;
      varying vec2 corner;
      varying float opacity;
      void main() {
        float phase = clock * (0.9 + seed.z) + 38.0 * seed.x;
        float fall = 0.7 + 1.6 * seed.w;
        vec3 gust = vec3(sin(phase), cos(phase*0.55), sin(phase*0.8));
        vec3 p = seed.xyz * 56.0 + vec3(drift.x, -clock * fall, drift.y);
        p = mod(p + gust*0.37 - cameraPosition + 28.0, 56.0) - 28.0;
        float dist = length(p);
        opacity = (0.5+0.5*seed.y) * smoothstep(1.4, 3.5, dist)
          * (1.0-smoothstep(17.0, 28.0, dist))
          * clamp((population-float(gl_InstanceID))/54.0, 0.0, 1.0);
        vec3 eye = mat3(viewMatrix) * p;
        // A short streak in screen space, accounting for perspective expansion
        // when rushing towards a flake as well as motion across the slope.
        vec3 v = mat3(viewMatrix) * (wind - vec3(0.0, fall, 0.0) - cameraSpeed);
        vec2 flow = v.xy + v.z * eye.xy / max(1.0, -eye.z);
        float radius = 0.009 + 0.019 * seed.w + 0.00085 * dist;
        float stretch = min(length(flow) * 0.0026, 2.25 * radius);
        vec2 along = normalize(flow + vec2(0.0001, 0.0));
        corner = position.xy;
        eye.xy += vec2(along.y, -along.x) * corner.x * radius
          + along * corner.y * (radius + stretch);
        gl_Position = projectionMatrix * vec4(eye, 1.0);
      }
    `,
      `
      varying vec2 corner;
      varying float opacity;
      void main() {
        float feather = 1.0 - smoothstep(0.05, 1.0, dot(corner, corner));
        gl_FragColor = vec4(0.9, 0.96, 1.0, opacity * feather);
        #include <colorspace_fragment>
      }
    `,
      5,
    )
    const seeds = Float32Array.from({ length: FLAKES * 4 }, random)
    this.geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4))
    this.reset()
  }

  reset() {
    this.uniforms.cameraSpeed.value.set(0, 0, 0)
    this.synced = false
  }

  update(dt, camera, amount, low) {
    const u = this.uniforms
    if (dt > 0 && this.synced) {
      this.delta.subVectors(camera.position, this.lastCamera).divideScalar(dt)
      u.cameraSpeed.value.lerp(this.delta.clampLength(0, 55), 1 - Math.exp(-10 * dt))
    }
    this.lastCamera.copy(camera.position)
    this.synced = true
    const t = (u.clock.value += dt)
    const wx = (1.2 + 3.7 * amount) * (1 + 0.35 * sin(0.53 * t) + 0.12 * cos(1.2 * t))
    const wz = 0.9 * cos(0.37 * t) - 0.8
    u.wind.value.set(wx, 0, wz)
    u.drift.value.x += wx * dt
    u.drift.value.y += wz * dt
    u.population.value = (low ? 2200 : FLAKES) * amount
    this.geometry.instanceCount = Math.ceil(u.population.value)
  }
}

// One channel each for soft billowing powder, faceted granules and sparks.
function sprayMask() {
  const n = 96
  const rgba = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; ++i) {
    const x = (2 * ((i % n) + 0.5)) / n - 1
    const y = (2 * (Math.floor(i / n) + 0.5)) / n - 1
    const r = Math.sqrt(x * x + y * y)
    const billow =
      0.18 * sin(x * 9 + y * 4) * cos(y * 10 - x * 4) +
      0.08 * cos(x * 21 - y * 17) +
      0.035 * sin(x * 51 + y * 27)
    const facet = max(abs(x), abs(x * 0.57 + y * 0.86), abs(x * 0.48 - y * 0.83))
    rgba[i * 4] = 255 * saturate((1 - r) * (1 - r + billow) * 1.55) * saturate((1 - r) * 8)
    rgba[i * 4 + 1] = 255 * saturate((0.83 - facet) * 10)
    rgba[i * 4 + 2] = 255 * saturate(1 - r * r) ** 2
    rgba[i * 4 + 3] = 255
  }
  const tex = new THREE.DataTexture(rgba, n, n)
  tex.minFilter = tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

const CAPACITY = 400
const MIST = 0,
  CHIP = 1,
  SPARK = 2
class Spray {
  constructor(scene) {
    this.geometry = billboards(
      scene,
      'Board spray',
      { mask: { value: sprayMask() } },
      `
      attribute vec3 centre, velocity;
      attribute vec4 style;
      varying vec2 st;
      varying float opacity, kind;
      void main() {
        float radius = style.x, angle = style.z;
        kind = style.w;
        vec4 eye = viewMatrix * vec4(centre, 1.0);
        opacity = style.y * smoothstep(-0.35, 0.9, -eye.z - radius);
        vec2 along = vec2(sin(angle), cos(angle));
        float extent = radius;
        if (kind > 1.5) {
          vec2 v = (mat3(viewMatrix) * velocity).xy;
          along = normalize(v + vec2(0.0001, 0.0));
          extent += min(0.14, length(v) * 0.018);
        }
        eye.xy += vec2(along.y, -along.x) * position.x * radius
          + along * position.y * extent;
        st = position.xy * 0.5 + 0.5;
        gl_Position = projectionMatrix * eye;
      }
    `,
      `
      uniform sampler2D mask;
      varying vec2 st;
      varying float opacity, kind;
      void main() {
        vec3 shape = texture2D(mask, st).rgb;
        vec4 puff = vec4(0.78, 0.90, 1.0, shape.r);
        vec4 chip = vec4(0.99, 1.00, 1.0, shape.g);
        vec4 spark = vec4(1.0, 0.29 + 0.61*shape.b, 0.04 + 0.38*shape.b, shape.b);
        gl_FragColor = kind > 1.5 ? spark : (kind > 0.5 ? chip : puff);
        gl_FragColor.a *= opacity;
        #include <colorspace_fragment>
      }
    `,
      4,
    )

    for (const [key, size] of [
      ['centre', 3],
      ['velocity', 3],
      ['style', 4],
    ]) {
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * size), size)
      this.geometry.setAttribute(key, attr.setUsage(THREE.DynamicDrawUsage))
    }
    this.pool = Array.from({ length: CAPACITY }, () => ({}))
    this.low = false
    this.reset()
  }

  reset() {
    this.count = this.credit = this.geometry.instanceCount = 0
    this.x = this.s = 0
    this.wasGrounded = this.pendingImpact = false
  }

  emit(sim, count, power, burst, grinding) {
    const direction = sin(sim.heading),
      across = cos(sim.heading)
    const bias = burst ? 0 : sim.steer * (1 - 0.65 * sim.brake)
    const speed = sim.speed
    for (let i = 0; i < count && this.count < CAPACITY; ++i) {
      const p = this.pool[this.count++]
      const side = random() < 0.5 - 0.42 * bias ? 1 : -1
      const back = burst ? random() * 1.35 - 0.62 : 0.26 + random() * 0.5
      const lateral = side * (0.1 + random() * 0.08)
      const f = burst || !this.wasGrounded ? 0 : random()
      p.x = sim.x + f * (this.x - sim.x) - direction * back + across * lateral
      p.z = -sim.s + f * (sim.s - this.s) + across * back + direction * lateral
      p.y = grinding ? sim.y + 0.05 + back * 0.29 : height(p.x, -p.z) + 0.055
      const mist = !grinding && !sim.onIce && random() < 0.21
      p.kind = grinding ? SPARK : mist ? MIST : CHIP
      const jet = (0.4 + random() * 0.6) * power
      const out = side * (0.52 + random() + jet * (burst ? 5.7 : 4.2))
      const ahead = grinding
        ? -3 * random()
        : speed * (0.09 + random() * 0.27) - 0.9 + (burst ? (random() - 0.5) * 6 : 0)
      p.vx = across * out + direction * ahead
      p.vz = direction * out - across * ahead
      p.vy = 0.52 + random() * 0.76 + jet * (burst ? 3.4 : 2.65) - 0.22 * ahead
      if (mist) p.vy *= 0.6
      p.life = grinding ? 0.1 + random() * 0.2 : 0.32 + random() * 0.34 + jet * 0.29
      p.radius = grinding
        ? 0.014
        : mist
          ? 0.25 + 0.22 * random() + 0.16 * jet
          : (0.014 + 0.041 * random() ** 2) * (0.8 + 0.52 * jet)
      p.age = 0
      p.angle = random() * 6.28
    }
  }

  burst(event, data, sim) {
    const scale = this.low ? 0.55 : 1
    if (event === 'land')
      this.emit(sim, Math.ceil((42 + 68 * data.impact) * scale), 0.54 + 0.63 * data.impact, true, false)
    if (event === 'jump') this.emit(sim, Math.ceil(24 * scale), 0.57, true, false)
    if (event === 'bail') this.pendingImpact = true
    if (event === 'rail') this.emit(sim, Math.ceil(18 * scale), 0.7, true, true)
    if (event === 'recover') this.reset()
  }

  update(dt, sim, low) {
    this.low = low
    const grounded = !sim.airborne && !sim.rail && !sim.bailing
    const grinding = !!sim.rail
    // A midair collision can start a tumble well before hitting the snow.
    const sliding = sim.bailing && sim.y - height(sim.x, sim.s) < 0.2
    if (this.pendingImpact && sliding) this.emit(sim, low ? 78 : 145, 1.3, true, false)
    if (!sim.bailing || sliding) this.pendingImpact = false
    // The deeper edge of a carve throws more powder than a steering correction.
    const pressure = abs(sim.steer) * 0.59 + abs(sim.carve) * 0.63 + sim.brake * 1.2
    const power = saturate(pressure * min(1, sim.speed / 13))
    if ((grounded || grinding || sliding) && sim.speed > 0.8) {
      const rate = grinding
        ? 75
        : sliding
          ? 135 * (1 - sim.fall)
          : (3.1 + power * 10.7) * sim.speed * (sim.onIce ? 0.25 : 1)
      this.credit += dt * rate * (low ? 0.56 : 1)
      const count = Math.floor(this.credit)
      this.credit -= count
      this.emit(sim, count, grinding || sliding ? 0.5 : power, sliding, grinding)
    }
    this.wasGrounded = grounded || grinding
    this.x = sim.x
    this.s = sim.s

    const { centre, velocity, style } = this.geometry.attributes
    for (let i = 0; i < this.count;) {
      const p = this.pool[i]
      p.age += dt
      if (p.age >= p.life) {
        this.pool[i] = this.pool[--this.count]
        this.pool[this.count] = p
        continue
      }
      const t = p.age / p.life
      const mist = p.kind === MIST
      p.vy -= (mist ? 3.3 : 13.2) * dt
      p.x += p.vx * dt
      p.z += p.vz * dt
      p.y += p.vy * dt
      const size = p.radius * (mist ? 0.38 + 1.84 * t : 1 - t * t * 0.67)
      const alpha = mist ? 0.46 * (1 - t) ** 2 : 1 - t * t
      centre.setXYZ(i, p.x, p.y, p.z)
      velocity.setXYZ(i, p.vx, p.vy, p.vz)
      style.setXYZW(i, size, alpha, p.angle + t * (mist ? 0.87 : 5), p.kind)
      ++i
    }
    this.geometry.instanceCount = this.count
    if (this.count) centre.needsUpdate = velocity.needsUpdate = style.needsUpdate = true
  }
}

// A compressed snow bed between two sharp grooves and their raised, sunlit lips.
function grooveMap() {
  const n = 128
  const pixels = new Uint8Array(n * 4)
  for (let i = 0; i < n; ++i) {
    const d = abs((2 * (i + 0.5)) / n - 1)
    const lip = Math.exp(-(((d - 0.76) / 0.103) ** 2))
    const channel = Math.exp(-(((d - 0.55) / 0.098) ** 2))
    const fill = saturate((0.72 - d) * 7)
    const light = lip > 0.34
    pixels.set(light ? [255, 255, 255, 158 * lip] : [45, 95, 147, 45 * fill + 70 * channel], i * 4)
  }
  const tex = new THREE.DataTexture(pixels, n, 1)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.minFilter = tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

const SEGMENTS = 900
class Tracks {
  constructor(scene) {
    this.geometry = new THREE.BufferGeometry()
    this.position = new THREE.BufferAttribute(new Float32Array(SEGMENTS * 12), 3)
    this.geometry.setAttribute('position', this.position.setUsage(THREE.DynamicDrawUsage))
    const indices = new Uint16Array(SEGMENTS * 6)
    const uv = new Float32Array(SEGMENTS * 8)
    for (let i = 0; i < SEGMENTS; ++i) {
      const a = i * 4
      indices.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], i * 6)
      uv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8)
    }
    this.geometry.setIndex(new THREE.BufferAttribute(indices, 1))
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    const material = new THREE.MeshBasicMaterial({
      map: grooveMap(),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -5,
    })
    material.forceSinglePass = true
    const mesh = new THREE.Mesh(this.geometry, material)
    mesh.name = 'Carved snow'
    mesh.frustumCulled = false
    mesh.renderOrder = 2
    scene.add(mesh)
    this.previous = new Float32Array(6)
    this.reset()
  }

  reset() {
    this.connected = false
    this.count = 0
    this.geometry.setDrawRange(0, 0)
  }

  // Keep a rolling strip of independent quads, so resets and jumps create
  // gaps instead of joining the last patch of snow to the new contact point.
  append(x, s, dx, ds, lift) {
    const left = height(x - dx, s + ds) + lift
    const right = height(x + dx, s - ds) + lift
    if (abs(left - right) > 1.2) {
      this.connected = false
      return
    }
    const a = this.previous
    const write = this.connected && abs(left - a[1]) < 1.2 && abs(right - a[4]) < 1.2
    const offset = (this.count % SEGMENTS) * 12
    if (write) this.position.array.set(a, offset)
    a[0] = x - dx
    a[1] = left
    a[2] = -s - ds
    a[3] = x + dx
    a[4] = right
    a[5] = -s + ds
    if (write) {
      this.position.array.set(a, offset + 6)
      this.position.addUpdateRange(offset, 12)
      this.position.needsUpdate = true
      this.geometry.setDrawRange(0, min(++this.count, SEGMENTS) * 6)
    }
    this.connected = true
  }

  update(sim, low) {
    if (sim.airborne || sim.rail || sim.onIce || sim.bailing) {
      this.connected = false
      return
    }
    const { x, s, heading } = sim
    const width = 0.242 + 0.62 * abs(sin(sim.spin))
    const dx = cos(heading) * width,
      ds = sin(heading) * width
    const lift = low ? 0.036 : 0.021
    const dist = this.connected ? Math.hypot(x - this.x, s - this.s) : 0
    if (!this.connected || dist > 6) {
      this.connected = false
      this.append(x, s, dx, ds, lift)
    } else {
      if (dist < 0.24) return
      const steps = Math.ceil(dist / 0.48)
      for (let j = 1; j <= steps; ++j) {
        const t = j / steps
        this.append(
          this.x + t * (x - this.x),
          this.s + t * (s - this.s),
          this.dx + t * (dx - this.dx),
          this.ds + t * (ds - this.ds),
          lift,
        )
      }
    }
    this.x = x
    this.s = s
    this.dx = dx
    this.ds = ds
  }
}

export class Effects {
  constructor(scene) {
    this.snow = new Snowfall(scene)
    this.spray = new Spray(scene)
    this.tracks = new Tracks(scene)
  }

  reset() {
    this.snow.reset()
    this.spray.reset()
    this.tracks.reset()
  }

  burst(event, data, sim) {
    this.spray.burst(event, data, sim)
    if (event === 'recover' || event === 'jump') this.tracks.connected = false
  }

  update(dt, sim, camera, snowfall, quality) {
    const low = quality === 'low'
    this.snow.update(dt, camera, saturate(snowfall), low)
    this.spray.update(dt, sim, low)
    this.tracks.update(sim, low)
  }
}
