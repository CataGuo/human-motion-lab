// Reduced whole-body controller. Desired effort is delayed. The same leg
// budget is shared between braking, propulsion and lateral acceleration.
import { radius } from './land.js'
import { plan, envelope } from './step-control.js'
const bound = (x, a, b) => Math.min(b, Math.max(a, x))
export class Drive {
  constructor() {
    this.bank = 0
    this.bankRate = 0
    this.inputs = []
    this.load = 0
    this.command = 0
    this.force = 0
    this.lastCut = 0
    this.lift = 0
    this.air = false
    this.jumpPower = 0
    this.jumpH = null
    this.airTime = 0
    this.clock = 0
    this.push = 0
    this.control = 1
    this.budget = 1
    this.lat = 0
    this.vertical = 0
  }
  jump(h) {
    if (h.jumpT >= 0 || h.sit > 0.02 || h.goalSit || h.drop) return
    h.jumpT = 0
    this.push = 0
    this.lift = 0
    this.air = false
    this.vertical = 0
    this.runningJump = bound(h.v / 3.15, 0, 1)
    const l = h.rig.lastFeet || [0, 0]
    this.lead =
      l[0] === l[1] ? (h.pose.legs[0].ankle.y < h.pose.legs[1].ankle.y ? 1 : -1) : l[0] > l[1] ? 1 : -1
    this.prep = bound((0.34 - 0.205 * this.runningJump) / this.control, 0.104, 0.85)
    this.pendingLaunch = true
    this.jumpH = null
    this.measuring = false
    this.startY = h.rig.pelvis.position.y
    this.extSpeed = 0
    this.jumpPower = 0
    this.recontact = false
    this.offSpeed = this.airTime = 0
    this.work = 0
    this.tuck = 0
    this.elapsed = 0
    this.duration = 0
    this.landed = false
    this.ankleRoll = 0
  }
  flight(h) {
    this.tuck = 0
    if (h.jumpT < 0) {
      this.lift = 0
      return
    }
    if (this.pendingLaunch && !h.rig.supported && h.jumpT === 0) return
    this.pendingLaunch = false
    const time = h.jumpT
    h.jumpT += 0.01
    const compression = (0.17 - 0.045 * this.runningJump) * h.scale
    this.compression = compression
    if (time < this.prep) {
      this.lift = -compression * Math.sin((time / this.prep) * Math.PI * 0.5) ** 2
      return
    }
    if (!this.air && !this.landed) {
      // Integrate the extension once. Never divide elapsed time by a duration
      // recomputed from an intermittent contact. A fast leg loses leverage.
      const stress = (h.power * 72) / h.cfg.weight
      const capacity = (9.81 * 3.85 * stress * h.effort) / 60
      const limit = 6.8 * Math.pow(stress, 0.17)
      const force = capacity * (1 - 0.58 * Math.min(1, this.extSpeed / limit))
      const net = force / (1 + force / 172) - 9.81
      this.jumpPower = h.rig.supported ? Math.max(0, net * h.cfg.weight) : 0
      if (h.rig.supported) {
        this.extSpeed += 0.01 * Math.max(1.3, net)
        this.push += Math.min(this.extSpeed, 6.6) * 0.01
      }
      this.lift = this.push - compression
      if (
        this.push >= compression + 0.04 ||
        (!h.rig.supported && this.push > 0.025 && this.vy > 0.5) ||
        time - this.prep > 0.39
      ) {
        this.air = true
        this.elapsed = 0
        this.vertical = this.extSpeed
        this.duration = Math.max(0.15, (2 * this.vertical) / 9.81)
      }
      return
    }
    if (
      this.air &&
      this.measuring &&
      h.rig.supported &&
      this.elapsed < 0.055 &&
      this.push < compression * 0.84 &&
      this.vy > 0
    ) {
      // A brief unloading of one sole can precede contact on the other.
      // Resume extension from the achieved displacement and speed.
      this.push = bound(this.lift + compression, 0, compression)
      this.extSpeed = this.vy
      this.air = this.measuring = false
      this.jumpH = null
      return
    }
    if (this.air) {
      this.elapsed += 0.01
      this.lift += 0.01 * (this.vertical - 0.04905)
      this.vertical -= 0.0981
      this.tuck = Math.sin(Math.PI * bound(this.elapsed / this.duration, 0, 1)) ** 2
      // Landing is a contact event. The reference comes back to neutral
      // smoothly even on an elevated surface.
      if (
        (this.elapsed > 0.025 &&
          h.rig.supported &&
          (this.vy < 0.32 || (this.elapsed > 0.11 && this.measuring))) ||
        this.elapsed > this.duration + 1.5
      ) {
        this.air = false
        this.touchSpeed = Math.abs(this.vy)
        this.landed = true
        this.elapsed = 0
        this.penetration = bound(h.pose.hip.y - this.startY, -0.22, 0.17)
        this.measuring = false
      }
    } else {
      this.elapsed += 0.01
      const q = bound(this.elapsed / 0.33, 0, 1)
      this.lift = this.penetration * (1 - q) ** 2 - Math.min(4.5, this.touchSpeed) * 0.33 * q * (1 - q) ** 3
      if (this.elapsed >= 0.33) {
        this.lift = 0
        h.jumpT = -1
        this.landed = false
      }
    }
  }
  observe(h) {
    const parts = h.rig.parts,
      mass = h.cfg.weight
    let y = 0,
      v = 0
    for (const b of parts) {
      y += (b.mass * b.position.y) / mass
      v += (b.mass * b.velocity.y) / mass
    }
    this.com = y
    this.vy = v
    if (h.jumpT < 0 || h.drop || this.landed) return
    if (!h.rig.supported && this.push > 0.025 && (!this.measuring || this.recontact) && v > 0) {
      this.measuring = true
      this.takeoff = y
      this.jumpH = 0
      this.startTime = h.t
      this.air = true
      this.elapsed = 0
      this.vertical = v
      this.duration = Math.max(0.12, (2 * v) / 9.81)
      this.airOrigin = this.lift
      this.offSpeed = v
      h.vx = parts.reduce((a, b) => a + (b.velocity.x * b.mass) / mass, 0)
      h.vz = parts.reduce((a, b) => a + (b.velocity.z * b.mass) / mass, 0)
      this.airTime = 0
    }
    this.recontact = h.rig.supported
    if (this.measuring) {
      this.jumpH = Math.max(this.jumpH, y - this.takeoff)
      this.airTime = h.t - this.startTime
      this.lift = bound(this.airOrigin + y - this.takeoff, -0.18, 12)
    }
  }
  delayedIntent(h, pace, dir) {
    this.inputs.push([pace, dir, h.yaw])
    return this.inputs.length > 9 ? this.inputs.shift() : [0, 0, 0]
  }
  update(h, pace, dir) {
    const c = h.cfg,
      effort = h.effort / 60,
      stress = (h.power * 72) / c.weight
    this.control = bound(Math.pow(effort, 0.83), 0.19, 1.65)
    this.budget = stress
    this.clock += 0.01 * this.control
    this.flight(h)
    const [level, bearing, face] = this.delayedIntent(h, pace, dir)
    const crawl = 1 - 0.55 * h.crouch
    // Preferred gait, not an imposed displacement. Fast efforts are limited
    // by maximum force, ground grip and the force-velocity envelope.
    const schedule = plan({ ...c, strength: h.power }, h.effort, bearing - face)
    this.schedule = schedule
    // Only the automatic lane follower anticipates the next bend. Manual
    // controls remain free to demand a turn beyond the available friction.
    const accelGrip = Math.max(0.01, h.rig.traction) * 9.81
    const straight = Math.abs(h.z) < 17 ? 17 + (h.x < 0 ? h.z : -h.z) : 0
    const curve = Math.sqrt(accelGrip * (0.46 * radius + 0.63 * Math.max(0, straight - 3)))
    const vmax = level ? Math.min(schedule.speed * crawl, h.followTrack ? curve : Infinity) : 0
    this.command = vmax
    let desiredX = -Math.sin(bearing) * vmax,
      desiredZ = -Math.cos(bearing) * vmax
    const brake = (v, x, limit) => v * bound((limit - Math.sign(v) * x) / 1.5, 0, 1)
    desiredX = brake(desiredX, h.x, 43.5)
    desiredZ = brake(desiredZ, h.z, 48.5)
    const rescue = h.rig.rescue
    if (rescue) {
      const brake = bound((rescue.age - 0.085) * 4, 0, 1) * 0.83
      desiredX *= 1 - brake
      desiredZ *= 1 - brake
    }
    const deltaX = desiredX - h.vx,
      deltaZ = desiredZ - h.vz,
      delta = Math.hypot(deltaX, deltaZ)
    const demand = delta * 8.3,
      capacity =
        Math.min(100, 9.65 * stress * effort) * crawl * envelope(Math.atan2(-deltaX, -deltaZ) - h.yaw).force
    const ground = Math.max(0, h.rig.traction) * 9.81
    const traction = ground
    const loaded = h.rig.supported && !this.air
    const acc = loaded ? Math.min(demand, capacity, traction / Math.min(1, 2 * schedule.duty)) : 0
    const scale = delta > 1e-6 ? acc / delta : 0
    const sideways =
      h.v > 0.15 && level ? 1 - (h.vx * desiredX + h.vz * desiredZ) / (h.v * Math.max(vmax, 0.01)) : 0
    this.lat = Math.max(0, sideways)
    const impulse =
      level > 0 && h.v > 1.3 && sideways > 0.42 && !this.air
        ? (h.v ** 2 * sideways * effort) / (Math.max(1.4, Math.min(capacity, traction)) * 0.61)
        : 0
    // Balance the lateral moment about the loaded foot. There is no
    // fixed roll angle. Angular response is limited by available torque.
    const left = (-Math.cos(h.yaw) * deltaX + Math.sin(h.yaw) * deltaZ) * Math.min(1, Math.abs(h.turn) * 0.77)
    const forward = -Math.sin(h.yaw) * h.vx - Math.cos(h.yaw) * h.vz
    const lateral = level ? left * 4.1 + forward * h.turn * 0.44 : 0
    const goal = Math.atan2(lateral, 9.81)
    const moment = 115 * (goal - this.bank) - 17 * this.bankRate
    this.bankRate += 0.01 * (loaded ? bound(moment, -78 * stress, 78 * stress) : -5 * this.bankRate)
    this.bank += 0.01 * this.bankRate
    const deficit = Math.max(0, Math.abs(lateral) - Math.min(capacity, traction))
    const overturn = loaded && h.v > 1 ? deficit * Math.abs(Math.sin(this.bank)) * 0.24 : 0
    this.turnDebt = Math.max(0, (this.turnDebt || 0) + 0.01 * (deficit - 2))
    this.lastCut = impulse
    const postureLoad = h.crouch * (0.58 + 0.14 * h.posture + 0.1 * h.crouch + Math.min(0.2, h.v * 0.15))
    this.reserve = stress - postureLoad
    this.sag = Math.max(0, (this.sag || 0) + 0.01 * (-this.reserve * 5.2 - 0.085))
    this.load = Math.max(0, this.load + 0.01 * (Math.max(0, impulse - 1) * 4.3 + overturn - 1.04))
    if (this.sag > 0.63) this.unstable = 'squat'
    if (impulse > 0.65 && !this.recover)
      this.recover = {
        start: h.t,
        side: Math.sign(-Math.cos(h.yaw) * deltaX + Math.sin(h.yaw) * deltaZ) || 1,
      }
    if (this.recover && h.t - this.recover.start > 0.68) this.recover = null
    this.force = acc * c.weight
    h.vx += 0.01 * deltaX * scale
    h.vz += 0.01 * deltaZ * scale
    for (const [a, lim] of [
      ['x', 44],
      ['z', 49],
    ]) {
      const v = h['v' + a]
      const margin = lim - Math.sign(v) * h[a]
      h[a] += v * 0.01 * (this.air ? 1 : bound(margin / 0.68, 0, 1))
      if (!this.air && margin <= 0.035) h['v' + a] *= 0.9
    }
    h.v = Math.hypot(h.vx, h.vz)
    if (h.v > 0.1) h.walkDir = Math.atan2(-h.vx, -h.vz) - h.yaw
    if (
      !h.rig.rescue &&
      h.t > (h.rig.cool || 0) &&
      this.load + 0.45 * Math.max(0, Math.abs(h.rig.lateral) - 0.2) * Math.min(1, this.load * 2) >
        0.64 + 0.075 * Math.max(0, stress - 1)
    )
      this.unstable = 'cut'
  }
}
