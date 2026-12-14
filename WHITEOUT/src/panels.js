import { modeNames, boards, challenges, number, metres, clock } from './progress.js'
import { kit } from './style-kit.js'
import { icon } from './icons.js'

const heading = {
  settings: 'Settings',
  weather: 'Mountain conditions',
  controls: 'Controls',
  records: 'Records',
  challenges: 'Challenges',
  locker: 'Locker',
  pause: 'Paused',
  finish: 'Run complete',
}
const labels = {
  light: { auto: 'Day cycle', dawn: 'Sunrise', noon: 'Midday', sunset: 'Sunset' },
  weather: { auto: 'Changing', clear: 'Clear', snow: 'Snowfall', storm: 'Snowstorm' },
  quality: { auto: 'Automatic', high: 'High', low: 'Performance' },
  camera: { 0: 'Chase', 1: 'Wide', 2: 'First person' },
}
const row = (key, value) =>
  '<div class="row"><span>' + key + '</span><strong>' + value + '</strong></div>'
const press = (action, name, cls = '') =>
  '<button data-action="' +
  action +
  '" class="choice ' +
  cls +
  '">' +
  name +
  icon('right') +
  '</button>'
const format = (n, unit = '') => (n ? number(n) + unit : '—')
const hint = (t) => '<p class="explain">' + t + '</p>'
const head = (t) => '<h3>' + t + '</h3>'
const conditions = (s) =>
  [
    ['light', 'Time of day'],
    ['weather', 'Weather'],
  ]
    .map(([key, name]) => option(key, name, s))
    .join('')
function option(key, name, s) {
  const prop = ' data-pref="' + key + '" aria-label="' + name + '" '
  const value = s[key]
  let control
  if (labels[key]) {
    control =
      '<select' +
      prop +
      '>' +
      Object.entries(labels[key])
        .map(
          ([id, text]) =>
            '<option value="' + id + '"' + (id == value ? ' selected' : '') + '>' + text + '</option>',
        )
        .join('') +
      '</select>'
  } else if (typeof value === 'boolean') {
    control = '<input type="checkbox"' + prop + (value ? 'checked' : '') + '>'
  } else control = '<input type="range" min="0" max="1" step=".01"' + prop + 'value="' + value + '">'
  return '<label class="row"><span>' + name + '</span>' + control + '</label>'
}

function controls() {
  const keys = [
    ['W', 'Lean forward & accelerate'],
    ['S', 'Carve'],
    ['A D', 'Turn left / right'],
    ['X', 'Brake'],
    ['Shift', 'Tuck'],
    ['Space', 'Hold low · release to jump'],
    ['W', 'Frontflip'],
    ['S', 'Backflip'],
    ['A D', 'Spin left / right'],
    ['F', 'Indy grab'],
    ['C', 'Camera'],
    ['R', 'Reset position'],
    ['Esc', 'Pause'],
  ]
  const rows = (list) =>
    '<div class="keys">' +
    list
      .map(([k, desc]) =>
        row(
          desc,
          k
            .split(' ')
            .map((key) => '<kbd>' + key + '</kbd>')
            .join(''),
        ),
      )
      .join('') +
    '</div>'
  return (
    head('On snow') +
    rows(keys.slice(0, 6)) +
    head('In the air') +
    rows(keys.slice(6, 10)) +
    head('Run controls') +
    rows(keys.slice(10)) +
    head('Riding tips') +
    hint('When you release A or D you keep your line. Hold S to carve deeper. Use X to stop.') +
    hint(
      'Hold Space to crouch. Release at the lip for extra height, or stay low and let the ramp launch you. Tap Space for a quick hop.',
    ) +
    hint(
      'After a charged jump, release and press any held direction again to start a trick. Tap A or D for a 180, hold for more spins, and add W or S for a flip. Hold F to grab.',
    ) +
    hint(
      'Line up with a rail to grind. Jump to exit. Land straight or switch. Link tricks within six seconds to build up to ×8. A perfect landing earns a ×1.5 bonus.',
    ) +
    head('Trail map') +
    hint('Cyan triangles mark ramps. Gold bars mark rails. Orange bars mark race gates.')
  )
}
function gear(profile, key, options, selection) {
  return (
    '<div class="equipment">' +
    options
      .map(([name, desc, color], i) => {
        const locked = profile.locked(key, i),
          equipped = profile.gear[key] === i
        return (
          '<button class="kit ' +
          (selection[key] === i ? 'preview ' : '') +
          '" data-gear="' +
          key +
          '" data-index="' +
          i +
          '">' +
          '<i class="swatch ' +
          key +
          '" style="--swatch:' +
          color +
          '"></i><div><strong>' +
          name +
          '</strong>' +
          '<span>' +
          (locked ? locked.desc : desc) +
          '</span></div>' +
          (locked ? icon('lock') : equipped ? icon('check') : '') +
          '</button>'
        )
      })
      .join('') +
    '</div>'
  )
}
const gearNames = {
  outfit: 'Jacket',
  pants: 'Pants',
  headwear: 'Headwear',
  lens: 'Goggles',
  pack: 'Bag',
}
function colors(profile, selection) {
  return Object.entries(kit)
    .map(([key, options]) => {
      const index = selection[key]
      const current = options[index]
      const lock = profile.locked(key, index)
      const choices = options
        .map(([name, desc, color], i) => {
          const locked = profile.locked(key, i)
          const label = gearNames[key] + ' · ' + name
          const title = name + ' · ' + (locked ? locked.desc : desc)
          const mark = locked ? icon('lock') : i === profile.gear[key] ? icon('check') : ''
          return `<button class="chip" data-gear="${key}" data-index="${i}" aria-label="${label}" title="${title}" aria-pressed="${i === index}" style="--swatch:${color}"><i>${mark}</i></button>`
        })
        .join('')
      const detail = lock ? current[0] + ' · ' + lock.desc : current[0]
      return `<section class="palette ${key}"><h3>${gearNames[key]} <span>${detail}</span></h3><div>${choices}</div></section>`
    })
    .join('')
}
function locker(profile, selection) {
  const board = selection.view === 'board'
  return (
    `<div class="gear-tabs">
    <button data-tab="rider" aria-pressed="${!board}">Rider</button>
    <button data-tab="board" aria-pressed="${board}">Snowboard</button>
    <button data-look="shuffle" aria-label="Shuffle unlocked clothing" title="Shuffle unlocked clothing" ${board ? 'hidden' : ''}>${icon('shuffle')}</button>
    <button data-look="rotate" aria-label="Rotate rider" title="Rotate rider or drag to orbit">${icon('flip')}</button>
  </div>` +
    (board ? gear(profile, 'board', boards, selection) : colors(profile, selection)) +
    hint('Select to equip. Preview locked items or drag the rider to rotate.') +
    press('close', 'Done', 'primary')
  )
}
function records(stats) {
  return (
    head('Personal bests') +
    row('Downhill Race', stats.race ? clock(stats.race) : '—') +
    row('Trick Attack', format(stats.attack, ' pts')) +
    row('Endless Descent', stats.survival ? metres(stats.survival) : '—') +
    row('Highest run score', format(stats.score, ' pts')) +
    row('Top speed', format(stats.speed, ' km/h')) +
    row('Best combo', stats.combo ? '×' + stats.combo : '—') +
    head('Career') +
    row('Distance covered', metres(stats.metres)) +
    row('Perfect landings', number(stats.perfect)) +
    row('Completed events', number(stats.events))
  )
}
function goals(profile) {
  return (
    head(profile.unlocked.size + ' / ' + challenges.length + ' achieved') +
    challenges
      .map((c) => {
        const done = profile.unlocked.has(c.name)
        const n = Math.min(c.goal, Math.floor(profile.stats[c.stat] || 0))
        return (
          '<div class="challenge ' +
          (done ? 'won' : '') +
          '">' +
          icon(done ? 'award' : 'trick') +
          '<div><strong>' +
          c.name +
          '</strong><span>' +
          c.desc +
          '</span>' +
          (c.reward ? '<small>' + c.reward + '</small>' : '') +
          '</div>' +
          (done ? icon('check') : '<span>' + number(n) + ' / ' + number(c.goal) + '</span>') +
          '<progress value="' +
          (done ? c.goal : n) +
          '" max="' +
          c.goal +
          '"></progress></div>'
        )
      })
      .join('')
  )
}
function result(sim, best) {
  let rows = ''
  if (sim.mode === 'race') {
    rows =
      row('Finish time', clock(sim.elapsed + sim.penalty)) +
      row('Gates', sim.hits + ' of 15') +
      row('Ride time', clock(sim.elapsed)) +
      row('Penalties', '+' + sim.penalty + ' s')
  } else if (sim.mode === 'endless')
    rows = row('Distance', metres(sim.distance)) + row('Time', clock(sim.elapsed))
  return (
    (best ? '<div class="record">' + icon('cup') + ' New personal best</div>' : '') +
    rows +
    row('Score', number(sim.score) + ' pts') +
    row('Top speed', number(sim.peakSpeed * 3.6) + ' km/h') +
    '<div class="actions">' +
    press('restart', 'Ride again', 'primary') +
    press('records', 'Records') +
    press('home', 'Main menu') +
    '</div>'
  )
}

export function panel(name, profile, sim, best, selection) {
  const s = profile.settings
  let sub = 'Kestrel Peak',
    main = ''
  switch (name) {
    case 'pause':
      sub = modeNames[sim.mode]
      main =
        '<div class="session">' +
        metres(sim.distance) +
        ' <b> / </b> ' +
        number(sim.score) +
        ' pts</div><div class="actions">' +
        press('resume', 'Resume', 'primary') +
        press('reset', 'Reset position') +
        press('restart', 'Restart run') +
        press('controls', 'Controls') +
        press('settings', 'Settings') +
        press('home', 'Main menu') +
        '</div>'
      break
    case 'finish':
      sub = modeNames[sim.mode]
      main = result(sim, best)
      break
    case 'controls':
      main = controls()
      break
    case 'weather':
      main =
        hint(
          'Set the conditions for your ride. The day cycle moves from sunrise to sunset and back. Changing weather brings passing snowstorms.',
        ) +
        conditions(s) +
        press('close', 'Done', 'primary')
      break
    case 'settings':
      main =
        head('Sound') +
        option('master', 'Master volume', s) +
        option('effects', 'Board & effects', s) +
        option('ambient', 'Wind & ambience', s) +
        option('mute', 'Mute all', s) +
        head('Ride') +
        option('camera', 'Starting camera', s) +
        option('quality', 'Graphics', s) +
        option('slow', 'Trick slow motion', s) +
        option('shake', 'Landing shake', s) +
        option('map', 'Trail map', s) +
        option('hints', 'Control tips', s) +
        head('Mountain conditions') +
        conditions(s)
      break
    case 'records':
      main = records(profile.stats)
      break
    case 'challenges':
      main = goals(profile)
      break
    case 'locker':
      main = locker(profile, selection)
      break
  }
  const label = name === 'pause' ? 'Resume' : name === 'finish' ? 'Main menu' : 'Close'
  return (
    '<div class="panel-head"><div><div class="panel-sub"><i class="slashes"></i>' +
    sub +
    '</div><h2 id="panelTitle">' +
    heading[name] +
    '</h2></div>' +
    '<button aria-label="' +
    label +
    '" data-action="close" class="circle">' +
    icon('close') +
    '</button></div><div class="panel-content">' +
    main +
    (profile.persist ? '' : hint('Storage unavailable. Progress lasts until this tab closes.')) +
    '</div>'
  )
}
