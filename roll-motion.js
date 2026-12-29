import { Vector3 as V } from 'three'
import { plan } from './step-control.js'
import { gait } from './muscles.js'
import { elevation } from './terrain.js'

export function centerVelocity(rig) {
  const speed = new V()
  for (const b of rig.parts) speed.addScaledVector(b.velocity, b.mass / rig.c.weight)
  return speed
}

// The same delayed command stream runs throughout a roll. Steering is
// expressed in world coordinates, while the body keeps its rolling axis.
export function rollInput(h, pace, heading) {
  const d = h.drive
  const [level, bearing, face] = d.delayedIntent(h, pace, heading)
  d.control = Math.min(1.65, Math.max(0.19, (h.effort / 60) ** 0.83))
  d.budget = (h.power * 72) / h.cfg.weight
  const schedule = plan({ ...h.cfg, strength: h.power }, h.effort, bearing - face)
  d.schedule = schedule
  d.command = level * schedule.speed
  const v = centerVelocity(h.rig)
  h.vx = v.x
  h.vz = v.z
  h.v = Math.hypot(v.x, v.z)
  const up = h.rig.rising
  if (!up?.rollExit) return
  up.desired = new V(-Math.sin(bearing) * d.command, 0, -Math.cos(bearing) * d.command)
  // Move every reference, including the starting pose, in one frame.
  // Only measured translation advances that frame. An impact can stop it.
  const delta = new V(v.x, 0, v.z).multiplyScalar(0.01)
  up.spot.add(delta)
  for (const source of Object.values(up.from)) source.pos.add(delta)
  h.x = up.spot.x
  h.z = up.spot.z
  h.floorY = h.baseY = elevation(h.x, h.z, h.floorY)
  const k = Math.min(1, Math.max(0, (up.extend - 0.25) / 0.75))
  h.blend = k * k * (3 - 2 * k) * Math.min(1, h.v / 1.1)
  if (h.v > 0.1) h.walkDir = Math.atan2(-v.x, -v.z) - h.yaw
  const ramp = Math.min(1, h.v / Math.max(1, schedule.speed))
  h.style = gait(h)
  h.style.running = h.cfg.runMode ? ramp : 0
  h.style.sprint = h.style.running * Math.min(1, Math.max(0, (h.v - 2.65) / 3.6))
  h.style.stance = schedule.duty + (h.cfg.runMode ? (0.45 - schedule.duty) * (1 - ramp) : 0)
  h.hz = Math.min(4.74, schedule.freq * h.variation)
  if (h.blend > 0) h.phase += 0.01 * h.hz
  d.clock += 0.01 * d.control
}

// Resolve the horizontal part of pose tracking as a limited push from
// loaded shoes. Keep all relative tracking forces and collision impulses.
export function rollDrive(rig) {
  const up = rig.rising,
    h = rig.h
  const v = centerVelocity(rig)
  const drive = up.desired
    .clone()
    .sub(new V(v.x, 0, v.z))
    .multiplyScalar(5)
  let shoeLoad = 0
  for (const c of rig.world.contacts) {
    if (!!c.bi.key === !!c.bj.key) continue
    const foot = c.bi.key ? c.bi : c.bj
    if (!foot.key.startsWith('shoe')) continue
    const env = foot === c.bi ? c.bj : c.bi
    const ny = c.ni.y * (foot === c.bi ? -1 : 1)
    if (ny > 0.45) shoeLoad += Math.max(0, c.multiplier) * ny * foot.material.friction * env.material.friction
  }
  const strength = (9.65 * h.drive.budget * h.effort) / 60
  const limit = Math.min(strength, shoeLoad / h.cfg.weight, 9.81 * rig.traction)
  drive.clampLength(0, limit)
  h.drive.force = h.cfg.weight * drive.length()
  return drive
}
