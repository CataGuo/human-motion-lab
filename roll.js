import { Vector3 as V, Quaternion as Q, Euler } from 'three'
import { beginRise } from './rise.js'
const clip = (v, a, b) => Math.max(a, Math.min(b, v))
export function askRoll(h) {
  if (h.jumpT >= 0 || h.sit > 0.02 || h.goalSit || h.drop || h.roll) return
  h.roll = {
    time: 0,
    prev: 0,
    angle: 0,
    max: 0,
    contacts: new Set(),
    axis: new V(1, 0, 0).applyQuaternion(h.pose.yaw),
  }
  h.gesture = ''
  h.drag = null
  h.goalCrouch = true
}
export function gather(h) {
  const r = h.roll
  r.time += 0.01
  if (h.rig.supported && (h.crouch > 0.57 || r.time > 0.6)) {
    h.rig.release('roll')
    h.rig.active = false
    r.phase = 'tuck'
    h.rig.skid = null
    h.rig.rescue = null
  }
}
// Reduced contact wrench. The floor supplies the moment while the feet
// push. With no external support only internal, paired torques remain.
export function rolling(rig) {
  const h = rig.h,
    r = h.roll
  const root = rig.pelvis
  const mass = h.cfg.weight
  const forward = new V(0, 0, -1).applyQuaternion(h.pose.yaw)
  let palmGrip = 0,
    armOrBack = 0,
    shoes = 0
  for (const c of rig.world.contacts) {
    if (!!c.bi.key === !!c.bj.key || Math.abs(c.ni.y) < 0.45) continue
    const name = c.bi.key || c.bj.key
    r.contacts.add(name)
    if (name.startsWith('hand') && c.multiplier > 0) {
      // An edge can still transmit skin friction during a roll.
      const patch = rig.palms.patches.find((p) => p.normal === c)
      if (patch) palmGrip = Math.max(palmGrip, patch.friction)
    }
    if (name.startsWith('fore') || name.startsWith('upper') || name === 'torso') armOrBack++
    if (name.startsWith('shoe')) shoes++
  }
  const power = Math.min(2.2, h.drive.budget)
  const assist = (shoes || armOrBack || palmGrip) && r.angle < 3.63 && rig.age < 0.98
  const speed = rig.body.angularVelocity.dot(r.axis)
  // Faster travel calls for more angular speed while the body is tucked.
  // Apply torque only through the supporting contacts, never set spin.
  const rollingRate = h.v / (0.46 * h.scale)
  const want = Math.min(
    13,
    Math.hypot(9.4 + 0.65 * h.drive.control, rollingRate) + 2.5 / (1 + rollingRate ** 2)
  )
  const grip = rig.off ? 0 : Math.min(1, Math.max(shoes || armOrBack ? rig.traction : 0, palmGrip) / 0.81)
  if (assist) {
    const moment = clip((want + speed) * 120, 0, 680 * power) * grip
    const drive = clip((4.6 - root.velocity.dot(forward)) * mass * 3, 0, mass * 8 * power) * grip
    const center = new V()
    for (const b of rig.parts) center.addScaledVector(b.position, b.mass / mass)
    let inertia = 0
    for (const b of rig.parts) {
      const d = new V().copy(b.position).sub(center)
      inertia += b.mass * (d.lengthSq() - d.dot(r.axis) ** 2)
    }
    for (const b of rig.parts) {
      b.force.x += (drive * forward.x * b.mass) / mass
      b.force.z += (drive * forward.z * b.mass) / mass
      const tangent = new V().copy(b.position).sub(center).cross(r.axis)
      b.force.addScaledVector((moment * b.mass) / Math.max(0.1, inertia), tangent, b.force)
    }
  }
  for (const j of rig.joints) {
    const { a, b, type } = j
    const open = clip((r.angle - 3.9) / 1.4, 0, 1)
    const goals = {
      hip: [2.02 - 0.55 * open, 0, 0.14 * j.side],
      knee: [-2.25 + 0.32 * open, 0, 0],
      waist: [-0.68 + 0.3 * open, 0, 0],
      neck: [-0.62, 0, 0],
      elbow: [0.86, 0, 0],
      shoulder: [1.5 - 0.77 * open, 0, 0.14 * j.side],
      ankle: [0.27, 0, 0],
      wrist: [-0.16, 0, 0],
    }
    const q = new Q()
      .copy(a.quaternion)
      .multiply(new Q().setFromEuler(new Euler(...goals[type])))
      .multiply(new Q().copy(b.quaternion).invert())
    const acc = new V(q.x, q.y, q.z)
      .multiplyScalar(2 * Math.sign(q.w) * 395)
      .addScaledVector(new V().copy(b.angularVelocity).sub(a.angularVelocity), -18)
      .clampLength(0, 500 * power)
    const local = b.vectorToLocalFrame(acc)
    local.vmul(b.inertia, local)
    const tau = b.vectorToWorldFrame(local)
    b.torque.vadd(tau, b.torque)
    a.torque.vsub(tau, a.torque)
  }
}
export function checkRoll(h) {
  const r = h.roll,
    b = h.rig.body
  const up = new V(0, 1, 0).applyQuaternion(b.quaternion)
  const theta = Math.atan2(up.dot(new V(0, 0, -1).applyQuaternion(h.pose.yaw)), up.y)
  r.angle += Math.atan2(Math.sin(theta - r.prev), Math.cos(theta - r.prev))
  r.prev = theta
  r.max = Math.max(r.max, r.angle)
  h.event = '收颏抱膝 · 前滚 ' + Math.round((r.angle * 180) / Math.PI) + '°'
  // Let the back roll transfer momentum to the pelvis before requesting
  // a squat. A projected trunk angle alone doesn't mean the feet are down.
  if (r.angle > 4.7 && !r.outAt) r.outAt = h.t
  const contact = h.rig.lastFeet.some((f) => f > 0.05)
  const passed = r.outAt && ((contact && h.t - r.outAt > 0.055) || h.t - r.outAt > 0.27)
  if (passed || h.rig.age > 2.15) {
    const complete = r.max > 4.6
    h.lastRoll = { complete, angle: r.max, contacts: [...r.contacts] }
    h.roll = null
    if (complete) beginRise(h, false, false, true)
    else h.event = '翻滚未完成 · G 起身'
  }
}
