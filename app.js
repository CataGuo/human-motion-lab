import * as T from 'three'
import { initLanguage, onLanguageChange, pick, t } from './locale.js'
import { Look } from './camera.js'
import { Human, clamp } from './physics.js'
import { radius as R, lanes } from './land.js'
import { controls, cfg, map, reference } from './controls.js'
import { court, mannequin } from './court.js'
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)]
const stage = $('#scene'),
  canvas = $('#gl')
initLanguage()
let render
try {
  render = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
} catch (err) {
  const showError = () => {
    $('#act').textContent = t('请用开启图形加速的 Edge / Chrome 打开')
  }
  onLanguageChange(showError)
  showError()
  throw err
}
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(42, 1, 0.05, 240)
const updateCampus = court(scene)
const puppet = mannequin(scene),
  view = new Look()
const ctrls = new Set()
function freeLook(down) {
  view.hold(down)
  $('#free').hidden = !down
  if (down && human) human.drag = null
  drag = null
}
function clearLook() {
  ctrls.clear()
  freeLook(false)
  view.dx = view.dy = 0
}
let human,
  tick = 0,
  trace = [],
  rec = [],
  paused = false,
  slow = false,
  auto = false,
  heading = 0,
  orbit = -2.905,
  pitch = 0.183,
  dist = 4.15,
  drag = null
const keys = new Set(),
  ray = new T.Raycaster()
const position = new T.Vector3(),
  aim = new T.Vector3()
const txt = (id, v) => {
  const el = $('#' + id)
  const value = t(String(v))
  if (el.textContent !== value) el.textContent = value
}
const views = $$('#views button'),
  buttons = $$('#modes [data-preset], #modes [data-action]')
let third = false,
  startHeight = 0,
  startYaw = 0,
  cameraMode = 0,
  anchor = 0,
  startDepth = 0,
  toastTimer,
  notice = '',
  sleeping = false,
  adaptive = 1,
  frameCount = 0,
  fpsSince = 0,
  lap = 0,
  travel = 0,
  priorTrack = null
const hazards = $$('#hazards button')
let selectedHazard = hazards[0].dataset.kind,
  wasDown = false
// Keep the map clear of the controls when the action strip wraps.
new ResizeObserver(() => {
  const reserve = stage.clientHeight - $('#actions').offsetTop + 10
  $('#dock').style.bottom = reserve + 'px'
  stage.style.setProperty('--strip-height', reserve + 'px')
}).observe($('#actions'))
const names = {
  roll: '前滚',
  park: '器械碰撞',
  squat: '蹲姿失衡',
  cut: '变向失衡',
  trip: '障碍碰撞',
  stairs: '台阶碰撞',
  stool: '板凳碰撞',
  slip: '零摩擦失衡',
  ice: '冰面失衡',
  sticky: '抓地突变',
  rough: '地形失衡',
  field: '支撑不足',
  limp: '失去意识',
}
function toast(message) {
  clearTimeout(toastTimer)
  notice = message
  txt('notice', notice)
  $('#notice').hidden = false
  toastTimer = setTimeout(() => ($('#notice').hidden = true), 2000)
}
function locked() {
  return document.pointerLockElement === canvas
}
function release() {
  if (locked()) document.exitPointerLock()
}
function mouseMode() {
  if (locked()) {
    release()
    return
  }
  if (paused && sleeping) return
  try {
    if (!canvas.requestPointerLock) throw Error()
    canvas.requestPointerLock()?.catch(() => toast('浏览器未允许捕获，请点击锁定或拖动场地'))
  } catch {
    toast('可按住场地拖动视角')
  }
}
document.addEventListener('pointerlockchange', () => {
  const yes = locked()
  if (yes) toggleView(3)
  else if (cameraMode === 3) toggleView(0)
  $('#cursor').hidden = !yes
  stage.classList.toggle('locked', yes)
  view.dx = view.dy = 0
  drag = null
  if (human) human.drag = null
})
document.addEventListener('mousemove', (e) => {
  if (!locked() || sleeping) return
  view.move(e.movementX, e.movementY)
})
function resize() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  const quality = $('#quality').value
  const ratio =
    quality === 'high'
      ? Math.min(1.6, devicePixelRatio)
      : quality === 'lite'
        ? 0.72
        : Math.min(1.18, devicePixelRatio) * adaptive
  render.setPixelRatio(ratio)
  render.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
}
new ResizeObserver(resize).observe(canvas)
resize()
$('#quality').onchange = () => {
  adaptive = 1
  resize()
}
function reset(
  x = anchor,
  align = false,
  seed,
  z = align ? 0 : startDepth,
  y = align ? 0 : startHeight,
  startAngle = align ? 0 : startYaw
) {
  startHeight = y
  startYaw = startAngle
  third = locked()
  cameraMode = third ? 3 : 0
  startDepth = z
  tick = 0
  trace = []
  accum = 0
  anchor = x
  lap = 0
  travel = 0
  priorTrack = null
  sleeping = false
  $('#rest').hidden = true
  reference(cfg)
  human = new Human(
    seed ?? 71 + Math.floor(Math.random() * 9999),
    cfg,
    anchor,
    startDepth,
    startHeight,
    startYaw
  )
  rec = []
  keys.clear()
  auto = false
  drag = null
  heading = 0
  paused = false
  orbit = startYaw
  pitch = 0.28
  dist = 4.7
  txt('pauseLabel', '暂停')
  wasDown = false
  $('#apply').classList.remove('on')
  for (const i of [0, 1, 3]) views[i].classList.toggle('on', i === (third ? 3 : 0))

  deskOrbit = 0
  if ([3.5, 9.75, -8, -13].includes(anchor)) {
    pitch = 0.43
    dist = 5.45
  }
  if (anchor === 10) {
    dist = 7.25
    pitch = 0.28
  }
  if (anchor === -10) {
    dist = 8.75
    pitch = 0.22
  }
  clearLook()
  view.reset(orbit, pitch)
  aim.set(anchor, 0.85 + startHeight, human.z)
  sample()
  draw()
}
function togglePause() {
  paused = !paused
  sleeping = false
  $('#rest').hidden = true
  accum = 0
  prev = performance.now()
  txt('pauseLabel', paused ? '继续' : '暂停')
  keys.clear()
  draw()
}
function suspend() {
  clearLook()
  keys.clear()
  auto = false
  drag = null
  human.drag = null
  accum = 0
  release()
  if (paused) return
  sleeping = true
  paused = true
  $('#rest').hidden = false
  txt('pauseLabel', '继续')
}
function toggleView(i) {
  if (i === 2) {
    slow = !slow
    views[2].classList.toggle('on', slow)
    return
  }
  if (i === 3 && !locked()) {
    mouseMode()
    return
  }
  cameraMode = i
  third = i === 3
  if (!third) release()
  for (const j of [0, 1, 3]) views[j].classList.toggle('on', i === j)
  orbit = i === 1 ? 0 : human.yaw
  pitch = i === 1 ? 1.54 : 0.28
  dist = i === 1 ? Math.max(124, 135 / camera.aspect) : 4.7
  clearLook()
  view.reset(orbit, pitch)
  viewLabels()
}
function viewLabels() {
  views[3].textContent = t(third ? '退出第三人称 Alt' : '第三人称 Alt')
  txt(
    'instructions',
    third
      ? 'WASD 移动　·　Ctrl 环顾　·　Alt 退出第三人称　·　反引号切走跑'
      : 'WASD 移动　·　拖动左臂或场地　·　Alt 第三人称　·　滚轮缩放'
  )
}
views.forEach((b, i) => (b.onclick = () => (i === 3 ? mouseMode() : toggleView(i))))
function gesture(name) {
  if (paused) togglePause()
  if (['rise', 'sweep', 'kip'].includes(name)) {
    if (!human.drop || human.rig.rising) return
    auto = false
    keys.clear()
    human.action(name)
    return
  }
  if (name === 'fall') {
    if (human.drop) {
      gesture('rise')
      return
    }
    human.fall(selectedHazard)
    if (human.event) toast(human.event)
    return
  }
  if (['bounce', 'sit', 'office'].includes(name)) {
    auto = false
    keys.clear()
  }
  human.action(name)
}
function preset(i) {
  const input = $('#intensity')
  input.value = (cfg.runMode ? [30, 60, 100] : [23, 80, 100])[i - 1]
  input.oninput()
}
function gaitSwitch() {
  human.cfg.runMode = cfg.runMode = !cfg.runMode
  reference(human.cfg)
  updateMode()
}
function updateMode() {
  const list = cfg.runMode ? ['慢跑', '快跑', '冲刺'] : ['慢走', '快走', '竞走']
  txt('gaitLabel', cfg.runMode ? '跑步' : '走路')
  buttons.slice(0, 3).forEach((b, i) => {
    const v = (cfg.runMode ? [30, 60, 100] : [23, 80, 100])[i]
    const caption = b.querySelector('span')
    if (caption.textContent !== t(list[i])) caption.textContent = t(list[i])
    b.classList.toggle('on', cfg.intensity === v)
  })
  txt('autoLabel', auto ? '停止' : '自动前进')
  $('#auto').classList.toggle('on', auto)
}
for (const id of ['roll', 'office']) $('#' + id).onclick = () => gesture(id)
$('#gaitMode').onclick = gaitSwitch
$('#auto').onclick = () => {
  if (human.drop) return
  if (paused) togglePause()
  if (human.goalSit) human.action('sit')
  auto = !auto
  heading = third ? orbit : human.yaw
  updateMode()
}
buttons.forEach((b, i) => (b.onclick = () => (i < 3 ? preset(i + 1) : gesture(b.dataset.action))))
function replay(brace) {
  Object.assign(cfg, {
    height: 180,
    weight: 72,
    strength: 1,
    intensity: brace ? 60 : 80,
    flexibility: 1,
    runMode: false,
    shoe: 1,
    skin: 0.46,
    palm: 1,
    rough: 0.065,
    grip: 0.8,
    stoop: false,
    curvature: 55,
  })
  for (const input of $$('aside input[type=range]')) {
    input.value = cfg[input.id]
    input.oninput()
  }
  cfg.stoop = false
  $('#stoop').classList.remove('on')
  reset(brace ? 0 : lanes[0], true, 101, brace ? 24 : 0)
  if (brace) {
    selectedHazard = 'trip'
    human.demoBarrier = 160
  }
  auto = true
  heading = 0
  human.autostart = 61
  slow = true
  views[2].classList.add('on')
  toast(brace ? '横挡绊倒 · 尝试手撑自救' : '快走入冰 · 1× 肌力与柔韧性 · 慢放')
}
$('#replay').onclick = () => replay(false)
$('#braceDemo').onclick = () => replay(true)
$('#awake').checked = cfg.awake
$('#awake').addEventListener('click', (e) => {
  if (e.detail) e.target.blur()
})
$('#awake').onchange = () => {
  human.cfg.awake = cfg.awake = $('#awake').checked
}
$('#straight').onclick = () => {
  reset(0, true, undefined, 41)
  toast('直线起点 · 前方约 89 米 · 按 W 加速')
}
$('#reset').onclick = () => reset()
$('#pause').onclick = togglePause
$('#fall').onclick = () => gesture('fall')
for (const button of hazards)
  button.onclick = () => {
    if (human.drop) return
    selectedHazard = button.dataset.kind
    gesture('fall')
  }
$('#kip').onclick = () => gesture('kip')
$('#sweep').onclick = () => gesture('sweep')
$('#getup').onclick = () => gesture('rise')
$('#help').onclick = () => $('dialog').showModal()
$('#close').onclick = () => $('dialog').close()
$('#rest').onclick = togglePause
document.addEventListener('keydown', (e) => {
  if ($('dialog[open]') || document.hidden) return
  if (e.target.id === 'awake' && e.code === 'Space') return
  if (e.target.closest('#language') && ['Space', 'Enter'].includes(e.code)) return
  if (sleeping && !['KeyP', 'KeyR'].includes(e.code)) {
    if (e.code !== 'Tab') e.preventDefault()
    return
  }
  if (e.target.tagName === 'SELECT' && ['Enter', 'Space'].includes(e.code)) return
  if (e.code.startsWith('Arrow')) {
    e.preventDefault()
    const power = $(['ArrowUp', 'ArrowDown'].includes(e.code) ? '#intensity' : '#strength')
    const n = power.id === 'intensity' ? 1 : e.repeat && +power.value > 2 ? 0.15 : 0.05
    power.value = String(
      Math.round((+power.value + (['ArrowRight', 'ArrowUp'].includes(e.code) ? n : -n)) * 100) / 100
    )
    power.oninput()
    return
  }
  if (e.code === 'AltLeft' || e.code === 'AltRight') {
    e.preventDefault()
    if (!e.repeat) mouseMode()
    return
  }
  if (e.code === 'ControlLeft' || e.code === 'ControlRight') {
    if (dist < 90 && !e.repeat) {
      ctrls.add(e.code)
      freeLook(true)
    }
    return
  }
  if (e.altKey || e.metaKey || (e.ctrlKey && !view.ctrl)) return
  if (e.ctrlKey && !['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight'].includes(e.code))
    return
  const k = e.code
  if (['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space'].includes(k)) e.preventDefault()
  if (e.repeat) return
  keys.add(k)
  if (k === 'KeyU') $('#robe').click()
  if (k === 'KeyV') toggleView(0)
  if (k === 'KeyM') toggleView(1)
  if (k === 'KeyL') toggleView(2)
  if (k === 'KeyZ') $('#auto').click()
  if (/^Digit[4-8]$/.test(k) && !human.drop) {
    selectedHazard = hazards[+k.at(-1) - 4].dataset.kind
    gesture('fall')
  }
  if (['KeyW', 'KeyS', 'KeyA', 'KeyD'].includes(k)) {
    auto = false
    if (human.goalSit) human.action('sit')
  }
  if (['Digit1', 'Digit2', 'Digit3'].includes(k)) preset(Number(k.at(-1)))
  if (k === 'Backquote') {
    e.preventDefault()
    gaitSwitch()
  }
  const name = {
    KeyK: 'kip',
    KeyY: 'sweep',
    KeyO: 'office',
    KeyT: 'roll',
    KeyG: 'rise',
    Space: 'jump',
    KeyQ: 'crouch',
    KeyC: 'sit',
    KeyH: 'wave',
    KeyJ: 'scratch',
    KeyB: 'bounce',
    KeyF: 'fall',
  }[k]
  if (name) gesture(name)
  if (k === 'KeyR') reset()
  if (k === 'KeyP') togglePause()
})
window.addEventListener('keyup', (e) => {
  if (e.code.startsWith('Alt')) e.preventDefault()
  if (ctrls.delete(e.code) && !ctrls.size) freeLook(false)
  keys.delete(e.code)
})
window.addEventListener('blur', suspend)
window.addEventListener('pagehide', suspend)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) suspend()
  prev = performance.now()
  accum = 0
})
window.addEventListener('focus', () => {
  prev = performance.now()
  accum = 0
})
function arm(e) {
  const b = canvas.getBoundingClientRect()
  ray.setFromCamera(
    new T.Vector2(((e.clientX - b.left) * 2) / b.width - 1, 1 - ((e.clientY - b.top) * 2) / b.height),
    camera
  )
  return !human.office && !human.drop && ray.intersectObjects(puppet.grabs, true).length > 0
}
canvas.onpointerdown = (e) => {
  if (sleeping) {
    togglePause()
    return
  }
  if (drag || locked()) return
  drag = { x: e.clientX, y: e.clientY, arm: !view.ctrl && arm(e) }
  if (drag.arm) {
    human.drag = [0.03, 0.13]
    human.gesture = ''
  }
  canvas.setPointerCapture(e.pointerId)
  canvas.style.cursor = 'grabbing'
}
canvas.onpointermove = (e) => {
  if (locked()) return
  if (!drag) {
    canvas.style.cursor = view.ctrl ? 'grab' : arm(e) ? 'pointer' : 'grab'
    return
  }
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y
  if (drag.arm && !human.drop) {
    human.drag = [clamp(dx * 0.011 - dy * 0.006, -1.1, 1.55), clamp(0.16 - dy * 0.01, 0.04, 1.99)]
  } else {
    view.move(dx, dy, true)
    drag.x = e.clientX
    drag.y = e.clientY
  }
}
canvas.onpointerup =
  canvas.onpointercancel =
  canvas.onlostpointercapture =
    () => {
      human.drag = null
      drag = null
      canvas.style.cursor = 'grab'
    }
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    dist = clamp(Math.min(dist, 86) * Math.exp(clamp(e.deltaY, -220, 220) * 0.0014), 1.35, 88)
  },
  { passive: false }
)
function track(x, z) {
  const top = z < -17,
    bottom = z > 17
  if (top || bottom) {
    const dz = z - (top ? -17 : 17)
    const theta = Math.atan2(dz, x)
    const offset = Math.hypot(x, dz) - R
    return { heading: -Math.PI - theta - Math.atan(offset * 0.84), offset }
  }
  return { heading: (x < 0 ? 0 : -Math.PI) - Math.atan((Math.abs(x) - R) * 0.84), offset: Math.abs(x) - R }
}
let pace = 0
function sample() {
  const forward = +keys.has('KeyW') - keys.has('KeyS'),
    right = +keys.has('KeyD') - keys.has('KeyA')
  const manual = forward || right
  if (manual || !auto) human.demoBarrier = null
  if (human.demoBarrier === tick) human.fall('trip')
  if (manual) heading = orbit - Math.atan2(right, forward)
  else if (auto && !human.drop) {
    if (anchor === -R) heading = track(human.x, human.z).heading
    else if (Math.abs(human.x) > 42.6 || Math.abs(human.z) > 47.3) heading = Math.atan2(human.x, human.z)
  }
  pace = (manual || auto) && !human.goalSit ? 1 : 0
  if (!manual && human.autostart && tick < human.autostart) pace = 0
  if (manual && !human.drop) {
    const x = -Math.sin(heading),
      z = -Math.cos(heading)
    if (
      (human.x * Math.sign(x) > 43.3 && Math.abs(x) > 0.3) ||
      (human.z * Math.sign(z) > 48.3 && Math.abs(z) > 0.3)
    )
      pace = 0
  }
  human.followTrack = auto && anchor === -R
  const riding = !!human.chute
  human.step(pace, heading, third ? orbit : null)
  tick++
  if (riding && !human.chute && !human.drop) {
    auto = false
    heading = orbit = human.yaw
    view.reset(orbit, 0.28)
  }
  if (human.chute) auto = false
  const rig = human.rig
  const speed =
    rig.resting && rig.slide ? rig.slide.length() : Math.hypot(rig.pelvis.velocity.x, rig.pelvis.velocity.z)
  trace.push({ t: human.t, speed, height: human.drive.com, steps: human.count })
  if (trace.length > 601) trace.shift()
  if (anchor === -R && !human.drop) {
    const q = track(human.x, human.z),
      hip = human.pose.hip
    if (priorTrack && Math.abs(q.offset) < 1.45) {
      const along =
        -(hip.x - priorTrack.x) * Math.sin(q.heading) - (hip.z - priorTrack.z) * Math.cos(q.heading)
      travel += along
    }
    priorTrack = { x: hip.x, z: hip.z }
    lap = Math.floor(Math.max(0, travel) / 200)
  }
  if (human.drop) {
    if (human.rig.kind !== 'roll') auto = false
    wasDown = true
  } else if (wasDown) {
    if (third && !view.ctrl && human.rig.kind !== 'roll') {
      orbit = human.yaw
      view.reset(orbit, pitch)
    }
    wasDown = false
    heading = orbit
  }
  rec.push([
    tick / 100,
    speed.toFixed(4),
    human.count,
    +human.reference.fallen,
    human.reference.tilt.toFixed(2),
    human.rig.surface.id,
    human.rig.traction.toFixed(3),
    human.rig.stress.toFixed(3),
    human.pose.hip.x.toFixed(3),
    human.pose.hip.z.toFixed(3),
    human.yaw.toFixed(3),
    human.cfg.intensity,
    human.cfg.strength,
    human.drive.force.toFixed(2),
    human.drive.load.toFixed(3),
    human.crouch.toFixed(3),
    human.drive.reserve.toFixed(2),
    human.flex.toFixed(3),
    human.rig.chain.thigh0.active.x.toFixed(3),
    human.rig.chain.thigh0.active.z.toFixed(3),
    human.distance.toFixed(4),
    travel.toFixed(4),
    +human.cfg.runMode,
    human.drive.com.toFixed(5),
    human.drive.vy.toFixed(4),
    human.drive.jumpH?.toFixed(4) ?? '',
    +!!human.drive.measuring,
    human.drive.bank.toFixed(5),
    human.office?.task ?? '',
    human.roll?.angle.toFixed(5) ?? '',
    +rig.lastFeet.some((v) => v > 0.001),
    ...human.pose.legs.flatMap((l) => l.ankle.toArray().map((v) => v.toFixed(4))),
    ...human.rig.lastFeet.map((v) => v.toFixed(4)),
    ...[
      human.rig.chain.torso.actual.x,
      human.rig.chain.torso.actual.y,
      human.rig.chain.shin0.actual.x,
      human.rig.toeBend[0],
      human.rig.chain.fore0.actual.y,
      human.rig.chain.hand0.actual.x,
      human.hands[0].knuckle,
      human.hands[0].middle,
      human.rig.guardTurn || 0,
      human.rig.rising?.progress || 0,
    ].map((v) => v.toFixed(5)),
    human.rig.rising?.rollExit ? human.rig.rising.extend.toFixed(4) : '',
    ...['desk', 'chair'].map((k) =>
      Number(
        !!human.rig.station &&
          human.rig.world.contacts.some(
            (c) => (c.bi.kind === k || c.bj.kind === k) && (c.bi.key || c.bj.key) && c.multiplier > 0.1
          )
      )
    ),
    view.angle.toFixed(4),
    view.elevation.toFixed(4),
    Number(view.ctrl),
    human.cfg.palm,
    ...rig.palms.columns,
  ])
  if (rec.length > 60000) rec.splice(0, 5000)
}
function chart(id, key, color, min, max) {
  const canvas = $(id),
    w = canvas.clientWidth,
    h = canvas.clientHeight
  if (!w || !h) return
  if (canvas.width !== 2 * w || canvas.height !== 2 * h) {
    canvas.width = 2 * w
    canvas.height = 2 * h
  }
  const g = canvas.getContext('2d')
  g.setTransform(2, 0, 0, 2, 0, 0)
  g.clearRect(0, 0, w, h)
  const left = 34,
    right = w - 4
  const y = (v) => h - 8 - ((h - 16) * (v - min)) / (max - min)
  g.strokeStyle = '#dce8eb'
  g.lineWidth = 1
  g.beginPath()
  for (let j = 0; j <= 6; j++) {
    const x = left + ((right - left) * j) / 6
    g.moveTo(x, 8)
    g.lineTo(x, h - 8)
  }
  g.fillStyle = '#68818d'
  g.textAlign = 'right'
  g.font = '11px Consolas'
  for (const v of [min, (min + max) / 2, max]) {
    g.moveTo(left, y(v))
    g.lineTo(right, y(v))
    if (v !== min && v !== max && h < 46) continue
    g.fillText(v.toFixed(key === 'height' ? 2 : 1), left - 6, y(v) + 3)
  }
  g.stroke()
  g.beginPath()
  g.lineWidth = 2
  g.lineJoin = 'round'
  g.strokeStyle = color
  for (const row of trace) {
    const x = right - ((right - left) * (human.t - row.t)) / 6
    g.lineTo(x, y(row[key]))
  }
  g.stroke()
}
function draw() {
  const h = human
  const name =
    h.goalSit && !h.sit && !h.drop && !h.chute
      ? pick('Slowing to sit', '减速准备坐下')
      : h.chute && !h.drop
        ? '螺旋滑梯'
        : h.rig.rising
          ? h.rig.rising.kip
            ? '鲤鱼打挺'
            : h.rig.rising.sweep
              ? '托马斯起身'
              : h.rig.rising.rollExit
                ? '滚出衔接'
                : '撑地起身'
          : h.drop
            ? names[h.rig.kind]
            : h.roll
              ? '前滚蓄力'
              : h.office
                ? t('办公') + ' · ' + t(h.office.label || '入座')
                : h.jumpT >= 0
                  ? '跳跃'
                  : h.drag
                    ? '摆臂'
                    : h.goalBounce
                      ? '坐姿抖腿'
                      : h.goalSit
                        ? '坐姿'
                        : h.goalCrouch
                          ? pace
                            ? '蹲行'
                            : '下蹲'
                          : h.v < 0.1
                            ? '站立'
                            : h.cfg.runMode
                              ? h.v > 5
                                ? '冲刺'
                                : h.v > 2.7
                                  ? '快跑'
                                  : '慢跑'
                              : h.v > 1.9
                                ? '竞走'
                                : h.v > 1.36
                                  ? '快走'
                                  : h.v > 0.68
                                    ? '散步'
                                    : '蹒跚'
  const rig = h.rig
  for (const b of hazards) {
    b.disabled = !!h.drop
    b.classList.toggle('on', b.dataset.kind === selectedHazard)
  }
  map(h, orbit)
  const recovering = !!h.drop && !rig.rising && !h.roll && !rig.response?.catch
  $('#recovery').hidden = !recovering
  $('#instructions').hidden = recovering
  $('#fall').disabled = !!rig.rising
  $('#fall').classList.toggle('rise', recovering)
  txt('fallLabel', rig.rising ? '起身中' : h.drop ? '爬起' : '重复')
  $('#roll').classList.toggle('on', !!h.roll)
  $('#office').classList.toggle('on', !!h.office)
  txt(
    'jumpRead',
    h.drive.jumpH != null
      ? pick('Jump ', '质心跃高 ') +
          h.drive.jumpH.toFixed(2) +
          pick(' m · Air time ', ' m　腾空 ') +
          h.drive.airTime.toFixed(2) +
          ' s'
      : h.jumpT >= 0
        ? '等待离地'
        : ''
  )
  txt('riseLabel', rig.pending ? '减速后起身' : pick('Push up', '撑地起身'))
  txt('ground', t(h.reference.state) + pick(' · Trunk ', ' · 躯干 ') + Math.round(h.reference.tilt) + '°')
  txt(
    'guideLine',
    h.drop
      ? h.roll && h.event.startsWith('收颏抱膝')
        ? pick('Tuck · Roll ' + Math.round((h.roll.angle * 180) / Math.PI) + '°', h.event)
        : t(h.event)
      : rig.off
        ? '地面零摩擦'
        : (rig.moveLabel ? t(rig.moveLabel) + '　' : '') +
          (h.cfg.stoop ? pick('Stoop ', '佝偻 ') + h.cfg.curvature + '%　' : '') +
          (h.drive.load > 0.1
            ? pick('Braking load ', '制动负荷 ') + Math.round(h.drive.load * 100) + '%'
            : h.office
              ? t('开合晃腿 2 Hz · O 离座')
              : Math.abs(h.drive.bank) > 0.065
                ? pick('Target lean ', '侧倾意图 ') + Math.round((h.drive.bank * 180) / Math.PI) + '°'
                : '')
  )
  txt(
    'zoneText',
    h.chute
      ? t('冰滑梯') + ' · ' + Math.round((h.chute.angle * 180) / Math.PI) + '°'
      : rig.off
        ? '零摩擦'
        : t(rig.surface.name) + ' μ ' + rig.traction.toFixed(2)
  )
  txt(
    'statusLine',
    pick('Friction ', '有效摩擦 ') +
      rig.traction.toFixed(2) +
      pick(' · Load ', '　支撑负荷 ') +
      (rig.stress * 100).toFixed(0) +
      pick('% · Drive ', '%　水平驱动力 ') +
      Math.round(h.drive.force) +
      ' N'
  )
  txt(
    'palmRead',
    rig.palms.hands
      .map((hand, i) => {
        if (hand.palm < 0.1) return ''
        const slip = hand.palmSlip / hand.palm
        return (
          pick(i ? 'Right hand ' : 'Left hand ', i ? '右手' : '左手') +
          (slip < 0.04 ? pick('stable', '接触稳定') : pick('sliding', '滑动')) +
          ' ' +
          slip.toFixed(2) +
          ' m/s'
        )
      })
      .filter(Boolean)
      .join('　')
  )
  const gestureName = { wave: '招手', scratch: '挠头' }[h.gesture]
  txt('act', t(name) + (gestureName ? ' · ' + t(gestureName) : ''))
  const speed = trace.at(-1).speed
  txt('speed', speed.toFixed(2) + ' m/s')
  txt(
    'truth',
    pick('Steps ' + h.count + ' · Path ', '足底 ' + h.count + ' 步　·　轨迹 ') + h.distance.toFixed(1) + ' m'
  )
  txt(
    'stride',
    anchor === -R
      ? pick(
          'Track ' + travel.toFixed(1) + ' m · Laps ' + lap,
          '沿道 ' + travel.toFixed(1) + ' m　·　' + lap + ' 圈'
        )
      : ''
  )
  txt('clock', 'T + ' + h.t.toFixed(1) + ' s')
  if (!$('#stats').hidden) {
    const heights = trace.map((r) => r.height)
    const lo = Math.floor(Math.min(...heights) * 10) / 10
    const hi = Math.max(lo + 0.2, Math.ceil(Math.max(...heights) * 10) / 10)
    txt('velocity', speed.toFixed(2) + ' m/s')
    txt('heightNow', h.drive.com.toFixed(2) + ' m')
    txt('steps', h.count)
    txt('path', h.distance.toFixed(1))
    txt('tilt', h.reference.tilt.toFixed(1) + '°')
    txt(
      'support',
      rig.lastFeet
        .map((v, i) => (v > 0.001 ? t(['左脚', '右脚'][i]) : ''))
        .filter(Boolean)
        .join(' + ') || '无足底支撑'
    )
    chart(
      '#velocityGraph',
      'speed',
      '#007d73',
      0,
      Math.max(2, Math.ceil(Math.max(...trace.map((r) => r.speed))))
    )
    chart('#heightGraph', 'height', '#3868c4', lo, hi)
  }
  updateMode()
  buttons.forEach(
    (b, i) =>
      i >= 3 &&
      b.classList.toggle(
        'on',
        [h.jumpT >= 0, h.goalCrouch, h.goalSit, h.goalBounce, h.gesture === 'wave', h.gesture === 'scratch'][
          i - 3
        ]
      )
  )
  for (const [i, key] of [
    [4, h.goalCrouch ? '起身' : '下蹲'],
    [5, h.goalSit ? '起身' : '坐下'],
  ]) {
    const caption = buttons[i].querySelector('span')
    if (caption.textContent !== t(key)) caption.textContent = t(key)
  }
}
$('#csv').onclick = () => {
  const data = [
    'time_s,pelvis_speed_m_s,steps,fallen,tilt_deg,surface,traction,balance_load,x_m,z_m,yaw_rad,intensity,strength,drive_N,cut_load,crouch,support_margin,flexibility,hip_x_active_Nm,hip_z_active_Nm,path_m,along_m,run_mode,com_y_m,com_vy_m_s,jump_rise_m,jump_air,bank_rad,office_task,roll_rad,foot_support,left_ankle_x,left_ankle_y,left_ankle_z,right_ankle_x,right_ankle_y,right_ankle_z,left_contact_Ns,right_contact_Ns,waist_pitch_rad,waist_yaw_rad,left_knee_rad,left_forefoot_rad,left_forearm_twist_rad,left_wrist_rad,left_knuckle_rad,left_finger_mid_rad,reflex_yaw_rad,rise_progress,roll_stand_progress,desk_contact,chair_contact,camera_yaw,camera_pitch,free_look,palm_factor,left_hand_normal_Ns,left_hand_shear_Ns,left_hand_slip_m_s,right_hand_normal_Ns,right_hand_shear_Ns,right_hand_slip_m_s',
    ...rec.map((r) => r.join(',')),
  ].join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff', data], { type: 'text/csv' }))
  a.download = 'MotionLab-' + human.seed + '-' + tick + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
let deskOrbit = 0
// Interpolate only the presentation between the two latest 100 Hz samples.
function interpolated(h, k) {
  const a = h.previousPose,
    b = h.pose
  if (!a || k >= 1) return b
  const pose = { ...b, arms: [], legs: [] }
  function blend(from, to, out, keys) {
    for (const key of keys) {
      const value = from[key].clone()
      out[key] = value.isQuaternion ? value.slerp(to[key], k) : value.lerp(to[key], k)
    }
  }
  blend(a, b, pose, ['hip', 'body', 'pelvis', 'yaw', 'head', 'headQ'])
  for (let i = 0; i < 2; i++) {
    blend(a.arms[i], b.arms[i], (pose.arms[i] = {}), ['shoulder', 'elbow', 'wrist', 'handQ'])
    blend(a.legs[i], b.legs[i], (pose.legs[i] = {}), ['socket', 'knee', 'ankle', 'q'])
  }
  return pose
}
let prev = performance.now(),
  accum = 0,
  last = 0
controls(reset, () => human)
onLanguageChange(() => {
  viewLabels()
  txt('pauseLabel', paused ? '继续' : '暂停')
  txt('notice', notice)
  reference(human.cfg)
  draw()
})
reset()
toggleView(0)
function frame(now) {
  requestAnimationFrame(frame)
  const dt = clamp(now - prev, 0, 85)
  prev = now
  if (document.hidden || sleeping) return
  if (!fpsSince) fpsSince = now
  frameCount++
  if (now - fpsSince >= 1250) {
    const fps = Math.round((frameCount * 1000) / (now - fpsSince))
    txt('perf', fps + ' FPS')
    if ($('#quality').value === 'auto' && fps < 42 && adaptive > 0.72 && !paused) {
      adaptive = Math.max(0.7, adaptive - 0.12)
      resize()
    }
    frameCount = 0
    fpsSince = now
  }
  view.tick(
    dt,
    human.chute && !human.drop
      ? human.yaw
      : auto && cameraMode !== 1 && !human.drop && !paused
        ? heading
        : null
  )
  orbit = view.yaw
  pitch = view.pitch
  if (!paused) {
    accum += dt * (slow ? 0.35 : 1)
    while (accum >= 10) {
      sample()
      accum -= 10
    }
  }
  const p = interpolated(human, paused ? 1 : accum / 10)
  puppet.update(human, trace, p)
  const look = position.copy(p.hip)
  look.y = Math.max(0.38, look.y - 0.06)
  if (!human.drop) {
    look.x += human.vx * 0.092
    look.z += human.vz * 0.092
    if (human.chute) look.y += 0.49 * human.scale
    if (human.jumpT >= 0) {
      const rise = Math.max(0, p.hip.y - human.drive.startY)
      look.y = human.drive.startY - 0.06 + 0.32 * rise
    }
    if (human.office)
      look.add(new T.Vector3(0, 0.31, -0.29).multiplyScalar(human.scale).applyQuaternion(p.yaw))
  }
  if (human.drop)
    look.lerp(p.head, 0.38 * clamp(human.rig.age / 0.25, 0, 1) * (1 - (human.rig.rising?.extend || 0)))
  aim.lerp(look, 1 - Math.exp(-dt / (human.drop ? 103 : 99)))
  const D =
    dist > 90
      ? dist
      : dist *
          (camera.aspect < 0.92 ? 1.18 : 1) *
          Math.max(0.84, human.scale) *
          (1 + Math.min(0.28, human.v * 0.035)) *
          (1 - 0.31 * deskOrbit) +
        (human.jumpT >= 0 ? Math.max(0, p.hip.y - human.drive.startY - 0.35) * 1.42 : 0)
  deskOrbit += ((human.office ? 0.77 * human.sit : 0) - deskOrbit) * (1 - Math.exp(-dt / 145))
  const az = view.angle + deskOrbit,
    el = human.chute && dist < 90 ? Math.max(0.63, view.elevation) : view.elevation
  const camPos = new T.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
  let length = human.chute && dist < 90 ? Math.min(4.65, D) : D
  if (dist < 90 && p.hip.x > 4 && p.hip.x < 16 && p.hip.z < -4 && p.hip.z > -18)
    length = Math.min(length, 3.44)
  for (const [ax, lim] of [
    ['x', 47],
    ['z', 53],
  ]) {
    if (Math.abs(camPos[ax]) > 0.001)
      length = Math.min(length, (lim - Math.sign(camPos[ax]) * aim[ax]) / Math.abs(camPos[ax]))
  }
  scene.fog.density = dist > 90 ? 0.0018 : 0.009
  if (dist > 90) {
    camera.position.set(0, dist, 0.02)
    camera.lookAt(0, 0, 0)
  } else {
    camera.position.copy(aim).addScaledVector(camPos, view.range(Math.max(1.05, length), dt))
    camera.lookAt(aim)
  }
  camera.updateMatrixWorld()
  updateCampus(human, dist > 90, camera)
  const pin = $('#pin'),
    where = p.arms[0].wrist.clone().project(camera)
  pin.style.left = (where.x + 1) * 50 + '%'
  pin.style.top = (1 - where.y) * 50 + '%'
  pin.hidden =
    human.cfg.robe ||
    !!human.chute ||
    view.ctrl ||
    dist > 90 ||
    locked() ||
    !!human.drop ||
    !!human.drag ||
    !!human.gesture ||
    !!pace ||
    human.goalSit
  if (now - last >= 95) {
    draw()
    last = now
  }
  render.render(scene, camera)
}
requestAnimationFrame(frame)
