import { Vector3 as V, Quaternion as Q, Euler } from 'three'
import { ground } from './land.js'
const clip = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
// Ellipsoidal reach and force envelopes in the pelvis frame. Coefficients
// describe this simulated runner only. Direction is continuous on the circle.
export function envelope(angle) {
  const x = Math.sin(angle),
    z = Math.cos(angle),
    rear = Math.max(0, -z)
  const radius = (side, back) => 1 / Math.hypot(x / side, z / (z < 0 ? back : 1))
  return {
    reach: radius(0.66, 0.74),
    force: radius(0.62, 0.7),
    extra: 0.085 * x * x + 0.061 * rear * rear,
    forward: Math.max(0, z) ** 2,
  }
}
export function plan(c, level = c.intensity, angle = 0) {
  const u = Math.min(1, level / 100),
    boost = Math.max(0, level / 100 - 1)
  const s = Math.sqrt(c.height / 180),
    power = (c.strength * 72) / c.weight
  const a = envelope(angle),
    run = c.runMode
  const elastic = (Math.max(0, Math.log(power)) * u) / Math.log(14)
  const freq = clip(
    ((run ? 1.78 + 2.27 * u : 0.91 + 1.65 * u) * Math.pow(power, 0.083) * (1 + 0.1 * boost)) / s,
    0.59,
    run ? 4.74 : 2.92
  )
  const reach = s * s * a.reach * (run ? 0.55 + 0.36 * u + 0.075 * elastic : 0.69 + 0.29 * u)
  // With increasing push-off work, contact occupies less of each cycle.
  // Horizontal distance per landing = stance excursion / (2*duty).
  const duty = run
    ? clip(
        (0.486 - 0.217 * u) / (1 + elastic * (0.44 + 1.2 * a.forward) + 0.42 * boost) + a.extra,
        0.082,
        0.49
      )
    : 0.665 - 0.095 * u + 0.49 * a.extra
  const push =
    Math.pow(power, run ? 0.165 + 0.23 * u : 0.165) *
    (run ? 0.76 + 0.85 * u : 0.28 + 0.59 * u) *
    (1 + 0.21 * boost) *
    a.force
  const length = Math.min(push * s * s, reach / (2 * duty))
  return { freq, duty, reach, length, speed: freq * length, force: a.force }
}
export function gaze(h, p) {
  const d = h.drive,
    rig = h.rig
  const v = rig ? rig.body.velocity : new V()
  const landingTime = clip(
    (v.y + Math.sqrt(v.y * v.y + 2 * 9.81 * Math.max(0.02, p.hip.y - ground(p.hip.x, p.hip.z, h.cfg)))) /
      9.81,
    0.08,
    0.95
  )
  const velocity = new V(v.x, 0, v.z)
  const head = p.hip.clone().add(new V(0, 0.717 * h.scale, 0).applyQuaternion(p.body))
  const forward = new V(0, 0, -1).applyQuaternion(p.yaw)
  const air = clip(
    Math.max(0, d.lift) * 5 + Math.abs(v.y) * 0.23 + Math.max(0, 1 - (rig?.supported ? 1 : 0)) * 0.12
  )
  const focus = clip(air + Math.max(0, -v.y - 0.55) * 0.35)
  const point = p.hip.clone().addScaledVector(forward, 2.9).addScaledVector(velocity, 0.47)
  point.y = head.y - 0.25
  const landing = p.hip.clone().addScaledVector(velocity, landingTime).addScaledVector(forward, 0.27)
  landing.y = ground(landing.x, landing.z, h.cfg)
  const dir = point.lerp(landing, focus).sub(head).normalize().applyQuaternion(p.yaw.clone().invert())
  const target = clip(Math.atan2(-dir.x, -dir.z) + h.turn * 0.145, -0.84, 0.84)
  const pitch = clip(Math.asin(dir.y), -0.76, 0.32)
  h.neckYaw += (target - h.neckYaw) * 0.15
  h.neckPitch += (pitch - h.neckPitch) * 0.14
  const absolute = p.yaw.clone().multiply(new Q().setFromEuler(new Euler(h.neckPitch, h.neckYaw, 0, 'YXZ')))
  const rel = p.body.clone().invert().multiply(absolute)
  const rotation = new Euler().setFromQuaternion(rel, 'XZY')
  rotation.x = clip(rotation.x, -0.58, 0.54)
  rotation.y = clip(rotation.y, -0.9, 0.9)
  return p.body.clone().multiply(new Q().setFromEuler(rotation))
}
