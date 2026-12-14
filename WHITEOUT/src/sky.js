// A moving sky dome and three concentric ridgelines. Elevations are measured
// relative to the camera so that a long descent never reaches the horizon.
import * as T from 'three'

export function randomSource(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const mix = (x, y, a) => x + (y - x) * a
function lut(seed) {
  const rand = randomSource(seed),
    values = Float32Array.from({ length: 65536 }, () => rand() - 0.5)
  return (x, y = 0) => {
    let i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j
    i = i & 255
    j = j & 255
    const k = (i + 1) & 255,
      l = (j + 1) & 255
    return mix(
      mix(values[i + j * 256], values[k + j * 256], u),
      mix(values[i + l * 256], values[k + l * 256], u),
      v,
    )
  }
}
const vertexShader = `
varying vec3 vPos;
void main(){
  vPos=position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const common = `
varying vec3 vPos;
uniform float day, storm, sunset, phase;
uniform vec3 sun;
vec3 haze(vec3 d) {
  float shine=pow(max(0.,dot(d,sun)),4.);
  vec3 color=mix(mix(vec3(.84,.80,.84),vec3(1.,.85,.66),shine),mix(vec3(.74,.86,.94),vec3(1.,.97,.89),shine),day);
  color=mix(color,vec3(1.,.70,.63),.47*sunset*(1.-day));
  return mix(color,vec3(.685,.765,.83),storm);
}
`
const skyBegin = `
uniform sampler2D noiseMap;
float fbm(vec2 p) {
  vec4 n=vec4(texture2D(noiseMap,p).r,texture2D(noiseMap,p*2.12).r,texture2D(noiseMap,p*4.35).r,texture2D(noiseMap,p*9.1).r);
  return dot(n,vec4(.48,.28,.16,.08));
}
void main(){
  vec3 d=normalize(vPos);
`
const skyLight = `  float y=max(-.2,d.y);
  float ray=max(0.,dot(d,sun));
  float dist=length(sun-d);
  vec3 top=mix(vec3(.135,.35,.59),vec3(.115,.38,.66),day);
  vec3 mid=mix(mix(vec3(.44,.57,.76),vec3(1.,.62,.45),pow(ray,5.)),vec3(.48,.75,.91),day);
  mid=mix(mid,mix(vec3(.53,.45,.72),vec3(1.,.42,.26),pow(ray,5.)),sunset*(1.-day));
  vec3 sky=mix(haze(d),mid,smoothstep(.014,.24,y));
  sky=mix(sky,top,smoothstep(.14,.65,y));
  float rim=exp(-dist*3.9);
  sky+=mix(vec3(.74,.45,.24),vec3(.32,.25,.17),day)*rim;
  sky=mix(sky,mix(haze(d),vec3(.31,.406,.54),smoothstep(.0,.6,y)),storm);
  vec2 p=d.xz/(max(.02,y)+.11)*vec2(.022,.043);
  p.x+=phase*.00042;
  float coverage=fbm(p)*.82+.18*fbm(p*vec2(6.,3.));
  float clouds=smoothstep(.475-storm*.18,.64-storm*.08,coverage)*smoothstep(.01,.11,y);
  vec3 cloud=mix(vec3(.83,.853,.93),vec3(1.,.82,.72),pow(ray,3.)*(1.-day));
  cloud=mix(cloud,vec3(.975,.97,.96),day);
  cloud=mix(cloud,vec3(.68,.754,.83),storm);
  cloud-=smoothstep(.56,.81,coverage)*vec3(.25,.21,.14);
  sky=mix(sky,cloud,clouds*.82);
  sky+=((1.-smoothstep(.035,.039,dist))*.95+(exp(-dist*13.)*.56+exp(-dist*28.)*.62))*vec3(1.,.865,.525)*(1.-storm);
  sky=mix(sky,haze(d),smoothstep(.025,.28,-y));
  gl_FragColor=vec4(sky,1.);
}`
const skyShader = common + skyBegin + skyLight
const mountainBegin = `
uniform float layer;
void main(){
  vec3 d=normalize(vPos);
  vec3 n=normalize(cross(dFdx(vPos),dFdy(vPos)));
`
const mountainLight = `  vec3 key=normalize(vec3(sun.x - .40*day, .22+day*.20, -.05));
  float direct=dot(key,n);
  float light=smoothstep(-.04,.19,direct)*.5+max(0.,direct)*.5;
  float snow=smoothstep(.36,.62,n.y+.12*layer+d.y*.6);
  vec3 rock=mix(vec3(.137,.222,.346),vec3(.445,.46,.54),light);
  vec3 shade=mix(vec3(.315,.48,.68),vec3(.666,.773,.891),clamp(n.y-.03,0.,1.));
  vec3 alpenglow=mix(vec3(1.,.753,.61),vec3(1.,.985,.95),day);
  alpenglow=mix(alpenglow,vec3(.98,.53,.48),sunset*(1.-day));
  vec3 snowfield=mix(shade,alpenglow,light);
  vec3 base=mix(rock,snowfield,snow);
  float heightFog=1.-smoothstep(-.26,.28,d.y+.044*layer);
  float fog=clamp(.082+layer*.102+heightFog*.53,0.,.96);
  fog+=pow(max(0.,dot(d,sun)),9.)*.19;
  fog=mix(fog,1.,storm*.88);
  base=mix(base,haze(d),min(1.,fog));
  base+=vec3(1.,.67,.34)*.30*exp(-length(d-sun)*7.)*(1.-storm);
  gl_FragColor=vec4(base,1.);
}`
const mountainShader = common + mountainBegin + mountainLight
// Triangulated ridged noise with a steep, irregular falloff on the valley side.
function range(layer, title, low = false) {
  const noise = lut(70 + layer * 4256),
    rand = randomSource(850 + layer)
  const geometry = new T.BufferGeometry(),
    verts = [],
    indices = []
  const cols = title ? 410 : low ? 158 : 355,
    rows = title ? 64 : low ? 10 : 21,
    radius = [460, 820, 1340][layer]
  for (let i = 0; i <= cols; i++) {
    const a = (i / cols - 0.5) * (title ? 2.5 : 5.6)
    let summit = 0.08 + layer * 0.066 + noise(a * 4) * 0.26 + noise(a * 11) * 0.096
    const peaks = title
      ? [
          [
            [-0.59, 0.07, 0.51],
            [-0.28, 0.012, 0.28],
            [0.36, -0.11, 0.55],
            [0.86, 0.13, 0.3],
          ],
          [
            [-0.2, 0.11, 0.33],
            [-0.035, 0.145, 0.31],
            [0.58, 0.12, 0.36],
            [0.73, 0.25, 0.24],
          ],
          [
            [-0.65, 0.23, 0.54],
            [0.04, 0.235, 0.35],
            [0.33, 0.18, 0.32],
            [0.79, 0.3, 0.24],
          ],
        ][layer]
      : [
          [
            [-0.6, 0.1, 0.54],
            [-1.25, 0.19, 0.49],
            [0.73, 0.115, 0.62],
            [1.48, 0.12, 0.47],
            [0.0, -0.023, 0.43],
          ],
          [
            [-0.91, 0.26, 0.48],
            [-0.33, 0.15, 0.23],
            [0.125, 0.09, 0.29],
            [0.53, 0.21, 0.31],
            [1, 0.28, 0.36],
          ],
          [
            [-0.25, 0.25, 0.35],
            [0.33, 0.23, 0.42],
            [0.67, 0.32, 0.39],
          ],
        ][layer]
    if (Math.abs(a) < (title ? 1.15 : 1.42)) {
      summit = Math.max(...peaks.map(([x, h, w]) => h - Math.abs(x - a) * (0.24 / w)))
      summit += noise(a * 15) * 0.072 + noise(a * 39) * 0.036 + noise(a * 72) * 0.016
    }
    const ridge = 1 + noise(a * 4) * 0.18 + noise(a * 17) * 0.05
    for (let j = 0; j <= rows; j++) {
      const t = (j + (j === 0 || j === rows ? 0 : rand() * 0.6 - 0.3)) / rows
      const r = ridge - 0.7 * t
      const b =
        a +
        ((rand() - 0.5) * 1.6) / cols +
        t * (0.25 * noise(a * 4) + 0.08 * noise(a * 13)) +
        0.085 * t * noise(a * 12, t * 3)
      const f = b + 0.065 * noise(b * 6, t * 3) + 0.045 * t * noise(b * 3)
      const crags =
        Math.abs(noise(f * 14, t * 5)) * 0.135 +
        Math.abs(noise(f * 30, t * 12)) * 0.063 +
        noise(f * 70, t * 27) * 0.021
      const y =
        summit * (1 - t * 0.96) -
        0.45 * t -
        0.17 * t * t -
        crags * (0.18 + 1.85 * Math.sin(t * Math.PI))
      verts.push(
        radius * r * Math.sin(b),
        (title ? y : y * 0.69 - 0.075) * radius,
        -radius * r * Math.cos(b),
      )
      if (i && j) {
        const id = i * (rows + 1) + j,
          p = id - rows - 1
        indices.push(p - 1, p, id - 1, p, id, id - 1)
      }
    }
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  geometry.setIndex(indices)
  return geometry
}

// Each ridge stays at a fixed angle to the rider. In low quality rasterize the
// three ranges just once into a cylindrical normal/depth atlas. Dynamic weather
// and sunlight are still evaluated per frame with the original palette.
function ridgeMap(ridges) {
  const width = 1792,
    height = 320
  const pixels = new Uint8Array(width * height * 4)
  const depth = new Float32Array(width * height).fill(Infinity)
  const normal = new T.Vector3(),
    edge = new T.Vector3()
  for (let layer = 0; layer < ridges.length; layer++) {
    const geometry = ridges[layer].coarse
    const positions = geometry.attributes.position
    const indices = geometry.index.array
    const verts = Array.from({ length: positions.count }, (_, i) => {
      const v = new T.Vector3().fromBufferAttribute(positions, i)
      const z = v.length()
      return {
        v,
        z,
        x: (Math.atan2(v.x, -v.z) / 6 + 0.5) * width,
        y: ((v.y / z + 0.48) * height) / 0.8,
      }
    })
    for (let i = 0; i < indices.length; i += 3) {
      const a = verts[indices[i]],
        b = verts[indices[i + 1]],
        c = verts[indices[i + 2]]
      const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)))
      const x1 = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x, c.x)))
      const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)))
      const y1 = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y, c.y)))
      if (y1 < y0 || x1 < x0) continue
      normal.subVectors(b.v, a.v).cross(edge.subVectors(c.v, a.v)).normalize()
      if (normal.dot(a.v) > 0) normal.negate()
      const ux = b.x - a.x,
        uy = b.y - a.y,
        vx = c.x - a.x,
        vy = c.y - a.y
      const determinant = ux * vy - uy * vx
      if (!determinant) continue
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = x + 0.5 - a.x,
            dy = y + 0.5 - a.y
          const u = (vy * dx - vx * dy) / determinant,
            v = (ux * dy - uy * dx) / determinant
          if (u < 0 || v < 0 || u + v > 1) continue
          const id = y * width + x,
            z = a.z + u * (b.z - a.z) + v * (c.z - a.z)
          if (depth[id] < z) continue
          depth[id] = z
          pixels[id * 4] = 128 + normal.x * 127
          pixels[id * 4 + 1] = 128 + normal.y * 127
          pixels[id * 4 + 2] = 128 + normal.z * 127
          pixels[id * 4 + 3] = (layer + 1) * 85
        }
      }
    }
  }
  const atlas = new T.DataTexture(pixels, width, height)
  atlas.needsUpdate = true
  return atlas
}

// Low tier combines clouds and all three mountain layers in a single pass.
// The part of the dome below the slopes only needs fog.
const panoramaShader =
  common +
  `
uniform sampler2D ridgeMap;
void shadeRidge(vec3 d,vec3 n,float layer) {
` +
  mountainLight +
  skyBegin +
  `
  if (d.y < -.40) {gl_FragColor=vec4(haze(d),1.);return;}
  if (d.y < .32) {
    vec2 uv=vec2(atan(d.x,-d.z)/6.+.5,(d.y+.48)/.8);
    vec4 face=texture2D(ridgeMap,uv);
    if(face.a>.01){
      shadeRidge(d,normalize(face.rgb*2.-1.),round(face.a*3.)-1.);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,haze(d),1.-smoothstep(-.4,-.27,d.y));
      return;
    }
  }
` +
  skyLight

export class AlpineSky {
  constructor(scene, title = false) {
    this.group = new T.Group()
    this.title = title
    const random = randomSource(5129)
    const noise = new T.DataTexture(
      Uint8Array.from({ length: 256 * 256 }, () => Math.floor(random() * 256)),
      256,
      256,
      T.RedFormat,
    )
    noise.wrapS = noise.wrapT = T.RepeatWrapping
    noise.minFilter = noise.magFilter = T.LinearFilter
    noise.needsUpdate = true
    this.uniforms = {
      phase: { value: 0 },
      storm: { value: 0 },
      day: { value: 0 },
      sunset: { value: 0 },
      sun: { value: new T.Vector3(0.46, 0.205, -1).normalize() },
      noiseMap: { value: noise },
    }
    const sky = new T.Mesh(
      new T.SphereGeometry(2200, 32, 18),
      new T.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader,
        fragmentShader: skyShader,
        side: T.BackSide,
        depthWrite: false,
      }),
    )
    this.dome = sky
    this.original = sky.material
    sky.renderOrder = 200
    this.group.add(sky)
    for (let i = 0; i < 3; i++) {
      const ridge = new T.Mesh(
        range(i, title),
        new T.ShaderMaterial({
          uniforms: { ...this.uniforms, layer: { value: i } },
          vertexShader,
          fragmentShader: mountainShader,
          side: T.DoubleSide,
        }),
      )
      ridge.renderOrder = 150 + i
      if (!title) {
        ridge.coarse = range(i, false, true)
      }
      this.group.add(ridge)
    }
    scene.add(this.group)
  }
  update(camera, phase, day = 0, storm = 0, sunset = 0, quality = 'high') {
    if (!this.title && this.quality !== quality) {
      this.quality = quality
      const low = quality === 'low'
      const ridges = this.group.children.slice(1)
      if (low && !this.panorama) {
        this.panorama = new T.ShaderMaterial({
          uniforms: { ...this.uniforms, ridgeMap: { value: ridgeMap(ridges) } },
          vertexShader,
          fragmentShader: panoramaShader,
          side: T.BackSide,
          depthWrite: false,
        })
      }
      for (const ridge of ridges) ridge.visible = !low
      this.dome.material = low ? this.panorama : this.original
    }
    this.group.position.copy(camera.position)
    const u = this.uniforms
    u.phase.value = phase
    u.storm.value = storm
    u.day.value = day
    u.sunset.value = sunset
    if (!this.title) u.sun.value.set(-0.45 + sunset * 0.95, 0.185 + day * 0.47, -1).normalize()
  }
}

export function addSunlight(scene, shadow = true) {
  const fill = new T.HemisphereLight(0xe0eeff, 0xaabce0, 1.85)
  const sun = new T.DirectionalLight(0xffedce, 2.06)
  sun.position.set(-42, 51, 21)
  sun.castShadow = shadow
  if (shadow) {
    Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 150 })
    sun.shadow.mapSize.set(1536, 1536)
    sun.shadow.bias = -0.00035
    sun.shadow.normalBias = 0.036
    sun.shadow.camera.updateProjectionMatrix()
  }
  scene.add(fill, sun, sun.target)
  return { sun, fill }
}
