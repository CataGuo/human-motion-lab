import { outfit } from './garment.js'
import { elevation } from './terrain.js'
import { hair, surfaces } from './extras.js'
import * as T from 'three'
import { onLanguageChange, pick } from './locale.js'
const pi = Math.PI
export function surface(w, h, paint) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  paint(c.getContext('2d'), w, h)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
const mat = (color, extra = {}) => new T.MeshStandardMaterial({ color, roughness: 0.58, ...extra })
function put(parent, o, x = 0, y = 0, z = 0) {
  parent.add(o)
  o.position.set(x, y, z)
  return o
}
const mesh = (p, geo, m, ...args) => put(p, new T.Mesh(geo, m), ...args)
function box(p, m, w, h, d, ...args) {
  return mesh(p, new T.BoxGeometry(w, h, d), m, ...args)
}
function orb(p, m, x, y, z, a, b = a, c = a) {
  const o = mesh(p, new T.SphereGeometry(1, 16, 12), m, x, y, z)
  o.scale.set(a, b, c)
  return o
}
function rod(p, m, top, base, ...args) {
  return mesh(p, new T.CylinderGeometry(top, base, 1, 16), m, ...args)
}
// The local Y axis runs from the proximal joint (-.5) to the distal
// joint (+.5). Rounded sections overlap the joint ball at either end.
function limb(p, m, profile) {
  const curve = new T.CatmullRomCurve3(profile.map(([y, r]) => new T.Vector3(r, y, 0)))
  const g = new T.LatheGeometry(
    curve.getPoints(26).map((a) => new T.Vector2(Math.max(0.0001, a.x), a.y)),
    22
  )
  return mesh(p, g, m)
}
const Y = new T.Vector3(0, 1, 0)
function join(o, a, b) {
  const v = b.clone().sub(a)
  o.position.copy(a).lerp(b, 0.5)
  o.scale.y = v.length()
  o.quaternion.setFromUnitVectors(Y, v.normalize())
}
export { stadium as court } from './stadium.js'
function shell(p, m, points, z) {
  const geo = new T.LatheGeometry(
    points.map(([y, r]) => new T.Vector2(r, y)),
    44
  )
  const o = mesh(p, geo, m)
  o.scale.z = z
  return o
}
function paintMonitor({ map, portrait }, samples) {
  const canvas = map.image,
    g = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height
  const color = portrait ? '#69ebc4' : '#ff9779'
  g.fillStyle = '#0d2435'
  g.fillRect(0, 0, w, h)
  g.fillStyle = '#163a4e'
  g.fillRect(0, 0, w, 63)
  const text = (s, x, y, size, c) => {
    g.font = 'bold ' + size + 'px "Segoe UI","Microsoft YaHei"'
    g.fillStyle = c
    g.fillText(s, x, y)
  }
  const now = samples.at(-1).t,
    key = portrait ? 'steps' : 'speed'
  const value = samples.at(-1)[key]
  text(portrait ? pick('STEPS', '落步数') : pick('HORIZONTAL SPEED', '水平速度'), 24, 44, 32, color)
  text(value.toFixed(portrait ? 0 : 2), 22, 178, 98, '#ffffff')
  text(portrait ? pick('', '步') : 'm/s', portrait ? 295 : 470, 172, 38, color)
  const values = samples.map((p) => p[key])
  const low = portrait ? Math.max(0, Math.min(...values) - 1) : 0
  const high = Math.max(low + (portrait ? 4 : 2), ...values) + 0.5
  const y0 = portrait ? 243 : 202,
    dy = h - 60 - y0
  g.strokeStyle = '#315263'
  g.lineWidth = 2
  for (let i = 0; i <= 4; i++) {
    g.beginPath()
    g.moveTo(22, y0 + (i * dy) / 4)
    g.lineTo(w - 22, y0 + (i * dy) / 4)
    g.stroke()
  }
  const span = 6
  g.strokeStyle = color
  g.lineWidth = 7
  g.beginPath()
  let prev = null
  for (const p of samples) {
    const v = p[key]
    if (v == null) {
      prev = null
      continue
    }
    const x = 22 + (w - 44) * (1 - (now - p.t) / span),
      y = y0 + (dy * (high - v)) / (high - low)
    if (prev == null) g.moveTo(x, y)
    else if (portrait) g.lineTo(x, prev)
    g.lineTo(x, y)
    prev = y
  }
  g.stroke()
  text('−' + span + ' s', 22, h - 15, 26, '#aecddd')
  text(pick('LIVE', '实时'), w - 96, h - 15, 26, color)
  map.needsUpdate = true
}
export function mannequin(scene) {
  const white = mat(0x000000, { roughness: 0.56 }),
    stripe = mat(0xfafffd),
    dark = mat(0x142f3c),
    teal = mat(0x087378),
    orange = mat(0xff6e28)
  const body = put(scene, new T.Group())
  shell(
    body,
    white,
    [
      [0.064, 0],
      [0.084, 0.092],
      [0.121, 0.135],
      [0.181, 0.145],
      [0.23, 0.142],
      [0.312, 0.147],
      [0.34, 0],
    ],
    0.725
  )
  shell(
    body,
    teal,
    [
      [0.281, 0],
      [0.283, 0.15],
      [0.295, 0.152],
      [0.34, 0.162],
      [0.41, 0.179],
      [0.469, 0.185],
      [0.49, 0.184],
      [0.514, 0.171],
      [0.536, 0.13],
      [0.55, 0.08],
      [0.554, 0],
    ],
    0.598
  )
  const hips = put(scene, new T.Group())
  const dress = outfit(scene, hips)

  const jointMat = mat(0x0e2534, { roughness: 0.31, metalness: 0.17 })
  orb(hips, white, 0, 0.015, 0, 0.158, 0.099, 0.105)
  orb(hips, white, 0, 0.108, 0, 0.13, 0.119, 0.106)
  shell(
    body,
    stripe,
    [
      [0.285, 0.151],
      [0.29, 0.153],
      [0.297, 0.154],
    ],
    0.609
  )
  shell(
    body,
    white,
    [
      [0.53, 0.061],
      [0.554, 0.057],
      [0.627, 0.048],
      [0.684, 0.052],
    ],
    1
  )
  const number = new T.MeshBasicMaterial({
    map: surface(256, 256, (g) => {
      g.fillStyle = '#f7fffd'
      g.font = 'bold 142px Arial'
      g.textAlign = 'center'
      g.fillText('07', 128, 197)
    }),
    transparent: true,
  })
  for (const side of [-1, 1])
    mesh(body, new T.PlaneGeometry(0.183, 0.179), number, 0, 0.397, 0.111 * side).rotation.y =
      side === -1 ? pi : 0
  const head = put(body, new T.Group(), 0, 0.738, -0.014)
  orb(head, white, 0, 0, 0, 0.108, 0.145, 0.119)
  const locks = put(head, new T.Group(), 0, 0.126, 0),
    roots = put(locks, new T.Group(), 0, -0.126, 0)
  hair(roots)
  const arms = [],
    legs = [],
    grabs = []
  for (let s of [-1, 1]) {
    const shoulder = orb(scene, white, 0, 0, 0, 0.067),
      upper = limb(scene, white, [
        [-0.56, 0.006],
        [-0.47, 0.045],
        [-0.31, 0.06],
        [-0.1, 0.057],
        [0.12, 0.051],
        [0.36, 0.044],
        [0.49, 0.03],
        [0.53, 0],
      ])
    const elbow = orb(scene, jointMat, 0, 0, 0, 0.049)
    const fore = limb(scene, white, [
      [-0.55, 0],
      [-0.47, 0.038],
      [-0.26, 0.051],
      [-0.08, 0.049],
      [0.21, 0.038],
      [0.45, 0.031],
      [0.55, 0.021],
      [0.57, 0],
    ])
    const hand = put(scene, new T.Group())
    orb(hand, white, 0, -0.053, 0, 0.031, 0.067, 0.043)
    const fingers = put(hand, new T.Group(), 0, -0.093, 0)
    const tips = put(fingers, new T.Group(), 0, -0.033, 0)
    for (let j = 0; j < 4; j++) {
      const dz = (j - 1.5) * 0.019
      orb(fingers, white, 0, -0.017, dz, 0.011, 0.023, 0.01)
      orb(tips, white, 0, -0.016, dz, 0.01, 0.024 - Math.abs(j - 1.4) * 0.004, 0.009)
    }
    orb(hand, white, -s * 0.016, -0.061, -0.042, 0.018, 0.047, 0.016).rotation.x = 0.38
    if (s < 0) grabs.push(shoulder, upper, elbow, fore, hand)
    arms.push({ shoulder, upper, elbow, fore, hand, fingers, tips })
    const socket = orb(scene, white, 0, 0, 0, 0.078)
    const thigh = limb(scene, white, [
      [-0.59, 0],
      [-0.5, 0.053],
      [-0.405, 0.071],
      [-0.27, 0.076],
      [-0.08, 0.071],
      [0.17, 0.062],
      [0.34, 0.055],
      [0.47, 0.048],
      [0.54, 0.03],
      [0.56, 0],
    ])
    const knee = orb(scene, white, 0, 0, 0, 0.065)
    const shin = limb(scene, white, [
        [-0.55, 0],
        [-0.47, 0.045],
        [-0.28, 0.059],
        [-0.12, 0.061],
        [0.09, 0.05],
        [0.32, 0.035],
        [0.48, 0.033],
        [0.57, 0],
      ]),
      shoe = put(scene, new T.Group())
    orb(shoe, dark, 0, -0.025, -0.004, 0.054, 0.052, 0.079)
    orb(shoe, orange, 0, -0.06, -0.004, 0.055, 0.024, 0.079)
    const toe = put(shoe, new T.Group(), 0, -0.052, -0.062)
    orb(toe, dark, 0, 0.018, -0.057, 0.067, 0.042, 0.081)
    orb(toe, orange, 0, -0.012, -0.057, 0.069, 0.02, 0.081)
    orb(shoe, white, 0, -0.002, 0.003, 0.05, 0.047, 0.064)
    legs.push({ socket, thigh, knee, shin, shoe, toe })
  }
  const workspace = put(scene, new T.Group()),
    desk = put(workspace, new T.Group()),
    chair = put(workspace, new T.Group())
  const screens = []
  const walnut = mat(0xe3b881),
    ink = mat(0x193448),
    pad = mat(0x315769),
    rim = mat(0xdce8e6)
  const frame = { chair: put(chair, new T.Group()), desk: put(desk, new T.Group()) }
  const finishes = { ink, pad, teal, walnut }
  let fixtureSet = null
  box(desk, pad, 0.84, 0.006, 0.31, 0.017, 0.003, -0.478)
  box(desk, ink, 0.43, 0.022, 0.154, -0.069, 0.016, -0.505)
  for (let j = 0; j < 5; j++) {
    for (let i = 0; i < 14; i++) {
      if (j === 4 && i >= 3 && i < 10) continue
      box(
        desk,
        i === 13 && j === 2 ? orange : rim,
        0.024,
        0.009,
        0.021,
        -0.257 + i * 0.029,
        0.032,
        -0.559 + j * 0.027
      )
    }
  }
  box(desk, rim, 0.187, 0.009, 0.021, -0.084, 0.032, -0.451)
  const mouse = put(desk, new T.Group())
  orb(mouse, rim, 0, 0, 0, 0.037, 0.025, 0.06)
  box(mouse, ink, 0.009, 0.009, 0.03, 0, 0.023, -0.01)
  for (const portrait of [false, true]) {
    const w = portrait ? 0.329 : 0.598,
      h = portrait ? 0.552 : 0.351
    const m = put(desk, new T.Group(), portrait ? 0.367 : -0.148, 0, portrait ? -0.711 : -0.76)
    m.rotation.y = portrait ? -0.41 : 0.085
    box(m, ink, 0.215, 0.022, 0.142, 0, 0.011, 0)
    box(m, ink, 0.037, 0.303, 0.048, 0, 0.156, -0.019)
    box(m, ink, w + 0.024, h + 0.024, 0.035, 0, 0.405, 0)
    const map = surface(portrait ? 384 : 640, portrait ? 640 : 384, () => {})
    screens.push({ map, portrait })
    mesh(m, new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map }), 0, 0.405, 0.019)
  }
  const plant = put(desk, new T.Group(), -0.622, 0, -0.675)
  rod(plant, orange, 0.077, 0.055, 0, 0.071, 0).scale.y = 0.14
  orb(plant, ink, 0, 0.142, 0, 0.069, 0.009, 0.069)
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4
    const leaf = orb(
      plant,
      i % 2 ? mat(0x4b9961) : mat(0x83c66e),
      0.041 * Math.cos(a),
      0.207 + 0.012 * (i % 4),
      0.041 * Math.sin(a),
      0.026,
      0.104,
      0.02
    )
    leaf.rotation.z = -0.71 * Math.cos(a)
    leaf.rotation.x = 0.71 * Math.sin(a)
  }
  const bench = put(scene, new T.Group())
  box(bench, teal, 0.65, 0.082, 0.455, 0, 0.356, 0.076)
  for (let x of [-0.265, 0.265])
    for (let z of [-0.109, 0.252]) box(bench, dark, 0.046, 0.32, 0.047, x, 0.16, z)
  const tex = surface(128, 128, (g) => {
    let grad = g.createRadialGradient(64, 64, 0, 64, 64, 63)
    grad.addColorStop(0, '#071832af')
    grad.addColorStop(1, '#07183200')
    g.fillStyle = grad
    g.fillRect(0, 0, 128, 128)
  })
  const shadows = [0, 1, 2].map((i) => {
    const o = mesh(
      scene,
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
    )
    o.rotation.x = -pi / 2
    return o
  })
  const updateExtra = surfaces(scene)
  let lastTick = -1
  onLanguageChange(() => {
    lastTick = -1
  })
  function update(h, trace, p = h.pose) {
    const s = h.scale,
      bulk = Math.pow(h.cfg.weight / (72 * s * s), 0.18)
    locks.rotation.set(h.hair?.pitch || 0, h.hair?.twist || 0, h.hair?.roll || 0)
    body.position.copy(p.hip)
    body.quaternion.copy(p.body)
    hips.position.copy(p.hip)
    hips.quaternion.copy(p.pelvis)
    // Blend the jersey at the shared lumbar anchor instead of opening a gap.
    body.position
      .add(new T.Vector3(0, 0.112 * s, 0).applyQuaternion(p.pelvis))
      .sub(new T.Vector3(0, 0.112 * s, 0).applyQuaternion(p.body))
    hips.scale.set(s * bulk, s, s * bulk)
    const breath = h.breath || 0
    body.scale.set(s * bulk * (1 + 0.014 * breath), s * (1 + 0.009 * breath), s * bulk * (1 + 0.029 * breath))
    dress(h, p, s, bulk)
    updateExtra(h)
    if (p.head) {
      head.position
        .copy(p.head)
        .sub(body.position)
        .applyQuaternion(p.body.clone().invert())
        .divide(body.scale)
      head.quaternion.copy(p.body).invert().multiply(p.headQ)
    } else {
      head.position.set(0, 0.738, -0.014)
      head.quaternion.identity()
    }
    workspace.visible = !!h.office && !!h.rig.station
    if (workspace.visible) {
      const o = h.office
      if (lastTick !== Math.floor(h.t * 8)) {
        lastTick = Math.floor(h.t * 8)
        for (const a of screens) paintMonitor(a, trace)
      }
      const station = h.rig.station
      if (fixtureSet !== station.pieces) {
        fixtureSet = station.pieces
        for (const f of Object.values(frame)) {
          for (const b of f.children) b.geometry.dispose()
          f.clear()
        }
        for (const f of fixtureSet)
          box(frame[f.group], finishes[f.finish], f.w, f.h, f.d, f.x, f.y, f.z).rotation.x = f.tilt
      }
      for (const [name, group] of Object.entries({ desk, chair })) {
        const b = station.bodies[name]
        group.position.copy(b.position)
        group.quaternion.copy(b.quaternion)
        group.scale.setScalar(s)
      }
      mouse.position.set(0.257 + o.dx, 0.029, -0.505 + o.dz)
    }
    bench.visible = !h.office && h.sit > 0.12
    bench.position.set(h.x, 0, h.z)
    bench.scale.set(s, Math.min(1, h.sit * 3) * s, s)
    bench.quaternion.copy(p.yaw)
    if (h.rig.seat) {
      bench.position.copy(h.rig.seat.position)
      bench.position.y = h.floorY
      bench.quaternion.copy(h.rig.seat.quaternion)
    }
    for (let i = 0; i < 2; i++) {
      const a = p.arms[i],
        m = arms[i],
        leg = p.legs[i],
        v = legs[i]
      for (const part of [v.thigh, v.shin, m.upper, m.fore]) part.scale.x = part.scale.z = s * bulk
      // Omit the covered upper-leg layer under the seated drape.
      v.socket.visible = v.thigh.visible = v.knee.visible = !(h.cfg.robe && h.sit > 0.85 && !h.drop)
      v.socket.position.copy(leg.socket)
      v.socket.scale.setScalar(0.078 * s * bulk)
      v.knee.scale.setScalar(0.065 * s * bulk)
      m.shoulder.scale.setScalar(0.067 * s * bulk)
      m.elbow.scale.setScalar(0.049 * s * bulk)
      const sign = i ? 1 : -1
      m.fingers.rotation.z = -sign * (h.hands?.[i]?.knuckle || 0)
      m.tips.rotation.z = -sign * (h.hands?.[i]?.middle || 0)
      m.hand.scale.setScalar(s)
      v.shoe.scale.setScalar(s)
      m.shoulder.position.copy(a.shoulder)
      m.elbow.position.copy(a.elbow)
      join(m.upper, a.elbow, a.shoulder)
      join(m.fore, a.wrist, a.elbow)
      m.hand.position.copy(a.wrist)
      m.hand.quaternion.copy(a.handQ)
      join(v.thigh, leg.knee, leg.socket)
      const calfTop =
        h.cfg.robe && h.sit > 0.85 && !h.drop ? leg.knee.clone().lerp(leg.ankle, 0.41) : leg.knee
      join(v.shin, leg.ankle, calfTop)
      v.knee.position.copy(leg.knee)
      v.shoe.position.copy(leg.ankle)
      v.shoe.quaternion.copy(p.yaw)
      v.toe.rotation.x = h.rig.toeBend[i]
      if (leg.q) {
        v.shoe.quaternion.copy(leg.q)
      }
      shadows[i].position.copy(leg.ankle)
      shadows[i].position.y = elevation(leg.ankle.x, leg.ankle.z, leg.ankle.y) + 0.012
      shadows[i].scale.set(0.39, 0.49, 1)
      shadows[i].material.opacity = Math.max(0.12, 0.97 - leg.ankle.y * 2.5)
    }
    shadows[2].position.copy(p.hip)
    shadows[2].position.y = elevation(p.hip.x, p.hip.z, h.floorY) + 0.009
    shadows[2].scale.set(1.44 + p.fall, 1.15 + p.fall, 1)
    shadows[2].material.opacity = 0.48 + 0.38 * p.fall
  }
  return { grabs, update }
}
