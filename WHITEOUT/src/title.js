import * as T from 'three'
import { AlpineSky, addSunlight, randomSource } from './sky.js'
import { Rider } from './rider.js'

// Cover art is a live view of the equipped rider. Render the landscape
// once per viewport size, leaving only the rider and snow to animate.
export class TitleScene {
  constructor(renderer) {
    this.renderer = renderer
    this.back = document.querySelector('#backdrop')
    this.skyScene = new T.Scene()
    this.sky = new AlpineSky(this.skyScene, true)
    this.scene = new T.Scene()
    const { sun, fill } = addSunlight(this.scene, false)
    sun.position.set(0.8, 1, 1.5)
    sun.intensity = 2.85
    fill.intensity = 2.05
    const bounce = new T.DirectionalLight(0xb8e4ff, 1.37)
    bounce.position.set(0.95, -1, -0.6)
    const rim = new T.DirectionalLight(0xffc390, 3.1)
    rim.position.set(-1, 1, -1)
    this.scene.add(rim, bounce)
    this.rider = new Rider()
    this.scene.add(this.rider.root)
    this.cam = new T.PerspectiveCamera(32, 1, 0.1, 20)
    this.snow = new T.Scene()
    this.ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 3)
    this.ortho.position.z = 1
    const rand = randomSource(233)
    const dots = new T.BufferGeometry()
    const pos = Float32Array.from({ length: 3 * 440 }, () => rand())
    dots.setAttribute('position', new T.BufferAttribute(pos, 3))
    this.uniforms = { time: { value: 0 }, size: { value: 1 } }
    const snow = new T.Points(
      dots,
      new T.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        transparent: true,
        uniforms: this.uniforms,
        vertexShader: `
        uniform float time,size;
        varying float alpha;
        void main(){
          vec3 p=position;
          float s=p.z*p.z;
          p.y=fract(p.y-time*(.027+.05*s));
          p.x=fract(p.x+time*(.033+.04*s)+.01*sin(time*1.9+p.z*175.));
          alpha=(1.-.27*s)*(.6+.3*sin(time*.9+position.y*500.));
          gl_Position=vec4(p.xy*2.-1.,0.,1.);
          gl_PointSize=(2.+s*s*5.)*size;
        }`,
        fragmentShader: `varying float alpha;
        void main(){
          vec2 d=gl_PointCoord-.5;
          gl_FragColor=vec4(.94,.98,1.,alpha*(1.-smoothstep(.16,.52,length(d))));
        }`,
      }),
    )
    snow.frustumCulled = false
    this.snow.add(snow)
    this.pointer = new T.Vector2()
    this.mouse = new T.Vector2()
    addEventListener('pointermove', (e) =>
      this.pointer.set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5),
    )
    this.preview = false
    this.orbit = this.angle = 0
  }
  resize(settings) {
    const { renderer: r, back } = this
    const w = (back.width = r.domElement.width),
      h = (back.height = r.domElement.height)
    const a = w / h
    this.cam.aspect = a
    this.cam.updateProjectionMatrix()
    const bgCamera = new T.PerspectiveCamera(46, a, 0.1, 3000)
    bgCamera.rotation.x = -0.06
    const storm = { snow: 0.45, storm: 0.85 }[settings.weather] || 0
    const noon = settings.light === 'noon'
    this.snow.children[0].geometry.setDrawRange(0, settings.weather === 'clear' ? 0 : storm ? 440 : 290)
    this.sky.update(bgCamera, 15, noon ? 1 : 0, storm, settings.light === 'sunset' ? 1 : 0)
    this.sky.uniforms.sun.value.set(0.33 * a, noon ? 0.44 : 0.153, -1).normalize()
    r.render(this.skyScene, bgCamera)
    const ctx = back.getContext('2d')
    ctx.drawImage(r.domElement, 0, 0)
    slopes(ctx, w, h)
    this.uniforms.size.value = h / 895
  }
  draw(time) {
    const { cam: camera, renderer: r } = this
    const a = camera.aspect
    const narrow = a < 0.85
    const t = time * 0.6
    this.mouse.lerp(this.pointer, 0.06)
    const { x, y } = this.mouse
    const dt = Math.max(0, time - (this.last ?? time))
    this.last = time
    this.angle = this.preview ? T.MathUtils.damp(this.angle, this.orbit, 13, dt) : 0
    this.rider.root.rotation.y = this.angle
    const rear = 0.5 - 0.5 * Math.cos(this.angle)
    const framing = narrow ? Math.min(this.preview ? 0.465 : 0.55, a * 1.06) : Math.min(1, a / 1.55)
    camera.position.set(
      1,
      -0.705 + rear * 1.18 + 0.048 * Math.sin(t) + y * 0.087,
      -0.517 + 0.08 * Math.sin(t * 0.7) + x * 0.19,
    )
    camera.position.setLength(3.88 / framing)
    camera.position.y += 0.5
    camera.lookAt(0, 0.5, 0)
    camera.rotateZ(-0.36 + 0.037 * Math.sin(t * 0.7))
    camera.projectionMatrix.elements[8] =
      -(narrow ? (this.preview ? 0 : 0.075) : this.preview ? 0.42 : 0.385) - x * 0.015
    camera.projectionMatrix.elements[9] =
      (narrow ? (this.preview ? -0.56 : -0.19) : -0.015) + Math.sin(t * 1.5) * 0.015 - y * 0.016
    this.rider.pose({ hero: true, time: t * 0.7 })
    this.uniforms.time.value = time
    r.render(this.scene, camera)
    r.autoClear = false
    r.render(this.snow, this.ortho)
    r.autoClear = true
  }
}

function slopes(ctx, w, h) {
  const rand = randomSource(405)
  const u = h / 1000
  ctx.save()
  ctx.scale(u, u)
  w /= u
  for (let row = 0; row < 5; row++) {
    const c = ['#657e98', '#445e7b', '#324963', '#213750', '#10283f'][row]
    ctx.fillStyle = c
    const scale = 6 * 2 ** row
    function base(x) {
      const t = x / w
      return (
        775 +
        row * 83 -
        520 * Math.abs(t - 0.56) +
        55 * Math.sin(row * 13 + t * 8) +
        8 * Math.sin(t * 42 + row)
      )
    }
    ctx.beginPath()
    ctx.moveTo(0, 1020)
    for (let x = 0; x < w + 5; x += 4) ctx.lineTo(x, base(x))
    ctx.lineTo(w, 1020)
    ctx.fill()
    for (let x = -6; x < w + 15; x += scale * (rand() * 0.22 + 0.06)) {
      const size = scale * (0.32 + rand() * 1.7)
      const y = base(x) + rand() * size * 0.5
      ctx.beginPath()
      ctx.moveTo(x, y - size)
      for (let k = 1; k < 7; k++) {
        ctx.lineTo(x + size * (0.043 + 0.032 * k), y - size * (1 - k / 6))
        ctx.lineTo(x + size * 0.021 * k, y - size * (1 - k / 6) - size * 0.032)
      }
      for (let k = 6; k >= 1; k--) {
        ctx.lineTo(x - size * (0.04 + 0.032 * k), y - size * (1 - k / 6))
        ctx.lineTo(x - size * 0.02 * k, y - size * (1 - k / 6) - size * 0.032)
      }
      ctx.fill()
    }
  }
  // Powder behind the lip is made from layered, feathered puffs and chips.
  for (let i = 0; i < 900; i++) {
    const t = rand(),
      x = w * (0.25 + 0.92 * t),
      y = 1100 - 390 * t + 60 * Math.sin(t * 7) + rand() * 120
    const r = 20 + rand() ** 2 * 200
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    const a = 0.16 + 0.2 * rand()
    g.addColorStop(0, 'rgba(230,247,255,' + a + ')')
    g.addColorStop(1, 'rgba(209,235,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  for (let i = 0; i < 4750; i++) {
    const t = rand(),
      x = w * (0.36 + 0.82 * t),
      y = 1070 - 365 * t + 75 * Math.sin(t * 7) - rand() ** 4 * (130 + rand() * 265)
    const r = 0.4 + rand() ** 5 * (y > 735 ? 9 : 4)
    ctx.fillStyle = 'rgba(246,252,255,' + (0.19 + rand() * 0.74) + ')'
    ctx.beginPath()
    ctx.ellipse(x, y, r * 0.7, r * 1.35, -0.9, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}
