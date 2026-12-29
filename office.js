// Desk geometry and motor goals share the same anthropometry. Measurements
// are in metres at 184 cm except the absolute five-centimetre seat offset.
export function dimensions(s) {
  const seat = 0.085 + 0.458 - 0.126 - 0.05 / s
  return { seat, hip: seat + 0.126, table: seat + 0.126 + 0.496 - 0.314 - 0.057 + 0.044 }
}
// Local boxes in the chair-seat / desktop frame. One source for drawing
// and collision, including all supports. Legs terminate at the floor.
export function furniture(o) {
  const pieces = []
  const add = (group, name, finish, w, h, d, x, y, z, tilt = 0) =>
    pieces.push({ group, name, finish, w, h, d, x, y, z, tilt })
  add('chair', 'seat', 'teal', 0.56, 0.065, 0.46, 0, -0.0325, 0.076)
  add('chair', 'back', 'teal', 0.49, 0.49, 0.069, 0, 0.31, 0.246, 0.14)
  const rest = o.table - o.seat
  for (const a of [-1, 1]) {
    for (const z of [-0.09, 0.235])
      add('chair', 'chairLeg', 'ink', 0.036, o.seat - 0.065, 0.036, 0.23 * a, -(o.seat + 0.065) / 2, z)
    add('chair', 'bracket', 'ink', 0.035, rest - 0.037, 0.035, a * 0.246, (rest - 0.037) / 2, 0.047)
    add('chair', 'armrest', 'pad', 0.094, 0.037, 0.286, a * 0.25, rest - 0.0185, -0.061)
  }
  add('desk', 'desktop', 'walnut', 1.58, 0.024, 0.72, 0, -0.012, -0.569)
  add('desk', 'crossbar', 'ink', 1.43, 0.042, 0.058, 0, -0.054, -0.839)
  for (const x of [-0.717, 0.717])
    for (const z of [-0.282, -0.856])
      add('desk', 'deskLeg', 'ink', 0.048, o.table - 0.024, 0.048, x, -(o.table + 0.024) / 2, z)
  return pieces
}
export function syncFurniture(r, p, C) {
  const h = r.h,
    o = h.office
  if (!o || h.sit <= 0.025) {
    if (r.station) {
      for (const b of Object.values(r.station.bodies)) {
        for (const mat of b.cushions) r.world.removeContactMaterial(mat)
        r.world.removeBody(b)
      }
      r.station = null
    }
    return
  }
  const s = h.scale
  if (!r.station) {
    const bodies = {},
      pieces = furniture(o)
    for (const name of ['chair', 'desk']) {
      const b = new C.Body({
        type: C.Body.KINEMATIC,
        mass: 0,
        material: new C.Material({ friction: 0.54, restitution: 0 }),
      })
      b.kind = name
      for (const f of pieces)
        if (f.group === name) {
          const shape = new C.Box(new C.Vec3((f.w * s) / 2, (f.h * s) / 2, (f.d * s) / 2))
          shape.furniture = f.name
          const q = new C.Quaternion()
          q.setFromEuler(f.tilt, 0, 0)
          b.addShape(shape, new C.Vec3(s * f.x, s * f.y, s * f.z), q)
        }
      b.quaternion.copy(p.yaw)
      bodies[name] = b
      r.world.addBody(b)
      // Finite cushioning for contact between a limb and the furniture.
      for (const limb of r.parts) {
        const pair = new C.ContactMaterial(limb.material, b.material, {
          friction: 0.4,
          restitution: 0,
          contactEquationStiffness: 44000,
          contactEquationRelaxation: 6,
          frictionEquationStiffness: 28000,
          frictionEquationRelaxation: 6,
        })
        r.world.addContactMaterial(pair)
        ;(b.cushions ??= []).push(pair)
      }
    }
    r.station = { bodies, pieces, x: h.x, z: h.z, y: h.floorY }
  }
  const station = r.station
  // Approach during the summon animation. Once seated, the furniture is
  // stationary in the world, including when a loss of support is requested.
  for (const [name, b] of Object.entries(station.bodies)) {
    if (h.drop) {
      b.velocity.setZero()
      continue
    }
    const chair = name === 'chair'
    const u = Math.min(1, Math.max(0, (h.sit - (chair ? 0.25 : 0.54)) / (chair ? 0.52 : 0.4)))
    const retreat = (1 - u * u * (3 - 2 * u)) * (chair ? 0.44 : -0.44)
    const v = b.quaternion.vmult(new C.Vec3(0, s * o[chair ? 'seat' : 'table'], s * retreat))
    v.x += station.x
    v.y += station.y
    v.z += station.z
    if (!b.placed) {
      b.position.copy(v)
      b.aabbNeedsUpdate = true
      b.placed = true
    }
    v.vsub(b.position, b.velocity)
    b.velocity.scale(100, b.velocity)
  }
}
export function startOffice(h) {
  const o = (h.office = {
    ...dimensions(h.scale),
    seed: h.seed,
    clock: 0,
    until: 0,
    task: 0,
    lookX: 0,
    lookY: 0,
    keys: 0,
    mouse: 0,
    dx: 0,
    dz: 0,
    tapL: 0,
    tapR: 0,
    open: 0,
  })
  return o
}
export function work(h) {
  const o = h.office
  if (!o || h.sit < 0.95) return
  const random = () => (o.seed = (Math.imul(o.seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const t = (o.clock += 0.01)
  if (t >= o.until) {
    let next = Math.floor(random() * 4)
    if (next >= o.task) next++
    o.task = next
    o.since = t
    o.until = t + 2.4 + random() * 3.7
    o.label = ['横屏阅读', '敲键盘', '移动鼠标', '竖屏阅读', '低头查看'][next]
  }
  const soft = (k, x, s = 0.052) => (o[k] += (x - o[k]) * s)
  soft('lookX', [0.18, 0.08, -0.14, -0.54, 0.11][o.task])
  soft('lookY', [0.008, -0.23, -0.09, 0.11, -0.49][o.task] + 0.026 * Math.sin(t * 1.65))
  soft('keys', +(o.task === 1), 0.094)
  soft('mouse', +(o.task === 2))
  const burst = Math.min(1, Math.max(0, 1.2 + 1.8 * Math.sin(t * 3.7)))
  o.tapL = 0.009 * burst * o.keys * Math.sin(t * 26)
  o.tapR = 0.009 * burst * o.keys * Math.sin(t * 29 + 0.7)
  o.dx = 0.032 * o.mouse * Math.sin(t * 3.1)
  o.dz = 0.017 * o.mouse * Math.cos(t * 4.8)
  o.open = 0.058 * Math.sin(4 * Math.PI * t) * Math.min(1, t / 0.44)
}
