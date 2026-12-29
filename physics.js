import { Vector3 as V, Quaternion as Q } from 'three'
import { rollInput } from './roll-motion.js'
import { turnIntent, pivotFoot, settle } from './transition.js'
import { advanceChute } from './chute.js'
import { jumpDrive, strideToe, jointTargets } from './coordination.js'
import { gaze } from './step-control.js'
import { compliance } from './compliance.js'
import { askRoll, gather, checkRoll } from './roll.js'
import { startOffice, work } from './office.js'
import { gait } from './muscles.js'
import { elevation } from './terrain.js'
import { beginRise } from './rise.js'
import { Drive } from './drive.js'
import { Outcome } from './reference.js'
import { Rig } from './rig.js'
import { defaults, find, mu, ground } from './land.js'
export const dt = 0.01,
  PI = Math.PI,
  clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const X = new V(1, 0, 0),
  Y = new V(0, 1, 0),
  Z = new V(0, 0, 1)
const rot = (axis, t) => new Q().setFromAxisAngle(axis, t)
const smooth = (x) => {
  x = clamp(x, 0, 1)
  return x * x * x * (10 + x * (-15 + 6 * x))
}
const mix = (a, b, t) => a + (b - a) * t
const add = (v, q, x, y, z) => new V(x, y, z).applyQuaternion(q).add(v)
const up = new V(0, 1, 0)
function twoBone(a, b, pole, l, m) {
  const delta = b.clone().sub(a),
    d = clamp(delta.length(), 0.035, l + m - 0.00001)
  delta.normalize()
  const x = (l * l - m * m + d * d) / (2 * d)
  const u = pole.clone().addScaledVector(delta, -delta.dot(pole)).normalize()
  return a
    .clone()
    .addScaledVector(delta, x)
    .addScaledVector(u, Math.sqrt(Math.max(0, l * l - x * x)))
}
export const gaits = [
  [0, 0],
  [1.25, 1.76],
  [2.5, 2.48],
  [4.05, 3.08],
]
export class Human {
  constructor(seed = 11, options = {}, start = 0, startZ = 0, startY = 0, yaw = 0) {
    this.floorY = startY
    this.baseY = startY
    this.startLean = 0
    this.neckYaw = 0
    this.neckPitch = 0
    this.distance = 0
    this.reference = new Outcome()
    this.cfg = { ...defaults, ...options }
    this.scale = this.cfg.height / 184
    this.posture = 0
    this.walkDir = 0
    this.drive = new Drive()
    this.goalCrouch = false
    this.crouch = 0
    this.risk = 0
    this.lastSurface = null
    this.event = ''
    this.wasGround = false
    this.stress = 0
    this.injury = 0
    this.shoeAngle = 0
    this.seed = seed >>> 0
    this.t = 0
    this.z = startZ
    this.yaw = yaw
    this.x = start
    this.vx = this.vz = this.v = this.cmd = this.turn = 0
    this.gait = 0
    this.phase = 0.48
    this.lapRest = this.sit = this.bounce = this.wave = this.scratch = this.manual = this.blend = 0
    this.goalSwing = 0.03
    this.goalBend = 0.13
    this.swing = this.bend = this.swingRate = this.bendRate = 0
    this.goalSit = this.goalBounce = false
    this.gesture = ''
    this.drag = null
    this.jumpT = -1
    this.drop = null
    this.count = 0
    this.contacts = []
    this.jolt = 0
    this.joltSpeed = 0
    this.hz = 1.76
    this.power = this.cfg.strength
    this.effort = this.cfg.intensity
    this.flex = this.cfg.flexibility
    this.style = gait(this)
    this.target = this.skeleton()
    this.rig = new Rig(this, this.target)
    this.pose = this.rig.pose()
    this.variation = 0.96 + ((seed * 193) % 99) / 1250
  }
  action(key) {
    if (this.chute && !this.drop) return
    if (['rise', 'sweep', 'kip'].includes(key)) {
      if (this.drop) this.roll = null
      return beginRise(this, key === 'sweep', key === 'kip')
    }
    if (key === 'roll') return askRoll(this)
    if (this.roll) return
    if (this.drop) return
    if (key === 'office' && this.jumpT < 0) {
      if (this.office) {
        this.goalSit = false
        this.office.exiting = true
      } else {
        startOffice(this)
        this.goalSit = true
      }
      this.goalCrouch = this.goalBounce = false
      this.gesture = ''
      this.drag = null
      return
    }
    if (this.office && ['crouch', 'sit', 'bounce'].includes(key)) this.office.exiting = true
    if (this.office && ['wave', 'scratch'].includes(key)) return
    if (key === 'fall' && this.jumpT < 0) {
      this.fall()
      return
    }
    if (key === 'crouch' && this.jumpT < 0) {
      this.goalCrouch = !this.goalCrouch
      this.goalSit = false
      this.goalBounce = false
      return
    }
    if (key === 'sit' || key === 'bounce') {
      this.goalCrouch = false
      if (this.jumpT >= 0) return
      if (key === 'sit') {
        this.goalSit = !this.goalSit
        this.goalBounce = false
      } else {
        this.goalSit = true
        this.goalBounce = !this.goalBounce
      }
      this.gesture = ''
    }
    if (key === 'jump') this.drive.jump(this)
    if (['wave', 'scratch'].includes(key)) {
      this.gesture = this.gesture === key ? '' : key
      this.goalBounce = false
    }
  }
  fall(kind = 'trip') {
    if (this.drop) return
    this.rig.trigger(kind)
  }
  locomotion(speed, heading, facing) {
    const free = facing == null,
      c = this.cfg
    this.posture += clamp((c.stoop ? c.curvature / 100 : 0) - this.posture, -0.018, 0.018)
    const lock = this.goalSit || this.sit > 0.015
    const target = lock ? 0 : speed
    let steer = 0
    if (!lock && (target || !free)) {
      const face = free ? heading : facing
      const angle = Math.atan2(Math.sin(face - this.yaw), Math.cos(face - this.yaw))
      steer = clamp(angle * 5.6, -3.4, 3.4)
    }
    this.turn += (steer - this.turn) * 0.1
    this.yaw += this.turn * dt
    turnIntent(
      this,
      !lock && !target && this.v < 0.13 && this.jumpT < 0 && !this.goalCrouch && !this.blend,
      steer
    )
    const dir = free ? this.yaw : heading
    this.drive.update(this, target, dir)
    if (!this.drive.air) {
      const next = elevation(this.x, this.z, this.baseY)
      const change = next - this.baseY
      if (change < -0.24 && this.jumpT < 0) {
        this.drive.air = true
        this.drive.elapsed = 0
        this.drive.duration = 0.5
        this.drive.vertical = 0
        this.drive.runningJump = 0
        this.drive.pendingLaunch = false
        this.drive.landed = false
        this.drive.prep = 0.001
        this.drive.push = 0.18
        this.drive.compression = 0.18
        this.drive.startY = this.pose.hip.y
        this.drive.recontact = false
        this.drive.measuring = false
        this.jumpT = 0.2
      } else {
        this.baseY = next
        this.floorY += clamp(next - this.floorY, -0.027, 0.027)
      }
    }
    const advance = (k, on, sec) => {
      this[k] = clamp(this[k] + ((on ? 1 : -1) * dt * this.drive.control) / sec, 0, 1)
    }
    advance('crouch', this.goalCrouch, 0.8)
    if (
      !(
        this.office &&
        this.goalSit &&
        this.sit === 0 &&
        (this.v > 0.04 || this.blend > 0.01 || this.drive.command > 0.01)
      )
    )
      advance('sit', this.goalSit, this.office ? 1.12 * this.drive.control : 0.78)
    if (this.office?.exiting && (!this.sit || this.goalSit)) this.office = null
    advance('lapRest', !this.office && this.goalSit && this.sit > 0.94, 0.38)
    advance('bounce', this.goalBounce && this.sit > 0.94, 0.38)
    advance('wave', this.gesture === 'wave' && !this.drag, 0.62)
    advance('scratch', this.gesture === 'scratch' && !this.drag, 0.68)
    work(this)
    advance('manual', !!this.drag, 0.36)
    if (this.drag || this.manual > 0) {
      for (const [name, k] of [
        ['swing', 0],
        ['bend', 1],
      ]) {
        const cmd = k ? 'goalBend' : 'goalSwing'
        this[cmd] += ((this.drag ? this.drag[k] : k ? 0.13 : 0.03) - this[cmd]) * 0.11
        this[name + 'Rate'] += dt * (96 * (this[cmd] - this[name]) - 17 * this[name + 'Rate'])
        this[name] += this[name + 'Rate'] * dt
      }
    }
    if (speed && !lock) this.gait = speed
    const lastStyle = this.style
    this.style = gait(this)
    this.startLean +=
      (Math.min(1, this.drive.force / (this.cfg.weight * 8)) * Math.sign(this.drive.command - this.v) -
        this.startLean) *
      0.1
    this.style.drive = this.startLean
    const plan = this.drive.schedule
    this.hz += 0.1 * (clamp(plan.freq * this.variation * (1 - 0.12 * this.crouch), 0.59, 4.74) - this.hz)
    this.style.stance =
      plan.duty +
      (this.cfg.runMode ? (0.45 - plan.duty) * (1 - clamp(this.v / Math.max(1, plan.speed), 0, 1)) : 0)
    const ramp = clamp(this.v / Math.max(1, plan.speed), 0, 1)
    this.style.running = lastStyle.running + 0.12 * ((this.cfg.runMode ? 1 : 0) * ramp - lastStyle.running)
    this.style.sprint =
      lastStyle.sprint + 0.1 * (this.style.running * clamp((this.v - 2.65) / 3.6, 0, 1) - lastStyle.sprint)
    if (!settle(this, target, plan)) {
      const moving = this.v > 0.15 && this.sit < 0.05
      advance('blend', moving, 0.36)
      if (this.blend > 0)
        this.phase +=
          dt * this.hz * (this.jumpT < 0 || this.drive.pendingLaunch ? 1 : 1 - 0.78 * this.drive.runningJump)
      else this.phase = 0.48
    }
    const idle =
      (1 - smooth(this.blend)) * (1 - smooth(this.sit)) * (1 - smooth(this.crouch)) * (this.jumpT < 0 ? 1 : 0)
    this.lungPhase = (this.lungPhase || 0) + dt * 2 * PI * 0.235
    this.breath = idle * (Math.sin(this.lungPhase) + 0.09 * Math.sin(2 * this.lungPhase))
    // Damped vertical compliance of the shoulder under load transfer.
    this.joltSpeed += dt * (-47 * this.joltSpeed - 2100 * this.jolt)
    this.jolt += this.joltSpeed * dt
  }
  skeleton() {
    const S = this.scale,
      swingSpeed = Math.min(7, this.v),
      stoop = this.posture
    const { running, sprint, slow, drive } = this.style
    const height = this.floorY
    const slide = smooth(this.chute?.seat || this.exitSeat || 0)
    const jump = jumpDrive(this),
      sitting = Math.max(slide, smooth(this.sit)),
      w = smooth(this.blend) * (1 - sitting) * (1 - jump.weight),
      p = this.phase * PI,
      t = this.drive.clock
    const { lift, tuck = 0 } = this.drive,
      deep = smooth(this.crouch),
      depth = deep * (1 - Math.max(0, 1 - this.flex) * 0.63)
    const yaw = rot(Y, this.yaw),
      slope = clamp(
        -(0.035 + 0.076 * running + 0.2 * sprint + 0.16 * drive) * w -
          0.11 * sitting +
          0.32 * slide -
          0.74 * stoop -
          0.68 * depth -
          0.36 * jump.load -
          0.24 * jump.land +
          0.16 * jump.hang -
          0.4 * jump.reach,
        -1.03,
        0.15
      )
    const walk = w * (1 - running) * (1 - deep),
      longStep = clamp((this.v - 0.65) / 1.52, 0, 1)
    const race = smooth((this.effort - 75) / 25) * walk
    const yawSwing = w * Math.sin(p - 0.16)
    const shift = walk * (0.013 + 0.004 * longStep) * Math.sin(p - 0.27)
    const tilt = walk * 0.016 * Math.sin(p - 0.46)
    const lean = this.drive.bank,
      air = this.breath || 0,
      turnArm = this.pivot?.arm || 0
    const lateral = (0.038 * w - 0.02 * walk) * Math.sin(p - 0.58) + tilt
    const pelvis = yaw
      .clone()
      .multiply(
        rot(
          Y,
          0.108 * yawSwing -
            0.064 * walk * Math.sin(p - 0.16) -
            walk * (0.099 + 0.074 * longStep) * Math.cos(p + 0.045) * Math.cos(this.walkDir)
        )
      )
      .multiply(rot(X, -0.16 * stoop - 0.18 * depth - 0.13 * jump.load - 0.08 * sprint * w))
      .multiply(rot(Z, lateral + 0.75 * lean))
    let body = yaw
      .clone()
      .multiply(rot(Y, -(0.12 * w - 0.066 * walk) * Math.sin(p - 0.38)))
      .multiply(rot(X, slope + 0.009 * air))
      .multiply(rot(Z, lean - 0.56 * lateral))
    const bob =
      w *
      (0.012 + 0.015 * slow + 0.021 * running + 0.014 * sprint) *
      (1 - 0.68 * deep) *
      -Math.cos(p * 2 - 0.48)
    let hip = new V(
      (0.023 * w - 0.012 * walk) * Math.cos(p) - shift - 0.32 * Math.sin(lean),
      0.992 -
        0.3 * (1 - Math.cos(lean)) -
        0.499 * sitting -
        0.374 * slide +
        lift / S +
        bob -
        0.07 * w -
        0.092 * stoop -
        depth * (0.55 - 0.126 * w),
      0.117 * stoop + 0.212 * depth + 0.107 * jump.load + 0.062 * jump.land
    ).applyQuaternion(yaw)
    // Inverted-pendulum support height. At midstance keep the stance knee
    // close to straight. At double support let the pelvis descend with reach.
    const halfReach = Math.min(0.48, (this.style.stance * this.v) / (this.hz * S))
    const drop = 0.004 + 0.315 * halfReach ** 2
    const supportY = 0.996 - drop * (0.5 + 0.5 * Math.cos(p * 2 + 0.108))
    hip.y += walk * (supportY - 0.922 - bob / Math.max(w, 0.001))
    hip.addScaledVector(
      new V(0, 0, -1).applyQuaternion(yaw),
      walk * (0.01 + 0.014 * longStep) * Math.cos(this.walkDir) * (0.5 + 0.5 * Math.cos(p * 2 + 0.11))
    )
    hip.y += 0.0031 * air
    hip.addScaledVector(
      new V(1, 0, 0).applyQuaternion(yaw),
      -0.024 * (this.pivot?.side || 0) * (this.pivot?.weight || 0)
    )
    const office = this.office,
      kDesk = office ? sitting : 0
    if (office) {
      hip.y += (office.hip - 0.504) * kDesk
      const relax = kDesk * (1 - 0.38 * office.keys - 0.28 * office.mouse)
      hip.addScaledVector(new V(0, 0, 1).applyQuaternion(yaw), 0.068 * kDesk)
      pelvis.multiply(rot(X, 0.232 * relax))
      body
        .multiply(rot(X, -0.072 * kDesk + 0.078 * relax - 0.025 * kDesk * Math.sin(t * 1.13)))
        .multiply(rot(Y, office.lookX * 0.16 * kDesk))
    }
    const fall = 0
    const arms = [],
      legs = []
    // Both seated modes rest the hands on the knees. Only the leg oscillation
    // and its transmitted motion depend on the bounce control.
    const lap = office ? 0 : smooth(this.lapRest)
    const tremor =
      smooth(this.bounce) *
      0.012 *
      (0.81 + 0.19 * Math.sin(2.2 * t)) *
      Math.sin(2 * PI * 4.25 * t + 0.37 * Math.sin(2 * t))
    for (const side of [-1, 1]) {
      const L = side < 0
      const f = ((this.phase + (L ? 0 : 1)) % 2) / 2
      const stance = this.style.stance
      const stride =
        Math.min(this.drive.schedule?.reach || 0.8, (this.v * 2 * stance) / this.hz) * (1 - 0.25 * deep)
      const swing = clamp((f - stance) / (1 - stance), 0, 1)
      let z = f < stance ? stride * (f / stance - 0.5) : stride * (0.5 - smooth(swing))
      z -= ((walk * stride * (1 - stance)) / stance) * (1 - swing) * smooth((swing - 0.77) / 0.23)
      const rear = Math.sin(PI * swing)
      // Slow the reaching leg before contact. The ankle reference is
      // continuous across the phase boundary, including the roll-off.
      const landing = walk * (smooth((swing - 0.48) / 0.43) + 1 - smooth(f / 0.18))
      z += landing * (0.007 + 0.028 * longStep) * Math.cos(this.walkDir) ** 2
      const fold =
        running * Math.max(0.12, Math.cos(this.walkDir)) * rear * (0.68 + 0.32 * Math.cos(PI * swing))
      z += fold * (0.16 + 0.12 * sprint) - sprint * 0.14 * Math.sin(PI * swing) ** 2
      const footUp = mix(
        (0.049 + 0.097 * slow + 0.12 * running + 0.14 * sprint) * rear + 0.12 * sprint * fold,
        (0.065 + 0.043 * longStep) * rear * (1.04 + 0.34 * Math.cos(PI * swing)),
        walk
      )
      const roll = strideToe(f, stance, w) * Math.cos(this.walkDir)
      const forward = Math.max(0, Math.cos(this.walkDir))
      const rock = walk * forward * smooth((f / stance - 0.63) / 0.46) * (1 - smooth((swing - 0.08) / 0.49))
      const strike = walk * forward * (smooth((swing - 0.72) / 0.28) + 1 - smooth(f / 0.095))
      const plantar = rock * (0.75 + 0.24 * longStep)
      const heelLift =
        0.036 * roll * (1 - walk) +
        0.038 * jump.push ** 3 +
        0.083 * Math.sin(plantar) -
        0.043 * (1 - Math.cos(plantar)) +
        0.006 * strike
      const index = L ? 0 : 1,
        pivot = pivotFoot(this, side),
        swivel = pivot.yaw
      let ankle = new V(
        side * (0.114 + depth * 0.055 + 0.116 * w * Math.abs(Math.sin(this.walkDir))) +
          Math.sin(this.walkDir) * z * w * 0.84,
        0.085 +
          w * (footUp + 0.05 * rear * Math.abs(Math.sin(this.walkDir))) +
          Math.max(lift, 0) / S +
          0.146 * tuck +
          heelLift,
        Math.cos(this.walkDir) * z * w + 0.1 * tuck + 0.034 * jump.weight * side
      )
      const relaxedLeg = (1 - w) * (1 - sitting) * (1 - deep) * (1 - jump.weight)
      if (this.pose && this.v < 0.12 && !this.drop && this.jumpT < 0 && this.sit === 0 && !this.chute) {
        const relative = this.pose.legs[index].ankle
          .clone()
          .sub(this.pose.hip)
          .applyQuaternion(yaw.clone().invert())
          .divideScalar(S)
        const softness = relaxedLeg * (1 - clamp(Math.abs(this.turn) * 2, 0, 1)) * smooth(1 - this.v / 0.12)
        ankle.z += softness * clamp(relative.z, -0.16, 0.16) * 0.93
        ankle.x += softness * clamp(relative.x - ankle.x, -0.07, 0.07) * 0.88
      }
      ankle.y -= 0.0014 * relaxedLeg
      ankle.y += pivot.lift
      ankle.x += pivot.x
      ankle.z += pivot.z - 0.056 * rock
      ankle.applyAxisAngle(Y, swivel)
      ankle.z = mix(ankle.z, office ? -0.393 : -0.413 - 0.46 * slide, sitting)
      ankle.x += side * 0.056 * slide
      ankle.y += 0.042 * slide
      if (office) ankle.x = mix(ankle.x, side * 0.25, sitting)
      ankle.z -= 0.006 * depth
      const split = jump.weight * (this.drive.runningJump || 0),
        liftSide = (this.drive.lead || 1) * side
      ankle.z += split * (liftSide < 0 ? 0.27 : -0.32) * (0.3 + 0.7 * tuck)
      ankle.y += split * (liftSide < 0 ? 0.06 : 0.155) * tuck
      const extend = jump.reach * jump.weight
      const landingLeg = clamp(0.3 + 0.7 * tuck, 0, 1)
      ankle.z += split * (0.22 * jump.hang - 0.19 * liftSide * jump.cycle)
      ankle.z = mix(ankle.z, -0.53 - 0.106 * landingLeg + 0.06 * liftSide, extend)
      ankle.y += split * (-0.115 * jump.hang + 0.18 * extend + 0.028 * liftSide * jump.cycle)
      ankle.y += L ? tremor * 0.73 : 0
      if (this.drive.recover) {
        const r = this.drive.recover,
          delay = this.t - r.start
        if (delay > 0.3 && swing > 0) ankle.x += clamp(this.rig.lateral, -0.18, 0.18) * Math.sin(PI * swing)
      }
      ankle.applyQuaternion(yaw)
      const level = ground(ankle.x * S + this.x, ankle.z * S + this.z, this.cfg, this.floorY)
      // Only swing clearance anticipates higher terrain. No anchoring or
      // downward correction is applied to the stance foot.
      ankle.y += (Math.min(0.19, Math.max(0, level - height)) * rear) / S
      let socket = add(hip, pelvis, side * 0.106, 0, 0)
      // Soften the *motor command* before solving the knee triangle.
      // The real shoe position is never overwritten. Reserve a little flexion
      // instead of driving a fully extended chain through the singularity.
      if (walk > 0) {
        const leg = ankle.clone().sub(socket),
          reach = leg.length()
        const excess = reach - (0.9102 - 0.001 * longStep)
        const retract = 0.5 * (excess + Math.hypot(excess, 0.006))
        ankle.addScaledVector(
          leg,
          (-walk * retract * (1 - smooth((f - 0.09) / 0.19) + smooth((f - 0.6) / 0.21))) / reach
        )
      }
      let knee = twoBone(
        socket,
        ankle,
        new V(side * (0.24 * depth + kDesk * (0.46 + (office?.open || 0) * 6)), 0, -1).applyQuaternion(yaw),
        0.456,
        0.458
      )
      if (office) {
        const bend = add(hip, yaw, side * (0.258 + office.open), 0.05 / S, -0.425)
        knee.lerp(bend, smooth((sitting - 0.65) / 0.35))
      }
      if (L) knee.y += tremor

      const heading = yaw
        .clone()
        .multiply(rot(Y, swivel + clamp(0.2 * Math.sin(this.walkDir) * w - side * 0.23 * depth, -0.36, 0.36)))
      const toe = add(ankle, heading, 0, 0, -0.16),
        heel = add(ankle, heading, 0, 0, 0.064)
      const elevation = (v) => ground(v.x * S + this.x, v.z * S + this.z, this.cfg, this.floorY)
      const angle = Math.atan2(elevation(toe) - elevation(heel), 0.224 * S)
      const shank = knee.clone().sub(ankle).applyQuaternion(heading.clone().invert())
      const beta = Math.atan2(shank.z, shank.y)
      const pitch = mix(
        clamp(
          angle -
            0.19 * Math.sin(PI * swing) * w * (1 - walk) -
            0.26 * roll * (1 - walk) -
            plantar +
            0.24 * strike +
            pivot.pitch -
            0.32 * jump.push ** 3 -
            0.19 * tuck +
            0.36 * jump.reach -
            0.43 * fold * w,
          beta - 0.68,
          beta + 0.72
        ),
        angle,
        deep * (1 - w)
      )
      const footQ = heading.clone().multiply(rot(X, pitch))
      if (this.drive.recover && this.t - this.drive.recover.start > 0.2)
        footQ.multiply(rot(Z, clamp(this.rig.lateral * 0.6, -0.11, 0.11)))
      legs.push({
        toeGoal: 0.68 * plantar,
        socket,
        ankle,
        knee,
        footUp,
        swing,
        stance,
        f,
        footQ,
        heading,
        angle,
        pitch,
        level,
      })
      const shoulder = add(
        hip,
        body,
        side * 0.215,
        0.496 + 0.0045 * air + this.jolt + 0.013 * jump.weight,
        -0.018 * jump.weight
      )
      const drive = jointTargets(this, w, side, p, jump, deep)
      let upper = drive.shoulder - split * liftSide * 0.95,
        flex = drive.elbow + split * (0.22 - liftSide * 0.15),
        spread = drive.splay
      upper += side * turnArm - 0.008 * air
      spread += side * Math.abs(turnArm) * 0.22
      upper +=
        jump.weight *
        (jump.hang * (1.84 + 0.74 * liftSide) + jump.reach * (1.04 + 0.82 * liftSide) - 0.25 * jump.cycle)
      flex = mix(flex, 0.39, jump.weight * clamp(jump.reach + jump.hang, 0, 1))
      const seatedReach = smooth(Math.max(slide, this.sit) * 2) * (1 - (office ? 1 : 0))
      upper += 0.116 * seatedReach
      flex -= 0.068 * seatedReach
      spread += side * 0.077 * seatedReach
      if (L) {
        upper = mix(upper, this.swing, smooth(this.manual))
        flex = mix(flex, this.bend, smooth(this.manual))
      }
      let qa = body.clone().multiply(rot(Y, drive.inward)).multiply(rot(Z, spread)).multiply(rot(X, upper))
      let elbow = add(shoulder, qa, 0, -0.314, 0)
      let qb = qa.clone().multiply(rot(X, flex))
      let wrist = add(elbow, qb, 0, -0.279, 0)
      const bendTo = (e, end, k) => {
        const angles = (d) => {
          const l = d.normalize().applyQuaternion(body.clone().invert())
          let a = Math.atan2(l.z, l.y)
          if (a < -1.62) a += 2 * PI
          return [a, -Math.asin(clamp(l.x, -1, 1))]
        }
        const [a, b] = angles(elbow.clone().sub(wrist)),
          [c, d] = angles(e.clone().sub(end))
        elbow.lerp(e, k)
        wrist = add(
          elbow,
          body
            .clone()
            .multiply(rot(X, mix(a, c, k)))
            .multiply(rot(Z, mix(b, d, k))),
          0,
          -0.279,
          0
        )
      }
      if (office) {
        const e = add(shoulder, yaw, side * 0.033, -0.299, -0.065).lerp(
          new V(side * 0.251, office.table + 0.052, -0.17).applyQuaternion(yaw),
          kDesk
        )
        const x = L ? -0.13 : mix(0.096, 0.257 + office.dx, office.mouse)
        const dest = add(
          e,
          yaw,
          x - side * 0.251,
          -0.004 + (L ? office.tapL : office.tapR),
          -0.278 + office.dz * (L ? 0 : 1)
        )
        const hand = e.clone().add(dest.sub(e).normalize().multiplyScalar(0.279))
        e.addScaledVector(new V(side * 0.12, 0.1, 0).applyQuaternion(yaw), Math.sin(Math.PI * kDesk))
        hand.addScaledVector(new V(side * 0.12, 0.1, 0).applyQuaternion(yaw), Math.sin(Math.PI * kDesk))
        bendTo(e, hand, smooth(this.sit * 1.72))
      } else if (sitting > 0) {
        const dest = add(
          hip,
          yaw,
          side * (0.14 + 0.116 * slide),
          0.132 + 0.142 * slide + (L ? tremor : 0),
          -0.294 - 0.026 * slide
        )
        const rest = sitting * (1 - (L ? smooth(this.manual) : 0))
        const e = twoBone(shoulder, dest, new V(side * 0.48, 0, 1).applyQuaternion(yaw), 0.314, 0.279)
        e.lerp(add(hip, yaw, side * 0.18, 0.144, -0.115), lap)
        dest.lerp(add(knee, yaw, side * 0.009, 0.102, 0.062), lap)
        bendTo(e, dest, rest)
      }
      if (L) {
        const wave = smooth(this.wave)
        if (wave) {
          const b =
            0.25 + (0.32 + 0.08 * Math.cos(t * 3.1)) * Math.sin(2 * PI * 1.52 * t + 0.24 * Math.sin(3 * t))
          const armQ = body
            .clone()
            .multiply(rot(Z, -0.76 + 0.09 * Math.cos(5 * t)))
            .multiply(rot(X, 1.13))
            .multiply(rot(Y, -0.14 + b))
          const foreQ = armQ.clone().multiply(rot(X, 1.96 + 0.08 * Math.cos(2 * PI * 1.52 * t)))
          const e = add(shoulder, armQ, 0, -0.314, 0)
          bendTo(e, add(e, foreQ, 0, -0.279, 0), wave)
          qa.slerp(armQ, wave)
          qb.slerp(foreQ, wave)
        }
        const scratch = smooth(this.scratch)
        if (scratch) {
          const dest = add(
            shoulder,
            body,
            0.061,
            0.243 + 0.019 * Math.sin(2 * PI * 3.25 * t),
            -0.035 + 0.026 * Math.sin(4.7 * t)
          )
          bendTo(
            twoBone(shoulder, dest, new V(-0.65, 0, -0.88).applyQuaternion(body), 0.314, 0.279),
            dest,
            scratch
          )
        }
      }
      // Construct an orthogonal forearm basis with continuous pronation.
      const y = elbow.clone().sub(wrist).normalize()
      const rel = y.clone().applyQuaternion(body.clone().invert())
      let q = body
        .clone()
        .multiply(rot(X, Math.atan2(rel.z, rel.y)))
        .multiply(rot(Z, -Math.asin(clamp(rel.x, -1, 1))))
      const relaxed =
        (1 - w) *
        (1 - sitting) *
        (1 - deep) *
        (1 - jump.weight) *
        (1 - this.wave) *
        (1 - this.scratch) *
        (1 - this.manual)
      const twist =
        side *
        (0.355 * relaxed +
          1.36 * lap +
          0.95 * kDesk +
          0.09 * w +
          0.24 * w * Math.cos(p - 0.36) +
          0.53 * smooth(this.scratch) +
          0.21 * smooth(this.wave))
      q.multiply(rot(Y, twist))
      const waveWeight = L ? smooth(this.wave) : 0
      if (waveWeight > 0) q.slerp(qb, waveWeight)
      const typeCurl = office ? (L ? office.tapL : office.tapR) * 14 : 0
      arms.push({
        shoulder,
        elbow,
        wrist,
        q,
        twist,
        upperQ: qa,
        waveWeight,
        handQ: q
          .clone()
          .multiply(rot(Z, -side * (0.118 * kDesk + 0.31 * lap + typeCurl)))
          .multiply(
            rot(X, drive.wrist + (this.hands?.[index].lag || 0) + (L ? -0.83 * smooth(this.scratch) : 0))
          )
          .multiply(
            rot(
              Z,
              -side * 0.105 * (1 - w) * (1 - sitting) * (1 - smooth(this.sit * 2)) +
                0.22 * waveWeight * Math.sin(2 * PI * 1.52 * t + 0.52)
            )
          ),
      })
    }
    const transform = (v) => {
      v.multiplyScalar(S)
      v.x += this.x
      v.z += this.z
      v.y += height
    }
    transform(hip)
    for (const a of arms) for (const v of [a.shoulder, a.elbow, a.wrist]) transform(v)
    for (const l of legs) for (const v of [l.socket, l.knee, l.ankle]) transform(v)
    const pose = { hip, body, yaw, pelvis, arms, legs, fall }
    pose.headQ = gaze(this, pose).multiply(rot(X, -0.15 * stoop))
    if (office)
      pose.headQ.slerp(yaw.clone().multiply(rot(Y, office.lookX)).multiply(rot(X, office.lookY)), kDesk)
    return pose
  }
  step(speed = 0, heading = 0, facing = null) {
    this.t += dt
    this.power += clamp(this.cfg.strength - this.power, -0.058, 0.058)
    this.flex += clamp(this.cfg.flexibility - this.flex, -0.004, 0.004)
    this.effort += clamp(this.cfg.intensity - this.effort, -0.7, 0.7)
    if (!this.drop) {
      if (!advanceChute(this)) {
        this.exitSeat = Math.max(0, (this.exitSeat || 0) - 0.014)
        this.locomotion(speed, heading, facing)
      }
      this.target = this.skeleton()
      if (this.roll) gather(this)
    }
    if (this.drop && (this.roll || this.rig.rising?.rollExit) && this.rig.kind === 'roll')
      rollInput(this, speed, heading)
    if (this.rig.pending) beginRise(this, this.rig.pending === 'sweep', this.rig.pending === 'kip')
    if (this.rig.rising) this.target = this.skeleton()
    this.rig.step(this.target)
    compliance(this)
    if (this.roll && this.drop) {
      if (this.rig.kind === 'roll') checkRoll(this)
      else this.roll = null
    }
    const now = this.rig.pose()
    this.previousPose = this.pose
    this.distance += Math.hypot(now.hip.x - this.pose.hip.x, now.hip.z - this.pose.hip.z)
    this.pose = now
    this.drive.observe(this)
    // Stop driving the root through obstructions if the physical pelvis
    // cannot follow. No rigid body is moved by this feedback.
    if (!this.drop && !this.chute) {
      const dx = now.hip.x - this.x,
        dz = now.hip.z - this.z,
        L = Math.hypot(dx, dz)
      if (L > 0.39 * this.scale && !this.exitSeat && this.jumpT < 0 && this.crouch < 0.05) {
        const closing = -(dx * this.vx + dz * this.vz) / L
        this.x += dx * 0.34
        this.z += dz * 0.34
        if (closing > 0) {
          this.vx += (dx * closing) / L
          this.vz += (dz * closing) / L
        }
      }
    }
    this.reference.read(now, this.rig.world.contacts, this.t, this.scale)
  }
}
