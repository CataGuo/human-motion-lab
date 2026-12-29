import { top, helix } from './campus.js'
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const R = 3.25,
  tau = 2 * Math.PI,
  grade = top / (tau * R)
export function advanceChute(h) {
  const r = h.rig
  if (!h.chute) {
    if (
      h.floorY < top - 0.22 ||
      h.z < 16.04 ||
      h.z > 16.98 ||
      Math.abs(h.x - 9.75) > 0.83 ||
      h.vz <= 0.05 ||
      h.jumpT >= 0 ||
      h.goalSit
    )
      return false
    const point = helix(h.x, h.z, top)
    if (!point) return false
    h.chute = { angle: point.a, radius: point.r, v: h.vz, seat: 0 }
    h.goalCrouch = false
    h.gesture = ''
    h.pivot = null
    h.drive.inputs = []
  }
  const c = h.chute
  // One generalized coordinate for sliding along the rail. Normal support
  // redirects the velocity. Entry energy, gravity, friction and drag set speed.
  const mu = r.off ? 0 : 0.045 * h.cfg.skin
  const a = (9.81 * (grade - mu)) / (1 + grade * grade) - 0.018 * c.v * c.v
  c.v = Math.max(0, c.v + 0.01 * a)
  c.seat = Math.min(1, c.seat + 0.01 / 0.78)
  h.blend = Math.max(0, h.blend - 0.025)
  h.phase += 0.01 * h.hz * h.blend
  c.angle += (0.01 * c.v) / c.radius
  if (c.angle >= tau) {
    h.lastSlide = { speed: c.v, angle: c.angle }
    h.vx = 0
    h.vz = c.v
    h.chute = null
    h.exitSeat = c.seat
    h.floorY = h.baseY = 0
    h.drive.inputs = []
    h.turn = 0
    h.drive.bankRate = 0
    r.traction = 0.81
    r.cool = h.t + 0.65
    return false
  }
  h.x = 13 - c.radius * Math.cos(c.angle)
  h.z = 16 + c.radius * Math.sin(c.angle)
  h.floorY = h.baseY = top * (1 - c.angle / tau)
  h.v = c.v
  h.vx = h.v * Math.sin(c.angle)
  h.vz = h.v * Math.cos(c.angle)
  h.yaw = Math.PI + c.angle
  h.turn = c.v / c.radius
  h.drive.bank *= 0.93
  h.drive.force = 0
  h.drive.load = 0
  h.drive.clock += 0.01
  return true
}
