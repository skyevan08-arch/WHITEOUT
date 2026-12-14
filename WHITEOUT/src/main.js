import { WebGLRenderer } from 'three'
import { TitleScene } from './title.js'
import { Ride } from './ride.js'
import { Sound } from './sound.js'
import { kit } from './style-kit.js'
import { Profile } from './progress.js'
import { HUD, touch } from './hud.js'
import { panel } from './panels.js'
import { addIcons, icon } from './icons.js'
const $ = (q) => document.querySelector(q)
const start = $('#start'),
  overlay = $('#overlay'),
  sheet = $('#panel')
const modes = [...document.querySelectorAll('.mode')]
const profile = new Profile(),
  prefs = profile.settings
const sound = new Sound(),
  hud = new HUD()
const held = new Set(),
  pressed = new Set()
let ride,
  title,
  renderer,
  selected = 0,
  screen = 'home',
  dialog = '',
  best = false,
  selection = {}
let last = 0,
  cinema = 0,
  busy = false,
  software = false,
  slowFrames = 0,
  tier = 'high'
const stack = []
const riding = () => screen === 'game' && !dialog && !busy

function resize() {
  const menu = screen === 'home'
  tier =
    prefs.quality === 'auto' ? (software || slowFrames >= 35 || touch ? 'low' : 'high') : prefs.quality
  const pixels = menu ? 3e6 : tier === 'low' ? (software ? 310000 : 1040000) : 2800000
  const ratio = Math.min(1.65, devicePixelRatio || 1, Math.sqrt(pixels / (innerWidth * innerHeight)))
  renderer.setPixelRatio(ratio)
  renderer.setSize(innerWidth, innerHeight)
  if (menu) {
    renderer.shadowMap.enabled = false
    title.resize(prefs)
    title.draw(cinema)
  } else {
    ride.camera.aspect = innerWidth / innerHeight
    ride.quality = tier
    ride.render(0)
  }
}

function indicators() {
  sound.mix(prefs.mute ? 0 : prefs.master, prefs.effects, prefs.ambient)
  $('#sound').innerHTML = icon(prefs.mute || !prefs.master ? 'mute' : 'sound')
  $('#sound').setAttribute('aria-pressed', String(!prefs.mute && prefs.master > 0))
  const day = { auto: 'Sunrise', dawn: 'Sunrise', noon: 'Midday', sunset: 'Sunset' }[prefs.light]
  const snow = ['snow', 'storm'].includes(prefs.weather)
  const weather = { storm: 'Snowstorm', snow: 'Snowfall' }[prefs.weather] || day
  const temperature = snow ? 12 : day === 'Midday' ? 4 : 8
  $('#weather').innerHTML =
    icon(snow ? 'snow' : day === 'Midday' ? 'sun' : 'dawn') +
    '−' +
    temperature +
    '°C <span>' +
    weather +
    '</span>'
}

function event(type, data) {
  hud.event(type, data)
  sound.play(type, data)
  if (type === 'trick') profile.recordTrick({ ...data, total: ride.sim.score })
}
function unlock(c) {
  hud.note(
    '<strong>' + c.name + '</strong>' + (c.reward ? c.reward + ' unlocked' : 'Challenge complete'),
  )
  sound.play('achievement')
}
function clearKeys() {
  held.clear()
  pressed.clear()
  for (const el of document.querySelectorAll('#touch .down')) el.classList.remove('down')
}
function selectMode(n, play = true) {
  if (selected === n) return
  modes[selected].classList.remove('selected')
  selected = n
  modes[selected].classList.add('selected')
  if (play) sound.play('hover')
}
function swap(next) {
  if (busy) return
  busy = true
  $('#transition').classList.add('on')
  clearKeys()
  profile.save()
  if (next !== 'home') sound.play('start')
  setTimeout(() => {
    stack.length = 0
    dialog = ''
    overlay.hidden = true
    document.activeElement.blur()
    if (next === 'home') {
      screen = 'home'
      start.hidden = false
      $('#hud').hidden = true
      $('#backdrop').hidden = false
      title.rider.equip(profile.gear.board, profile.gear.outfit, profile.gear)
    } else {
      screen = 'game'
      start.hidden = true
      $('#hud').hidden = false
      $('#backdrop').hidden = true
      ride ??= new Ride(renderer, prefs, event)
      profile.sinceSave = profile.runMetres = 0
      ride.reset(next, profile.gear.board, profile.gear.outfit, profile.gear)
      hud.reset(next)
      hud.draw(ride.sim, ride.world, 0, prefs)
      best = false
    }
    resize()
    last = performance.now()
    busy = false
    $('#transition').classList.remove('on')
  }, 152)
}

function paintPanel() {
  sheet.innerHTML = panel(dialog, profile, ride?.sim, best, selection)
}
function show(name, back = false) {
  if (!back && dialog) stack.push(dialog)
  dialog = name
  title.preview = name === 'locker'
  title.orbit = 0
  clearKeys()
  selection = { ...profile.gear }
  overlay.className = 'screen ' + name
  overlay.hidden = false
  start.hidden = true
  $('#hud').hidden = true
  paintPanel()
  const first = sheet.querySelector('.primary') || sheet.querySelector('[data-action=close]')
  first.focus({ preventScroll: true })
}
function resume() {
  clearKeys()
  stack.length = 0
  dialog = ''
  overlay.hidden = true
  $('#hud').hidden = false
  last = performance.now()
}
function close() {
  if (stack.length) return show(stack.pop(), true)
  if (dialog === 'finish') return swap('home')
  if (screen === 'game') return resume()
  overlay.hidden = true
  start.hidden = false
  title.preview = false
  title.rider.equip(profile.gear.board, profile.gear.outfit, profile.gear)
  dialog = ''
}
function pause() {
  if (!riding()) return
  profile.save()
  ride.sim.cancelCharge()
  show('pause')
  sound.update(0, ride.sim, false)
}
function action(name) {
  if (busy) return
  sound.play(['home', 'close', 'resume'].includes(name) ? 'back' : 'select')
  switch (name) {
    case 'home':
      return swap('home')
    case 'restart':
      return swap(ride.sim.mode)
    case 'resume':
      return resume()
    case 'reset':
      resume()
      ride.sim.recover()
      return
    case 'close':
      return close()
    default:
      return show(name)
  }
}
function equip(button) {
  const kind = button.dataset.gear,
    id = +button.dataset.index
  if (kind === 'pack') title.orbit = id >= 2 ? Math.PI : 0
  if (kind === 'lens' || kind === 'headwear') title.orbit = 0
  selection[kind] = id
  if (!profile.locked(kind, id)) {
    profile.gear[kind] = id
    profile.save()
  }
  title.rider.equip(selection.board, selection.outfit, selection)
  sound.play('select')
  const top = $('.panel-content').scrollTop
  paintPanel()
  $('.panel-content').scrollTop = top
  sheet
    .querySelector('[data-gear="' + kind + '"][data-index="' + id + '"]')
    .focus({ preventScroll: true })
}
function lockerAction(el) {
  sound.play('select')
  const { tab, look } = el.dataset
  if (look === 'rotate') {
    title.orbit += Math.PI
    return
  }
  if (look === 'shuffle') {
    for (const [key, options] of Object.entries(kit)) {
      const available = options
        .map((_, i) => i)
        .filter((i) => i !== profile.gear[key] && !profile.locked(key, i))
      if (available.length) profile.gear[key] = available[Math.floor(Math.random() * available.length)]
    }
    profile.save()
  }
  selection = { ...profile.gear, view: tab || 'rider' }
  title.orbit = 0
  title.rider.equip(selection.board, selection.outfit, selection)
  paintPanel()
  sheet
    .querySelector(tab ? '[data-tab="' + tab + '"]' : '[data-look="shuffle"]')
    .focus({ preventScroll: true })
}

function cycleCamera() {
  ride.cycle()
  hud.say(['Chase', 'Wide', 'First person'][ride.camMode])
}
function inputs() {
  for (const [i, el] of modes.entries()) {
    el.addEventListener('pointerenter', () => selectMode(i))
    el.addEventListener('focus', () => selectMode(i))
    el.addEventListener('click', () => {
      selectMode(i, false)
      swap(el.dataset.mode)
    })
  }
  addEventListener('pointerdown', () => sound.unlock(), { capture: true })
  document.addEventListener('click', (e) => {
    const el = e.target.closest('button')
    if (!el || busy) return
    if (el.dataset.action) action(el.dataset.action)
    if (el.dataset.gear) equip(el)
    if (el.dataset.look || el.dataset.tab) lockerAction(el)
    if (el.id === 'pause') pause()
    if (el.id === 'sound') {
      prefs.mute = !prefs.mute
      if (prefs.master === 0) {
        prefs.master = 0.8
        prefs.mute = false
      }
      profile.save()
      indicators()
      sound.play('select')
    }
  })
  let drag
  overlay.addEventListener('pointerdown', (e) => {
    if (dialog !== 'locker' || e.target !== overlay) return
    drag = { pointer: e.pointerId, x: e.clientX, start: title.orbit }
    overlay.setPointerCapture(e.pointerId)
  })
  overlay.addEventListener('pointermove', (e) => {
    if (drag && e.pointerId === drag.pointer) title.orbit = drag.start + (e.clientX - drag.x) * 0.013
  })
  overlay.addEventListener('lostpointercapture', () => {
    drag = null
  })
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay && dialog !== 'locker') action('close')
  })
  overlay.addEventListener('input', (e) => {
    const el = e.target,
      k = el.dataset.pref
    if (!k) return
    prefs[k] = el.type === 'checkbox' ? el.checked : typeof prefs[k] === 'number' ? +el.value : el.value
    if (ride && k === 'camera') {
      ride.camMode = prefs.camera
      ride.snap = true
    }
    if (k === 'quality' && screen === 'game') resize()
    indicators()
    profile.save()
    if (screen === 'home' && ['weather', 'light'].includes(k)) {
      title.resize(prefs)
      title.draw(cinema)
    }
  })
  for (const b of document.querySelectorAll('#hud [data-key]')) {
    const k = b.dataset.key
    b.addEventListener('pointerdown', (e) => {
      if (!riding()) return
      e.preventDefault()
      if (k === 'KeyC') return cycleCamera()
      b.setPointerCapture(e.pointerId)
      b.classList.add('down')
      held.add(k)
      pressed.add(k)
    })
    b.addEventListener('lostpointercapture', () => {
      b.classList.remove('down')
      held.delete(k)
    })
  }
  const keys = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyX', 'KeyF', 'Space', 'ShiftLeft', 'ShiftRight']
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.altKey || e.ctrlKey) return
    sound.unlock()
    if (busy) return
    const k = e.code
    if (k === 'Escape') {
      if (!e.repeat) dialog ? action('close') : pause()
      e.preventDefault()
      return
    }
    if (dialog) {
      if (e.target.matches('input,select')) return
      if (['ArrowUp', 'ArrowDown'].includes(k)) {
        const list = [...sheet.querySelectorAll('button:not([hidden]),input,select')]
        const n = list.indexOf(document.activeElement)
        list[(list.length + n + (k === 'ArrowUp' ? -1 : 1)) % list.length]?.focus()
        e.preventDefault()
      }
      return
    }
    if (screen === 'home') {
      if (['ArrowUp', 'ArrowDown', 'KeyW', 'KeyS'].includes(k)) {
        selectMode((selected + (['KeyW', 'ArrowUp'].includes(k) ? 3 : 1)) % 4)
        modes[selected].focus()
        e.preventDefault()
      } else if ((k === 'Enter' || k === 'Space') && !e.target.closest('button')) {
        swap(modes[selected].dataset.mode)
        e.preventDefault()
      }
      return
    }
    if (keys.includes(k)) {
      e.preventDefault()
      if (!e.repeat) {
        held.add(k)
        pressed.add(k)
      }
    }
    if (!e.repeat && k === 'KeyC') cycleCamera()
    if (!e.repeat && k === 'KeyR') ride.sim.recover()
  })
  addEventListener('keyup', (e) => held.delete(e.code))
  addEventListener('blur', pause)
  addEventListener('pagehide', () => profile.save())
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  let timer
  addEventListener('resize', () => {
    clearTimeout(timer)
    timer = setTimeout(resize, 90)
  })
}
function frame(now) {
  const delta = Math.max(0, (now - last) * 0.001)
  const dt = Math.min(0.24, delta)
  last = now
  if (riding()) {
    ride.step(dt, held, pressed)
    const sim = ride.sim
    if (sim.finished) best = profile.finish(sim)
    profile.update(sim, unlock)
    hud.draw(sim, ride.world, dt, prefs)
    if (sim.finished) {
      profile.save()
      show('finish')
    }
    if (tier === 'high' && prefs.quality === 'auto' && sim.elapsed > 1) {
      slowFrames = Math.max(0, slowFrames + (delta > 0.041 ? 1 : -0.3))
      if (slowFrames >= 35) resize()
    }
  } else if (screen === 'home' && !busy && (!dialog || dialog === 'locker')) {
    cinema += dt
    title.draw(cinema)
  }
  sound.update(dt, ride?.sim, riding())
  requestAnimationFrame(frame)
}
function startGame() {
  addIcons()
  const canvas = $('#view')
  // Multisampling is disproportionately costly on software rasterizers.
  const probe = document.createElement('canvas').getContext('webgl2')
  if (probe) {
    const info = probe.getExtension('WEBGL_debug_renderer_info')
    software =
      !!info && /swiftshader|llvmpipe|software/i.test(probe.getParameter(info.UNMASKED_RENDERER_WEBGL))
    probe.getExtension('WEBGL_lose_context')?.loseContext()
  }
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: !software,
    powerPreference: 'high-performance',
  })
  if (!gl) {
    $('#error').innerHTML =
      '<h2>WebGL 2 unavailable</h2><p>Enable hardware acceleration in a current browser and reload WHITEOUT.</p>'
    $('#error').hidden = false
    return
  }
  renderer = new WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
  title = new TitleScene(renderer)
  title.rider.equip(profile.gear.board, profile.gear.outfit, profile.gear)
  indicators()
  inputs()
  resize()
  requestAnimationFrame(frame)
}
startGame()
