import { Vector3 as V, Quaternion as Q } from 'three'
import { available } from './muscles.js'
import { ground } from './land.js'

const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))
const vec = (b) => new V().copy(b)
const axes = ['x', 'y', 'z']

// Torques act across a joint, subject to its current directional capacity.
// Limit damping against the effective rotational inertia over a 5 ms step.
function motor(r, j, request, drag, effort) {
  const { a, b } = j
  const qa = new Q().copy(a.quaternion)
  const spin = vec(b.angularVelocity).sub(a.angularVelocity).applyQuaternion(qa.clone().invert())
  const out = new V()
  for (const [i, k] of axes.entries()) {
    const loss = Math.min(drag, 0.6 / (0.005 * (a.invInertia[k] + b.invInertia[k])))
    const tau = request[k] - loss * spin[k]
    const cap = available(j, i, tau, j.actual[k], spin[k], Math.min(2.5, r.h.power)) * effort
    out[k] = clamp(tau, -cap, cap)
  }
  j.active.copy(out)
  out.applyQuaternion(qa)
  b.torque.vadd(out, b.torque)
  a.torque.vsub(out, a.torque)
}

export function makeResponse() {
  return {
    load: [0, 0],
    fore: [0, 0],
    bent: [0, 0],
    foreImpulse: 0,
    impulse: 0,
    held: 0,
    stage: 'reach',
    adjusted: 0,
    core: 0,
    lower: 0,
  }
}

export function guarding(r) {
  return r.h.drop && r.active && !r.rising && !r.h.roll && !r.h.reference.fallen && r.kind !== 'roll'
}

// Shoulder-to-hand compression transfers the ground reaction back to the
// trunk. The hand can still slip, buckle or leave the floor.
export function protect(r) {
  const a = r.response
  const effort = clamp((r.age - 0.08) / 0.12)
  if (!effort || !r.guardDir) return
  const q = new Q().copy(r.body.quaternion)
  const direction = r.guardDir
  const strength = clamp(r.h.drive.budget, 0.1, 2.5)
  const floor = ground(r.head.position.x, r.head.position.z, r.c, r.h.floorY)
  const danger = clamp(
    1 - (r.head.position.y - 0.123 * r.s - floor + 0.15 * Math.min(0, r.head.velocity.y)) / (0.68 * r.s)
  )
  const neck = r.chain.head
  const away = vec(r.head.position)
    .sub(r.body.position)
    .normalize()
    .cross(new V(0, 1, 0))
    .applyQuaternion(q.clone().invert())
  motor(r, neck, away.multiplyScalar(12 * danger), 1.2, effort * danger)
  for (let i = 0; i < 2; i++) {
    const arm = r.chain['upper' + i],
      elbow = r.chain['fore' + i],
      wrist = r.chain['hand' + i]
    const hand = wrist.b
    const shoulder = vec(arm.base).applyQuaternion(q).add(r.body.position)
    const pos = vec(hand.position)
    const delta = pos.clone().sub(shoulder)
    const axis = delta.clone().normalize()
    const target = shoulder.clone().addScaledVector(direction, 0.24 * r.s)
    target.y = Math.max(ground(target.x, target.z, r.c, r.h.floorY) + 0.048 * r.s, shoulder.y - 0.62 * r.s)
    const load = a.load[i],
      foreLoad = a.fore[i]
    const relative = vec(hand.velocity).sub(r.body.velocity)
    const reach = target.sub(pos).multiplyScalar(670).addScaledVector(relative, -28)
    reach.clampLength(0, 145 * strength).multiplyScalar((1 - load) * effort)
    r.palms.yieldToSupport(hand, reach)
    hand.force.vadd(reach, hand.force)
    r.body.force.vsub(reach, r.body.force)
    const compression = clamp(0.65 * r.s - delta.length(), 0, 0.28)
    const speed = relative.dot(axis)
    const thrust = clamp(185 + 2400 * compression - 105 * speed, 0, 480 * strength) * load * effort
    const push = axis.multiplyScalar(thrust)
    hand.force.vadd(push, hand.force)
    r.body.force.vsub(push, r.body.force)
    const x = elbow.actual.x
    const angle = 0.21 + 0.14 * load + 1.16 * a.bent[i] + 0.96 * foreLoad
    // Once the forearm bears load, transfer it through the upper arm.
    const upperAxis = vec(elbow.b.position).sub(shoulder).normalize()
    const support = upperAxis.multiplyScalar(
      foreLoad * effort * clamp(195 + 120 * danger - 80 * r.body.velocity.y, 0, 390 * strength)
    )
    elbow.b.force.vadd(support, elbow.b.force)
    r.body.force.vsub(support, r.body.force)
    const side = i ? 1 : -1
    motor(
      r,
      elbow,
      new V(83 * (angle - x), 29 * (side * 1.5 - elbow.actual.y), -16 * elbow.actual.z),
      3.5,
      effort
    )
    alignPalm(r, i, effort)
    const along = vec(arm.b.position).sub(shoulder).normalize()
    const aim = pos.sub(shoulder).normalize()
    motor(r, arm, along.cross(aim).multiplyScalar(48).applyQuaternion(q.clone().invert()), 2.1, effort)
  }
}

// Aim the palm before impact, then counter the wrist moment from the
// loaded pads. Cap the active torque and apply the reaction to the forearm.
export function alignPalm(r, i, effort) {
  const wrist = r.chain['hand' + i],
    hand = wrist.b,
    side = i ? 1 : -1
  const elbow = r.chain['fore' + i]
  const foreQ = new Q().copy(wrist.a.quaternion)
  const normal = new V(0, 1, 0)
  // The wrist extends about local Z. Rotate the forearm first so this
  // hinge can bring the heel and metacarpal pads onto the same plane.
  const up = normal.applyQuaternion(foreQ.invert())
  const extension = Math.atan2(r.rising ? Math.max(0, up.y) : up.y, side * up.x)
  const deviation = Math.asin(clamp(up.z, -1, 1))
  const local = new V(
    -20 * wrist.actual.x,
    -side * 10 * deviation - 15 * wrist.actual.y,
    23 * (side * clamp(extension + 0.08, -0.95, 1.46) - wrist.actual.z)
  )
  if (r.rising || r.response.catch)
    motor(r, elbow, new V(0, 34 * (side * 1.48 - elbow.actual.y), 0), 0.6, effort)
  motor(r, wrist, local, 0.16, effort)
  if (r.rising) {
    const target = r.rising.press?.[i] || 0
    const press = effort * target * clamp(115 + 25 * hand.velocity.y, 0, 175 * r.h.drive.budget)
    hand.force.y -= press
    r.body.force.y += press
  }
}
export function observeBrace(r) {
  const a = r.response
  const weight = r.c.weight * 9.81
  const hands = [0, 0],
    fore = [0, 0]
  let lower = 0,
    core = 0
  for (const c of r.world.contacts) {
    if (!!c.bi.key === !!c.bj.key) continue
    const part = c.bi.key ? c.bi : c.bj
    const f = c.multiplier * c.ni.y * (part === c.bi ? -1 : 1)
    if (f <= 0) continue
    if (part.key.startsWith('hand') && r.palms.supports(c)) hands[+part.key.at(-1)] += f
    if (part.key.startsWith('fore')) fore[+part.key.at(-1)] += f
    if (/^(shoe|shin)/.test(part.key)) lower += f
    if (/^(head|torso|pelvis)/.test(part.key)) core += f
  }
  for (let i = 0; i < 2; i++) {
    a.foreImpulse += fore[i] * 0.005
    const foreLoad = clamp(fore[i] / (0.13 * weight))
    a.fore[i] += (foreLoad - a.fore[i]) * (foreLoad > a.fore[i] ? 0.72 : 0.075)
    const overload = clamp(hands[i] / (260 * Math.max(0.2, r.h.power)) - 0.55)
    a.bent[i] += (overload - a.bent[i]) * (overload > a.bent[i] ? 0.25 : 0.024)
    const target = clamp(hands[i] / (0.14 * weight))
    a.load[i] += (target - a.load[i]) * (target > a.load[i] ? 0.72 : 0.08)
  }
  a.impulse += (hands[0] + hands[1]) * 0.005
  a.core = core
  a.lower = lower
  a.stage = a.catch
    ? 'transfer'
    : Math.max(...a.fore) > 0.12
      ? 'forearm'
      : Math.max(...a.load) > 0.12
        ? 'brace'
        : 'reach'
}

// A catch is possible only after useful upward hand impulse, low slip,
// lower-limb support and a reduction in the torso's downward speed.
export function tryCatch(r) {
  const a = r.response,
    h = r.h
  if (!guarding(r) || r.age < (a.retryAfter || 0) || a.catch || r.sitting || r.off || r.pending) return
  const weight = h.cfg.weight * 9.81
  const load = r.palms.hands.reduce((n, hand) => n + hand.purchase, 0)
  const eligible =
    load > weight * 0.0008 &&
    a.lower > weight * 0.035 &&
    a.core < weight * 0.05 &&
    r.body.velocity.y > -1.65 &&
    Math.hypot(r.body.velocity.x, r.body.velocity.z) < 2.6 &&
    r.head.position.y - h.floorY > 0.48 * r.s &&
    h.drive.budget > 0.6
  a.held = clamp(a.held + (eligible ? 0.01 : -0.015), 0, 0.12)
  if (a.held < 0.05 || a.impulse < weight * 0.022) return
  const from = {}
  const com = new V()
  for (const b of r.parts) {
    from[b.key] = { pos: vec(b.position), q: new Q().copy(b.quaternion) }
    com.addScaledVector(b.position, b.mass / h.cfg.weight)
  }
  const f = new V(0, 0, -1).applyQuaternion(h.pose.yaw)
  const projected = vec(r.pelvis.position).lerp(com, 0.68)
  projected.addScaledVector(f, 0.12 * r.s)
  const base = ground(projected.x, projected.z, r.c, h.floorY)
  if (Math.abs(base - h.floorY) > 0.25 * r.s) return
  a.catch = { from, base, time: 0, stance: 0, lost: 0, stable: 0, extend: 0 }
  r.state = from
  r.calm = 0
  a.stage = 'transfer'
  h.x = projected.x
  h.z = projected.z
  h.floorY = h.baseY = base
  h.drive.air = h.drive.landed = false
  h.drive.lift = h.drive.tuck = h.drive.bank = h.drive.bankRate = 0
  h.drive.recover = h.drive.unstable = null
  h.drive.inputs = []
  h.drive.sag = h.drive.load = h.drive.turnDebt = 0
  h.jumpT = -1
  h.blend = h.crouch = h.turn = h.v = h.vx = h.vz = h.startLean = 0
  h.wave = h.scratch = h.manual = 0
  h.goalCrouch = h.goalSit = h.goalBounce = false
  h.gesture = ''
  h.pivot = h.finish = null
}

export function catchTarget(r, cmd) {
  const a = r.response,
    c = a.catch,
    h = r.h
  const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))
  const weight = h.cfg.weight * 9.81
  const feet = clamp((r.lastFeet[0] + r.lastFeet[1]) / (0.002 * weight))
  c.time += 0.01
  c.stance = clamp(c.stance + (feet > 0.1 ? 0.01 : -0.007), 0, 0.12)
  const hands = r.palms.hands.reduce((n, e) => n + e.purchase, 0)
  const supported = feet > 0.1 || hands > 0.0005 * weight || a.lower > weight * 0.06
  c.lost = supported ? 0 : c.lost + 0.01
  if (h.reference.fallen || c.lost > 0.22 || c.time > 2.4 || a.core > weight * 0.25) {
    a.catch = null
    a.held = 0
    a.impulse = 0
    a.retryAfter = r.age + 0.25
    return null
  }
  const speed = clamp(Math.sqrt(h.drive.budget), 0.65, 1.45)
  const gather = smooth((c.time * speed) / 0.48)
  const grip = clamp(r.traction / 0.62)
  c.extend = clamp(c.extend + 0.01 * speed * 1.6 * smooth(c.stance / 0.08) * grip * gather)
  h.crouch = 0.76 * (1 - smooth(c.extend))
  const targets = cmd(h.skeleton(), r.s)
  for (const [key, b] of Object.entries(targets)) {
    const prev = c.from[key]
    const arm = /^(hand|fore|upper)/.test(key)
    const k = arm
      ? smooth((c.time * speed - 0.08) / 0.65) *
        (0.4 + 0.6 * smooth(Math.max(c.stance / 0.06, c.extend / 0.35)))
      : gather
    b.pos.lerp(prev.pos, 1 - k)
    b.q.slerp(prev.q, 1 - k)
  }
  return targets
}

// Bound the net effect of the existing pose servos by available support.
// The solver still handles all contacts. No external lift in free flight.
export function limitCatch(r) {
  const h = r.h,
    m = h.cfg.weight
  const total = new V()
  for (const b of r.parts) total.add(b.force)
  const supported = r.isSupported && (r.response.lower > 0 || r.response.load.some((f) => f > 0.1))
  const grip = clamp(Math.max(r.palms.grip, r.traction), 0, 1.5)
  const max = supported ? m * 9.81 * Math.min(1.55, h.drive.budget * 1.45) : 0
  const goal = total.clone()
  goal.y = 0
  goal.clampLength(0, max * grip)
  // Reduce vertical drive as the legs straighten to avoid a rebound.
  const extension = r.response.catch.extend
  const vy = r.parts.reduce((v, b) => v + (b.mass * b.velocity.y) / m, 0)
  const brake = clamp((extension - 0.45) / 0.5) * Math.max(0, vy) * m * 16
  goal.y = clamp(total.y - brake, -max * 0.5, max)
  total.sub(goal)
  for (const b of r.parts) b.force.addScaledVector(-b.mass / m, total, b.force)
}

export function finishCatch(r) {
  const a = r.response,
    h = r.h,
    c = a.catch
  const p = r.pelvis
  const stable =
    c.extend > 0.92 &&
    p.position.y - c.base > 0.8 * r.s &&
    r.head.position.y - c.base > 1.43 * r.s &&
    h.reference.tilt < 24 &&
    r.lastFeet.some((v) => v > 0.05) &&
    p.velocity.length() < 0.65 &&
    !h.reference.fallen
  c.stable = stable ? c.stable + 0.01 : Math.max(0, c.stable - 0.02)
  if (!stable || c.stable < 0.06) return
  a.catch = null
  a.stage = 'saved'
  h.drop = null
  h.crouch = 0
  r.active = true
  r.tripLeg = null
  r.skid = r.rescue = null
  r.age = r.stress = r.brace = 0
  r.flight = [0, 0]
  r.stepping = [0, 0]
  r.supported = true
  r.recovered++
  r.moveLabel = '手撑自救成功'
  r.until = h.t + 2
  r.cool = h.t + 0.7
}

// Low passive effort defines a region, not a target joint configuration.
// Use elastic terms only: velocity-dependent damping is not discomfort.
const band = { waist: 10, neck: 6, hip: 12, knee: 11, shoulder: 7, elbow: 9, wrist: 6, ankle: 8 }
export function strain(j) {
  const limit = band[j.type]
  const demand = new V()
  for (const k of axes) {
    const v = j.elastic[k]
    demand[k] = Math.sign(v) * Math.max(0, Math.abs(v) - limit)
  }
  return demand
}

export function discomfort(r) {
  return r.joints.reduce((sum, j) => sum + Math.log1p(strain(j).length() / band[j.type]), 0)
}

// Use force on nonadjacent segments and the space below the trunk.
// Position-based separation can remove overlaps before contact forces
// are reported, so also test a low hand under a loaded body segment.
export function pressure(r) {
  const target = new Map()
  const weight = r.c.weight * 9.81
  function add(limb, other, value) {
    if (value <= 0) return
    const prior = target.get(limb)
    if (!prior || value > prior.value) target.set(limb, { other, value })
  }
  for (const c of r.world.contacts) {
    if (!c.bi.key || !c.bj.key) continue
    const load = clamp((c.multiplier / weight - 0.035) / 0.2)
    const first = c.bi.mass < c.bj.mass ? c.bi : c.bj
    add(first, first === c.bi ? c.bj : c.bi, load)
  }
  for (const key of ['hand0', 'hand1', 'fore0', 'fore1']) {
    const b = r.b[key],
      p = b.position
    const y = p.y - ground(p.x, p.z, r.c, r.h.floorY)
    if (y > 0.15 * r.s) continue
    for (const other of [r.body, r.pelvis, r.head]) {
      const q = other.position
      if (q.y < p.y || q.y - p.y > 0.32 * r.s) continue
      const gap = Math.hypot(p.x - q.x, p.z - q.z) / r.s
      const depth = clamp((0.24 - gap) / 0.13) * clamp((0.15 - y / r.s) / 0.075)
      add(b, other, depth)
    }
  }
  return target
}

export function prepareRest(r) {
  const h = r.h,
    a = r.response
  if (!a || !h.drop) return
  const enabled =
    !!r.c.awake && r.kind !== 'limp' && r.kind !== 'roll' && h.reference.fallen && !r.rising && !r.pending
  if (!enabled) {
    if (a.enabled && r.resting) h.event = '重力与接触响应'
    a.adjusting = false
    a.enabled = false
    return
  }
  if (!a.enabled) {
    a.enabled = true
    a.adjusted = 0
    a.quiet = 0
    if (r.resting) {
      for (const b of r.parts) b.wakeUp()
      r.calm = 0
      r.resting = false
    }
  }
  const speed = r.body.velocity.length()
  // Wait out the initial impact and avoid fighting the slide. Stop after
  // sustained relief or a bounded attempt when contact blocks movement.
  if (a.adjusted >= 3.2 || a.quiet > 0.38 || r.resting) {
    a.adjusting = false
    return
  }
  a.adjusting = speed < 1.3 && Math.abs(r.body.velocity.y) < 0.85 && r.age > 0.55
  if (!a.adjusting) return
  a.adjusted += 0.01
  a.pressure = pressure(r)
  a.strain = discomfort(r)
  a.quiet = a.strain < 0.32 && !a.pressure.size ? a.quiet + 0.01 : 0
  a.effort = clamp(a.adjusted / 0.24) * clamp((3.2 - a.adjusted) / 0.55)
}

export function relieve(r) {
  const a = r.response
  const gain = a.effort
  for (const j of r.joints) {
    const stress = strain(j)
    if (stress.lengthSq() < 1e-5) continue
    const torque = stress.multiplyScalar(0.38).clampLength(0, 9)
    motor(r, j, torque, 1.1, 0.22 * gain)
  }
  for (const [limb, { other, value }] of a.pressure) {
    const lateral = vec(limb.position).sub(other.position)
    lateral.y = 0
    const sign = limb.key.endsWith('0') ? -1 : 1
    const side = vec(r.b.upper1.position).sub(r.b.upper0.position)
    side.y = 0
    const trapped = /^(hand|fore)/.test(limb.key) && /^(head|torso|pelvis)/.test(other.key)
    if (trapped) lateral.addScaledVector(side.normalize(), sign * 0.12 * r.s)
    const effort = gain * Math.sqrt(value) * clamp(r.h.drive.budget, 0.2, 1.5)
    const force = lateral.normalize().multiplyScalar((trapped ? 95 : 16) * effort)
    // Transfer some load off a trapped arm as it draws out sideways.
    if (trapped && limb.position.y < other.position.y) {
      // Prop the loaded segment against the opposite hip or shoulder,
      // so the attempt to roll away does not press the trapped hand down.
      const prop = other === r.pelvis ? r.body : r.pelvis
      const lift = clamp(other.mass * 9.81 * 1.65, 0, 165) * effort
      other.force.y += lift
      prop.force.y -= lift
      const arm = r.b['upper' + limb.key.at(-1)]
      arm.force.addScaledVector(0.46, force, arm.force)
      other.force.addScaledVector(-0.46, force, other.force)
    }
    limb.force.vadd(force, limb.force)
    other.force.vsub(force, other.force)
  }
}
