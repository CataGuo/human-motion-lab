import { Vector3 as V, Quaternion as Q, Euler } from 'three'
import { PalmSolver } from './palm.js'
import { centerVelocity, rollDrive } from './roll-motion.js'
import { rolling } from './roll.js'
import { setupAnatomy, couple, restoring, projectLimits } from './joint-model.js'
import { boundMotor } from './muscles.js'
import { syncFurniture } from './office.js'
import { risingTarget } from './rise.js'
import { Outcome } from './reference.js'
import { install, elevation } from './terrain.js'
import * as C from 'cannon-es'
import { find, mu, zones, tiles, ground } from './land.js'
const X = new V(1, 0, 0),
  Y = new V(0, 1, 0),
  Z = new V(0, 0, 1),
  pi = Math.PI
const rot = (a, v) => new Q().setFromAxisAngle(a, v),
  clip = (x, a, b) => Math.max(a, Math.min(x, b))
const vec = (p) => new V().copy(p),
  quat = (b) => new Q().copy(b.quaternion)
const move = (p, q, x, y, z) => new V(x, y, z).applyQuaternion(q).add(p)
const at = (b, x, y, z) => move(b.position, quat(b), x, y, z)
const local = (b, p) => b.pointToLocalFrame(new C.Vec3(p.x, p.y, p.z))
const cq = (a, b) => {
  const q = a.clone().multiply(b.clone().invert())
  return new V(q.x, q.y, q.z).multiplyScalar(2 * Math.sign(q.w))
}
const surface = (f) => new C.Material({ friction: f, restitution: 0.01 })
const cv = (v) => new C.Vec3(v.x, v.y, v.z)
function cmd(p, s) {
  const map = {}
  const set = (name, pos, q) => (map[name] = { pos, q })
  set('pelvis', p.hip, p.pelvis)
  set('torso', move(p.hip, p.body, 0, 0.31 * s, 0), p.body)
  set('head', move(p.hip, p.body, 0, 0.739 * s, -0.014 * s), p.headQ || p.body)
  const align = (a, b, base = p.yaw) => {
    const v = a.clone().sub(b).normalize().applyQuaternion(base.clone().invert())
    return base
      .clone()
      .multiply(rot(X, Math.atan2(v.z, v.y)))
      .multiply(rot(Z, -Math.asin(clip(v.x, -1, 1))))
  }
  for (let i = 0; i < 2; i++) {
    const a = p.arms[i],
      l = p.legs[i]
    const upQ = align(a.shoulder, a.elbow)
    if (a.waveWeight) upQ.slerp(a.upperQ, a.waveWeight)
    set('upper' + i, vec(a.shoulder).lerp(a.elbow, 0.5), upQ)
    set('fore' + i, vec(a.elbow).lerp(a.wrist, 0.5), a.q)
    set('hand' + i, move(a.wrist, a.handQ, 0, -0.067 * s, 0), a.handQ)
    set('thigh' + i, vec(l.socket).lerp(l.knee, 0.5), align(l.socket, l.knee, l.heading))
    set('shin' + i, vec(l.knee).lerp(l.ankle, 0.5), align(l.knee, l.ankle, l.heading))
    set('shoe' + i, move(l.ankle, l.footQ, 0, -0.049 * s, -0.05 * s), l.footQ)
  }
  return map
}
export class Rig {
  constructor(h, p) {
    this.h = h
    this.supported = true
    this.lateral = 0
    this.s = h.scale
    this.c = h.cfg
    this.age = 0
    this.active = true
    this.world = new C.World({ gravity: new C.Vec3(0, -9.81, 0) })
    const w = this.world,
      s = this.s
    w.solver = this.palms = new PalmSolver(this)
    w.solver.iterations = 13
    w.defaultContactMaterial.contactEquationStiffness = 2e5
    w.broadphase = new C.SAPBroadphase(w)
    w.broadphase.axisIndex = 0
    this.props = []
    this.b = {}
    this.parts = []
    this.joints = []
    this.state = cmd(p, s)
    this.toeLoad = 0
    this.toeBend = [0, 0]
    this.lastFeet = [0, 0]
    this.traction = 0.81
    this.off = false
    this.shock = 0
    this.reaction = 0
    this.load = 0
    this.rescue = null
    this.brace = 0
    this.recovered = 0
    this.skid = null
    this.moveLabel = ''
    this.footTravel = 0
    this.handDown = false
    this.seatedHit = false
    this.opening = 0
    this.stress = 0
    this.surface = zones[3]
    this.stepping = [0, 0]
    this.lastStrike = [-1, -1]
    this.flight = [0, 0]
    this.pressure = [0, 0]
    const floor = (this.floor = new C.Body({ mass: 0, shape: new C.Plane(), material: surface(1) }))
    floor.quaternion.setFromEuler(-pi / 2, 0, 0)
    w.addBody(floor)
    this.retile()
    install(this, C)
    const part = (key, mass, r, length, half = 0) => {
      const target = this.state[key],
        b = new C.Body({
          mass: (this.c.weight * mass) / 72,
          linearDamping: 0.14,
          angularDamping: 0.51,
          material: surface(0.46),
          collisionFilterGroup: 2,
          collisionFilterMask: 1,
        })
      b.key = key
      b.position.copy(target.pos)
      b.quaternion.copy(target.q)
      b.half = half * s
      if (key.startsWith('shoe')) {
        b.addShape(new C.Box(new C.Vec3(0.05 * s, 0.035 * s, 0.067 * s)), new C.Vec3(0, 0, 0.055 * s))
        b.addShape(
          new C.Box(new C.Vec3(0.062 * s, 0.032 * s, 0.071 * s)),
          new C.Vec3(0, -0.003 * s, -0.083 * s)
        )
      } else {
        for (let offset of length ? [-length, 0, length] : [0])
          b.addShape(
            new C.Sphere((key === 'torso' && offset < 0 ? 0.102 : r) * s),
            new C.Vec3(0, offset * s, 0)
          )
      }
      w.addBody(b)
      this.parts.push(b)
      return (this.b[key] = b)
    }
    const joint = (a, b, pivot, ranges, type) => {
      const c = new C.PointToPointConstraint(a, local(a, pivot), b, local(b, pivot))
      for (const eq of c.equations) eq.setSpookParams(3e5, 4, 0.005)
      w.addConstraint(c)
      this.joints.push({ a, b, ranges, type, pivot: c.pivotB, base: c.pivotA })
    }
    this.pelvis = part('pelvis', 10, 0.126, 0)
    this.body = part('torso', 22, 0.14, 0.107)
    this.head = part('head', 5, 0.124, 0)
    joint(
      this.pelvis,
      this.body,
      move(p.hip, p.body, 0, 0.113 * s, 0),
      [
        [-0.89, 0.35],
        [-0.62, 0.62],
        [-0.37, 0.37],
      ],
      'waist'
    )
    joint(
      this.body,
      this.head,
      move(p.hip, p.body, 0, 0.573 * s, 0),
      [
        [-0.72, 0.66],
        [-1.1, 1.1],
        [-0.5, 0.5],
      ],
      'neck'
    )
    for (let i = 0; i < 2; i++) {
      const a = p.arms[i],
        l = p.legs[i]
      const arm = part('upper' + i, 2.1, 0.058, 0.103, 0.157),
        fore = part('fore' + i, 1.45, 0.047, 0.092, 0.1395)
      const hand = part('hand' + i, 0.55, 0.043, 0.037)
      const thigh = part('thigh' + i, 7.85, 0.083, 0.148, 0.228),
        shin = part('shin' + i, 4.35, 0.063, 0.164, 0.229),
        shoe = part('shoe' + i, 1.2, 0.05, 0)
      joint(
        this.body,
        arm,
        a.shoulder,
        [
          [-1.29, 2.94],
          [-1.35, 1.35],
          [-2.33, 2.33],
        ],
        'shoulder'
      )
      joint(
        arm,
        fore,
        a.elbow,
        [
          [-0.06, 2.64],
          [-1.45, 1.45],
          [-0.17, 0.17],
        ],
        'elbow'
      )
      joint(
        fore,
        hand,
        a.wrist,
        [
          [-1.29, 1.15],
          [-0.3, 0.3],
          [-0.47, 0.47],
        ],
        'wrist'
      )
      joint(
        this.pelvis,
        thigh,
        l.socket,
        [
          [-0.54, 2.17],
          [-0.66, 0.66],
          [-0.81, 0.81],
        ],
        'hip'
      )
      joint(
        thigh,
        shin,
        l.knee,
        [
          [-2.63, 0.045],
          [-0.26, 0.26],
          [-0.12, 0.12],
        ],
        'knee'
      )
      joint(
        shin,
        shoe,
        l.ankle,
        [
          [-0.68, 0.38],
          [-0.26, 0.26],
          [-0.29, 0.29],
        ],
        'ankle'
      )
    }
    setupAnatomy(this)
    const factor = this.c.weight / this.parts.reduce((n, b) => n + b.mass, 0)
    this.parts.forEach((b) => {
      b.mass *= factor
      b.updateMassProperties()
    })
    this.step(p, true)
    for (let j = 0; j < 15; j++) this.step(p, true)
  }
  retile() {
    if (this.terrain) this.world.removeBody(this.terrain)
    const b = (this.terrain = new C.Body({ mass: 0, material: surface(1) }))
    const a = zones[2]
    b.position.set(a.x, 0, a.z)
    for (const { w, d, h, x, z } of tiles(this.c)) {
      if (h > 0.002)
        b.addShape(new C.Box(new C.Vec3(w * 0.5, h * 0.5, d * 0.5)), new C.Vec3(x - a.x, h * 0.5, z - a.z))
    }
    if (b.shapes.length) this.world.addBody(b)
    this.relief = this.c.rough
  }
  add(type, pos, size, q, mass = 0) {
    const b = new C.Body({ mass, material: surface(0.65), linearDamping: 0.21, angularDamping: 0.44 })
    b.position.copy(pos)
    b.quaternion.copy(q)
    b.kind = type
    if (type === 'stool') {
      b.addShape(new C.Box(new C.Vec3(0.236, 0.036, 0.155)), new C.Vec3(0, 0.115, 0))
      for (const x of [-0.188, 0.188])
        for (const z of [-0.112, 0.112])
          b.addShape(new C.Box(new C.Vec3(0.026, 0.133, 0.026)), new C.Vec3(x, -0.017, z))
    } else b.addShape(new C.Box(new C.Vec3(...size.map((x) => x / 2))))
    this.world.addBody(b)
    this.props.push({ type, b, size, start: pos.clone() })
    return b
  }
  trigger(kind) {
    const h = this.h
    if (h.drop) return
    if (kind === 'limp') {
      this.rescue = null
      this.release(kind)
      return
    }
    if (kind === 'slip') {
      this.off = !this.off
      this.hill.material.friction =
        this.floor.material.friction =
        this.terrain.material.friction =
          this.off ? 0 : 1
      h.event = this.off ? '地面摩擦关闭' : '地面摩擦恢复'
      return
    }
    const q = h.pose.yaw,
      f = new V(0, 0, -1).applyQuaternion(q)
    const base = vec(h.pose.hip)
    base.y = 0
    const edge = Math.max(...h.pose.legs.map((l) => l.ankle.clone().sub(base).dot(f)), 0)
    const start = edge + 0.32 * this.s
    const center = base.clone().addScaledVector(f, start + 0.15)
    if (this.props.some((o) => !o.b.mass && vec(o.b.position).distanceTo(center) < 0.4)) {
      h.event = '此处已有障碍物'
      return
    }
    for (let i = 0; i < (kind === 'stairs' ? 3 : 1); i++) {
      const d = kind === 'trip' ? 0.15 : 0.316
      const pos = vec(base).addScaledVector(f, start + i * 0.316 + d / 2)
      const height = kind === 'stairs' ? 0.17 * (i + 1) : kind === 'stool' ? 0.31 : 0.145
      pos.y = height / 2 + ground(pos.x, pos.z, h.cfg)
      this.add(kind, pos, [kind === 'stool' ? 0.47 : 1.64, height, d], q, kind === 'stool' ? 2.4 : 0)
    }
    h.event = { stairs: '前方新增台阶', stool: '前方新增可动板凳', trip: '前方新增固定障碍' }[kind]
  }
  balance(kind) {
    if (this.h.drop || this.rescue) return
    if (kind === 'squat' || this.h.drive.budget < 0.52) {
      this.release(kind)
      return
    }
    const h = this.h,
      ice = kind === 'ice' || kind === 'slip'
    const dir = new V(h.vx, 0, h.vz)
    if (dir.length() < 0.06) dir.set(0, 0, -1).applyQuaternion(h.pose.yaw)
    dir.normalize()
    const side = new V(-dir.z, 0, dir.x)
    const sep = vec(this.b.shoe0.position).sub(this.b.shoe1.position).dot(dir)
    const lead = sep > 0 ? 0 : 1
    const slipOut = ice
      ? clip(
          (0.75 - Math.abs(sep)) * 0.81 + Math.abs(h.drive.lat) * 0.34 + Math.abs(this.lateral) * 0.23,
          0.1,
          0.86
        )
      : 0
    const range = clip(0.26 + 1.32 * (h.flex - 1), 0.1, 1)
    const opening = clip(range * slipOut * 1.44, 0, 1)
    const profile = ice ? 'slide' : 'step'
    this.rescue = { kind, dir, side, lead, profile, start: h.t, v: h.v, age: 0, opening, ice }
    this.moveLabel = ice ? '足部滑移' : '重心偏移'
    this.savedPhase = h.phase
    h.drive.unstable = null
  }
  react() {
    const a = this.rescue,
      h = this.h
    if (!a || h.drop) return
    a.age = h.t - a.start
    const power = clip(h.drive.budget, 0.4, 6)
    const attempt = clip((a.age - 0.071) / 0.18, 0, 1)

    const grip = clip(this.traction + 0.19, 0.14, 1.3)
    const speedRatio = a.v / Math.max(1.05, Math.sqrt(power) * 1.95)
    let required = (a.ice ? 1.36 : a.kind === 'cut' ? 1.14 : 1.19) + 0.29 * speedRatio
    if (a.kind === 'rough') required += this.c.rough * 2
    if (a.kind === 'stairs' || a.kind === 'trip') required += 0.64
    if (a.kind === 'slip') required += 1.65
    const spread = Math.abs(this.b.shoe0.position.x - this.b.shoe1.position.x)
    const avail =
      power * 0.83 +
      0.19 * grip -
      0.19 * h.posture +
      clip(0.09 * (spread - 0.25) - 0.15 * Math.abs(this.lateral), -0.32, 0.09)
    if (a.kind === 'cut') required += 0.42 * h.drive.turnDebt
    const correction = Math.min(1, avail / required)
    this.brace = attempt * Math.min(1.15, 0.6 + power * 0.18)

    if (a.age > 0.075)
      this.moveLabel = a.age < 0.265 ? '张臂 · 压低重心' : a.opening > 0.5 ? '侧跨收腿' : '跨步回收'
    const span = vec(this.b.shoe0.position).sub(this.b.shoe1.position)
    this.opening = Math.max(this.opening, Math.abs(span.dot(a.side)))
    const d = vec(this.b['shoe' + a.lead].position).sub(this.pelvis.position)
    this.footTravel = Math.max(this.footTravel, d.dot(a.dir))
    if (
      avail < required &&
      a.age > (a.kind === 'cut' ? 0.106 + 0.069 * correction : 0.26 + 0.12 * correction)
    ) {
      this.skid = a
      this.release(a.kind)
      this.rescue = null
      return
    }
    if (a.age > 0.43) {
      this.brace *= clip(1 - (a.age - 0.43) / 0.34, 0, 1)
      if (a.age > 0.78) {
        this.rescue = null
        this.brace = 0
        this.recovered++
        this.until = h.t + 1.65
        this.moveLabel = '恢复平衡'
        this.stress = 0
        h.drive.unstable = null
        h.drive.load = 0
        this.cool = h.t + 1.3
      }
    }
  }
  bracePose(p) {
    const a = this.rescue
    if (!a) return
    const k = this.brace,
      s = this.s
    const power = clip(this.h.drive.budget, 1, 5)
    const fade = clip((a.age - 0.43) / 0.34, 0, 1)
    const skid = (1 - Math.cos(Math.PI * clip(a.age / 0.38, 0, 1))) * 0.5 * (1 - fade)
    const lateral = 0.058 + 0.414 * a.opening
    const front = clip(a.v * 0.21, 0.34, 0.72)
    const torsoDip = clip(k * 0.19 + skid * (a.ice ? 0.16 : 0.018), 0, 0.32)
    p.hip.y -= s * torsoDip
    const outSign = this.lateral > 0 ? 1 : -1
    p.body
      .multiply(rot(X, a.ice ? (0.78 - 0.34 * a.opening) * skid - 0.2 * k : -0.2 * k))
      .multiply(rot(Z, 0.22 * k * outSign * (a.kind === 'cut' ? 0.2 : 1)))
    for (let i = 0; i < 2; i++) {
      const sign = i ? 1 : -1,
        lead = i === a.lead,
        l = p.legs[i],
        arm = p.arms[i]
      const w = a.ice ? skid * clip(1.3 - 0.2 * power, 0.33, 1) : 0
      const target = vec(p.hip)
        .addScaledVector(a.side, s * sign * (0.13 + lateral))
        .addScaledVector(a.dir, s * (lead ? front : 0.41 - 0.77 * a.opening))
      l.ankle.x += (target.x - l.ankle.x) * w
      l.ankle.z += (target.z - l.ankle.z) * w
      l.ankle.y += (0.085 * s + l.level - l.ankle.y) * w
      const step = Math.sin(Math.PI * clip((a.age - 0.165) / 0.39, 0, 1)) * k
      if (lead) {
        l.ankle.y += 0.205 * step * s
        l.ankle.addScaledVector(a.side, sign * step * s * 0.26)
        l.ankle.addScaledVector(a.dir, s * step * (a.ice ? -0.32 : 0.29))
      }
      const link = l.ankle.clone().sub(l.socket),
        len = link.length(),
        unit = link.normalize()
      const pole = new V(0, 0, -1).applyQuaternion(p.yaw)
      pole.addScaledVector(unit, -unit.dot(pole)).normalize()
      const knee = vec(l.socket)
        .lerp(l.ankle, 0.5)
        .addScaledVector(pole, Math.sqrt(Math.max(0.0001, (s * 0.454) ** 2 - (len / 2) ** 2)))
      l.knee.lerp(knee, clip(k + w, 0, 1))
      arm.shoulder.copy(move(p.hip, p.body, sign * 0.215 * s, 0.496 * s, 0))
      const q = p.body
        .clone()
        .multiply(rot(Z, sign * (1.23 + 0.31 * Math.sin(a.age * 10 + sign))))
        .multiply(rot(X, (a.ice ? -0.45 : 0.72) + sign * 0.48 * Math.cos(a.age * 9)))
      const blend = clip(k * 1.3, 0, 1)
      arm.elbow.lerp(move(arm.shoulder, q, 0, -0.314 * s, 0), blend)
      arm.q.slerp(q.multiply(rot(X, 0.42)), blend)
      arm.wrist.copy(move(arm.elbow, arm.q, 0, -0.279 * s, 0))
      arm.handQ.slerp(arm.q, blend)
    }
  }
  release(kind) {
    if (this.h.drop) return
    this.h.chute = null
    this.h.exitSeat = 0
    this.kind = kind
    this.active = kind !== 'limp'
    this.h.drop = this
    this.h.drag = null
    this.sitting = this.h.sit > 0.5
    this.age = 0
    this.startTime = this.h.t
    this.moveLabel = ''
    this.h.event = this.active ? '失衡 · 反射延迟中' : '主动支撑已解除'
    this.spawnYaw = this.h.pose.yaw
    this.guardDir = null
    this.guardTurn = 0
    this.guardFront = 0
  }
  servo(b, old, t, k) {
    const j = b.key,
      shoe = j.startsWith('shoe')
    // No positional shoe servos. Ankle torque and leg contacts drive the foot.
    if (!shoe) {
      const goal = vec(old.pos).lerp(t.pos, k)
      const speed = vec(t.pos).sub(old.pos).multiplyScalar(100)
      const corr = goal.sub(b.position).multiplyScalar(4200).addScaledVector(speed.sub(b.velocity), 111)
      corr.y += 9.81 * 0.93
      const cap = this.rising?.rollExit
        ? Math.min(64, 36 + 17 * this.h.drive.budget)
        : 125 * (this.h.jumpT >= 0 ? Math.min(1.8, this.h.drive.budget) : this.h.drive.budget)
      corr.clampLength(0, cap).multiplyScalar(b.mass)
      if (this.rising && j.startsWith('hand')) this.palms.yieldToSupport(b, corr)
      b.force.vadd(cv(corr), b.force)
    }
    const spin = cq(t.q, old.q).multiplyScalar(100)
    const ankleSettle =
      shoe && !this.h.drop && this.h.jumpT < 0 && !this.h.chute && this.h.sit < 0.05 && this.h.crouch < 0.05
        ? (1 - this.h.blend) * clip(1 - Math.abs(this.h.turn) / 0.5, 0, 1)
        : 0
    const torque = cq(old.q.clone().slerp(t.q, k), quat(b))
      .multiplyScalar(shoe ? 5800 + ankleSettle * 8000 : 2090)
      .addScaledVector(spin.sub(b.angularVelocity), shoe ? 123 + ankleSettle * 40 : 69)
      .clampLength(0, (shoe ? 3950 : 510) * this.h.drive.budget)
    this.torque(b, torque)
  }
  torque(b, v) {
    const local = b.vectorToLocalFrame(cv(v))
    local.vmul(b.inertia, local)
    const joint = this.chain[b.key]
    let tau = b.vectorToWorldFrame(local)
    if (joint) {
      const parent = joint.a,
        requested = parent.vectorToLocalFrame(tau)
      const spin = parent.vectorToLocalFrame(b.angularVelocity.vsub(parent.angularVelocity))
      boundMotor(joint, requested, spin, this.h.power)
      tau = parent.vectorToWorldFrame(requested)
      // Absolute tracking is externally stabilised. Countertorques of passive
      // joints and the underactuated fall response act on both segments.
    }
    b.torque.vadd(tau, b.torque)
  }
  limits(j) {
    const { a, b, type } = j,
      qa = quat(a)
    const omega = vec(b.angularVelocity).sub(a.angularVelocity)
    const accel = restoring(j, omega, qa).clone()
    j.passive.copy(accel).applyQuaternion(qa.clone().invert())
    const damping = this.h.drop ? 4.8 : 1.8
    if (this.h.drop && !this.rising && this.active && this.age > 0.115 && this.age < 1.36) {
      const guard = clip((this.age - 0.115) * 4.5, 0, 1) * Math.min(2.4, this.h.drive.budget)
      const side = b.key.endsWith('0') ? -1 : 1
      const front = this.guardFront
      const goals = {
        shoulder: [0.32 + 1.08 * front, 0, side * 0.44],
        elbow: [0.38, 0, 0],
        neck: [-0.26, 0, 0],
        waist: [-0.26, this.guardTurn, 0],
        hip: [0.62, 0, side * 0.13],
        knee: [-0.86, 0, 0],
        wrist: [-0.32, 0, 0],
      }
      if (type === 'neck') {
        const fwd = new V(0, 0, -1).applyQuaternion(qa)
        const horizon = Math.hypot(fwd.x, fwd.z)
        const down = clip(-this.body.velocity.y / 3, 0, 1)
        goals.neck[0] = clip(Math.atan2(-down, 1) - Math.atan2(fwd.y, horizon), -0.55, 0.4)
      }
      if (goals[type])
        accel.addScaledVector(
          cq(qa.clone().multiply(new Q().setFromEuler(new Euler(...goals[type]))), quat(b)),
          guard * (type === 'shoulder' ? 116 : 60)
        )
    }
    if (
      this.h.drop &&
      this.active &&
      this.tripLeg != null &&
      this.age > 0.066 &&
      this.age < 0.34 &&
      (type === 'knee' || type === 'hip') &&
      b.key.endsWith(String(this.tripLeg))
    ) {
      const angle = type === 'hip' ? (this.raise ? 1.18 : 0.1) : this.raise ? -1.75 : -0.28
      accel.addScaledVector(
        cq(qa.clone().multiply(rot(X, angle)), quat(b)),
        96 * Math.min(this.h.drive.budget, 2)
      )
    }
    if (type === 'wrist' && this.h.drop) accel.addScaledVector(cq(qa, quat(b)), 42)
    accel.addScaledVector(omega, -damping).clampLength(0, 940)
    const tl = b.vectorToLocalFrame(cv(accel))
    tl.vmul(b.inertia, tl)
    const force = b.vectorToWorldFrame(tl)
    b.torque.vadd(force, b.torque)
    a.torque.vsub(force, a.torque)
  }
  support(p, init) {
    const h = this.h
    let collision = null
    const feet = new Set(),
      contacts = [0, 0]
    for (const eq of this.world.contacts) {
      const a = eq.bi.key ? eq.bi : eq.bj,
        b = eq.bi.key ? eq.bj : eq.bi
      if (!a.key || b.key) continue
      const i = +a.key.slice(-1)
      const upNormal = (a === eq.bi ? -1 : 1) * eq.ni.y
      if (
        a.key.startsWith('shoe') &&
        (b === this.floor ||
          b === this.terrain ||
          b === this.hill ||
          (['deck', 'slide'].includes(b.kind) && upNormal > 0.45))
      ) {
        feet.add(i)
        contacts[i]++
        if (h.drive.air && h.drive.vy < 0 && upNormal > 0.55) {
          const offset = a === eq.bi ? eq.ri : eq.rj
          const y = a.position.y + offset.y
          if (Math.abs(y - h.floorY) > 0.065) {
            h.baseY = h.floorY = y
            h.drive.startY = y + 0.97 * h.scale
          }
        }
      }
      if (
        b.kind &&
        !['hill', 'deck', 'bench', 'slide', 'rail', 'chair', 'desk'].includes(b.kind) &&
        (a.key.startsWith('shin') || a.key.startsWith('shoe'))
      ) {
        const force = Math.abs(eq.multiplier)
        if (b.kind !== 'stool' || force > 300) {
          collision = b.kind
          this.tripLeg = i
          this.raise = p.legs[i].swing > 0 && p.legs[i].swing < 0.52
        }
      }
    }
    if (h.drop || init || this.rising) return
    if (h.chute) {
      this.surface = { id: 'chute', name: '冰滑梯' }
      this.traction = 0.045 * this.c.skin
      this.supported = feet.size > 0
      return
    }
    this.supported = feet.size > 0 || (h.jumpT >= 0 && this.lastFeet.some((v) => v > 0.03))
    const right = new V(1, 0, 0).applyQuaternion(p.yaw)
    const com = new V(),
      velocity = new V()
    for (const b of this.parts) {
      com.addScaledVector(b.position, b.mass / this.c.weight)
      velocity.addScaledVector(b.velocity, b.mass / this.c.weight)
    }
    const base = new V()
    if (feet.size) {
      for (const i of feet) base.addScaledVector(this.b['shoe' + i].position, 1 / feet.size)
      const xcom = com.clone().addScaledVector(velocity, Math.sqrt(Math.max(0.2, com.y) / 9.81))
      this.lateral = xcom.sub(base).dot(right)
    }
    if (this.h.t > (this.until || 0) && !this.rescue) this.moveLabel = ''
    if (h.reference.fallen && !h.drop) {
      this.release('cut')
      return
    }
    if (h.drive.unstable && this.supported && !this.rescue) {
      this.balance(h.drive.unstable)
      return
    }
    const s = this.s
    for (let i = 0; i < 2; i++) {
      if (!feet.has(i)) {
        this.flight[i]++
        continue
      }
      if (
        this.flight[i] > 6 &&
        h.v > 0.22 &&
        h.jumpT < 0 &&
        h.sit < 0.15 &&
        h.t - this.lastStrike[i] > 0.28 &&
        h.t - (h.contacts.at(-1) ?? -1) > 0.16
      ) {
        h.count++
        h.contacts.push(h.t)
        this.lastStrike[i] = h.t
      }
      this.flight[i] = 0
    }
    if (collision && h.v > (collision === 'stool' ? 2.7 : 0.4)) {
      if (!this.rescue) {
        if (h.drive.budget >= 2.3) this.balance(collision)
        else this.release(collision)
      }
      return
    } else this.tripLeg = null
    let need = 0
    for (const i of feet) {
      const b = this.b['shoe' + i],
        z = find(b.position.x, b.position.z)
      const coeff = this.off ? 0 : mu(z, this.c) * this.c.shoe
      const leg = p.legs[i]
      const prev = this.stepping[i]
      if (typeof prev === 'number' || prev.id !== z.id) {
        const delta = Math.abs((prev.mu ?? 0.81) - coeff)
        if (typeof prev !== 'number') this.stress += delta * h.v * h.v * 0.079
        this.stepping[i] = { id: z.id, mu: coeff }
      }
      this.surface = z
      this.traction = coeff
      const rough = z.id === 'rough' ? this.c.rough * 7.2 + Math.abs(leg.angle - leg.pitch) * 0.55 : 0
      const partial = contacts[i] < 2 && z.id === 'rough' ? 0.22 : 0
      const transfer =
        Math.min(0.74, 0.014 * h.v + 0.04 * h.v * h.v + (z.id === 'ice' && h.v > 1.44 ? 0.22 : 0)) +
        Math.abs(h.turn) * 0.012 * Math.min(h.v, 4) +
        rough +
        partial
      need = Math.max(need, transfer - coeff)
    }
    this.load = need
    if (this.off && h.v > 0.3) need = Math.max(need, 0.43 + h.v * 0.3)
    this.stress = Math.max(0, this.stress + 0.01 * (need * 5.4 - (need < 0.015 ? 1.35 : 0.17)))
    const slippery = this.surface.id === 'ice' && h.v > 1.48
    if (this.stress > (slippery ? 0.61 : 1) - 0.18 * h.posture && h.sit < 0.4 && h.t > (this.cool || 0))
      this.balance(this.off ? 'slip' : this.surface.id)
  }
  step(p, init = false) {
    const h = this.h,
      w = this.world
    if (h.drop) this.age += 0.01
    if (this.resting) {
      if (this.slide && this.off) {
        for (const b of this.parts) {
          b.wakeUp()
          b.velocity.copy(this.slide)
        }
        this.resting = false
        this.calm = 0
        this.slide = null
      } else if (this.props.some((p) => p.type === 'stool' && p.b.velocity.length() > 0.06)) {
        for (let i = 0; i < 2; i++) w.step(0.005)
        if (this.parts.some((b) => b.sleepState !== C.Body.SLEEPING)) {
          this.resting = false
          this.calm = 0
        }
      }
      if (this.resting) {
        this.palms.begin()
        return
      }
    }
    if (this.rescue) {
      this.react()
      this.bracePose(p)
    }
    if (this.relief !== this.c.rough) this.retile()
    syncFurniture(this, p, C)
    if (!h.office && h.sit > 0.58 && !this.seat) {
      const pos = move(
        new V(h.x, 0, h.z),
        p.yaw,
        0,
        (h.office ? h.office.seat - 0.0325 : 0.325) * this.s,
        0.076 * this.s
      )
      pos.y += h.floorY
      this.seat = this.add('bench', pos, [0.58 * this.s, 0.065 * this.s, 0.43 * this.s], p.yaw)
    } else if ((h.sit < 0.58 || h.office) && this.seat && (!h.drop || this.rising)) {
      w.removeBody(this.seat)
      this.props = this.props.filter((x) => x.b !== this.seat)
      this.seat = null
    }
    if (this.seat && !h.drop) {
      this.seat.position.y = h.floorY + (h.office ? h.office.seat - 0.0325 : 0.325) * this.s
      this.seat.aabbNeedsUpdate = true
    }
    const target = this.rising ? risingTarget(h, cmd(p, this.s)) : h.drop ? null : cmd(p, this.s)
    if (h.drop) {
      this.isSupported = w.contacts.some((c) => !!c.bi.key !== !!c.bj.key && Math.abs(c.ni.y) > 0.36)
      this.driftVelocity = new C.Vec3()
      for (const b of this.parts)
        this.driftVelocity.addScaledVector(b.mass / this.c.weight, b.velocity, this.driftVelocity)
    }
    const toe = [0, 0],
      loads = [0, 0]
    this.palms.begin()
    for (let step = 0; step < 2; step++) {
      for (const b of this.parts) {
        b.material.friction =
          (b.key.startsWith('shoe') ? this.c.shoe : this.c.skin) *
          mu(find(b.position.x, b.position.z), this.c)
        if (target) this.servo(b, this.state[b.key], target[b.key], step * 0.5)
      }
      couple(this)
      // In ungrounded jump flight remove the net motor thrust; internal
      // pose changes remain possible. Gravity and collision impulses remain.
      if (target && this.rising?.rollExit) {
        const loaded = w.contacts.some((c) => !!c.bi.key !== !!c.bj.key && Math.abs(c.ni.y) > 0.36)
        const sum = new C.Vec3()
        for (const b of this.parts) sum.vadd(b.force, sum)
        const a = sum.scale(1 / this.c.weight)
        const drive = rollDrive(this)
        const up = this.rising
        const vy = this.parts.reduce((sum, b) => sum + (b.velocity.y * b.mass) / this.c.weight, 0)
        const brake = Math.max(0, vy - 1.45 * (1 - up.extend ** 4)) * 22
        const y = loaded ? clip(a.y, -4, Math.max(0, 9.81 + Math.min(5, 4 * this.h.drive.budget) - brake)) : 0
        for (const b of this.parts) {
          b.force.x += b.mass * (drive.x - a.x)
          b.force.z += b.mass * (drive.z - a.z)
          b.force.y -= b.mass * (a.y - y)
        }
      } else if (target && !h.drop && h.t - this.strideTransfer < 0.22) {
        // A newly loaded foot cannot instantaneously cancel the velocity
        // error between the old tuck and the next gait target.
        const net = new V()
        for (const b of this.parts) net.add(b.force)
        net.y = 0
        const limit = Math.max(0, this.traction) * 9.81 * this.c.weight
        const load = this.lastFeet[0] + this.lastFeet[1]
        const share = Math.min(1, (h.t - this.strideTransfer) / 0.22)
        const excess = net.clone().sub(net.clone().clampLength(0, load > 0.001 ? limit : 0))
        for (const b of this.parts)
          b.force.addScaledVector((-b.mass * (1 - share * share)) / this.c.weight, excess, b.force)
      } else if (target && this.rising && !this.rising.airborne) {
        const u = this.rising
        const free = !w.contacts.some((c) => !!c.bi.key !== !!c.bj.key)
        // Remove net vertical thrust whenever unsupported. If hands are
        // bearing weight, use a small compliance load to keep contact.
        if (free || (u.sweep && u.progress > 0 && u.progress < 1)) {
          const total = this.parts.reduce((sum, b) => sum + b.force.y, 0)
          const lift = free ? 0 : Math.min(total / this.c.weight, 7.4)
          for (const b of this.parts) b.force.y -= b.mass * (total / this.c.weight - lift)
        }
      }
      if (
        target &&
        ((h.drive.air && (h.drive.measuring || !this.supported) && !this.rising) || this.rising?.airborne)
      ) {
        const thrust = new C.Vec3()
        for (const b of this.parts) thrust.vadd(b.force, thrust)
        for (const b of this.parts) b.force.addScaledVector(-b.mass / this.c.weight, thrust, b.force)
      }
      if (h.drop && this.active && !this.rising && this.age < 1.36) this.orientGuard()
      for (const j of this.joints) this.limits(j)
      if (h.drop && h.roll && this.kind === 'roll') rolling(this)
      if (h.drop && !this.rising && this.active && this.age < 0.79) {
        if (this.age > 0.082) this.reach()
        if (this.skid?.ice) this.slidingFeet()
      }
      for (let i = 0; i < 2; i++) {
        const shoe = this.b['shoe' + i],
          angle = this.toeBend[i]
        shoe.shapeOrientations[1].setFromAxisAngle(new C.Vec3(1, 0, 0), angle)
        shoe.shapeOffsets[1].set(
          0,
          (-0.003 + 0.071 * Math.sin(angle)) * this.s,
          (-0.012 - 0.071 * Math.cos(angle)) * this.s
        )
      }
      for (const b of this.parts)
        b.linearDamping = (h.drive.air && !h.drop) || (h.drop && h.roll) || this.rising?.rollExit ? 0 : 0.14
      w.step(0.005)
      this.palms.sample(0.005)
      // Projecting joint bounds must not translate the free body in flight.
      const airborne =
        ((h.drive.air && !h.drop) || !!this.rising) && !w.contacts.some((c) => !!c.bi.key !== !!c.bj.key)
      const before = airborne ? new C.Vec3() : null
      if (airborne)
        for (const b of this.parts) before.addScaledVector(b.mass / this.c.weight, b.position, before)
      projectLimits(this)
      if (airborne) {
        for (const b of this.parts) before.addScaledVector(-b.mass / this.c.weight, b.position, before)
        for (const b of this.parts) {
          b.position.vadd(before, b.position)
          b.aabbNeedsUpdate = true
        }
      }
      for (const b of this.parts) {
        const speed = b.angularVelocity.length(),
          cap = h.drop ? (b.mass < 2 ? 18 : 13) : 26
        if (speed > cap) b.angularVelocity.scale(cap / speed, b.angularVelocity)
        if (h.drop && !h.roll && !this.rising && this.age > 0.58)
          b.angularVelocity.scale(0.962, b.angularVelocity)
        if (this.isSupported && h.drop && !h.roll && !this.rising && this.age > 1.18) {
          // Dissipate velocity relative to the mass center once external
          // support persists. Do not erase common translation on a slick floor.
          const drag = clip((this.age - 1.18) * 0.105, 0, 0.105)
          b.velocity.lerp(this.driftVelocity, drag, b.velocity)
          b.angularVelocity.scale(1 - drag, b.angularVelocity)
        }
      }
      for (const c of w.contacts) {
        if (c.bi.key && c.bj.key) continue
        if (h.drop) {
          const member = c.bi.key || c.bj.key || ''
          if (member.startsWith('hand')) this.handDown = true
          if (
            member === 'pelvis' &&
            this.head.position.y - this.pelvis.position.y > 0.25 * this.s &&
            Math.abs(c.multiplier) > 2
          )
            this.seatedHit = true
        }
        const foot = c.bi.key?.startsWith('shoe') ? c.bi : c.bj.key?.startsWith('shoe') ? c.bj : null
        if (foot && (c.bi === foot ? -1 : 1) * c.ni.y > 0.65) {
          const i = +foot.key.slice(-1),
            load = Math.abs(c.multiplier) * 0.005
          if (c.si === foot.shapes[1] || c.sj === foot.shapes[1]) toe[i] += load
          loads[i] += load
        }
      }
    }
    this.toeLoad = toe[0] + toe[1]
    for (let i = 0; i < 2; i++) {
      const toeMoment = clip(
        toe[i] * 0.038 + (target ? (this.rising?.toe?.[i] ?? p.legs[i].toeGoal ?? 0) : 0),
        0,
        0.84
      )
      this.toeBend[i] += (toeMoment - this.toeBend[i]) * 0.25
    }
    this.lastFeet = loads
    if (target) this.state = target
    if (this.rising) {
      if (w.contacts.some((c) => !c.bi.key !== !c.bj.key && (c.bi.key || c.bj.key || '').startsWith('hand')))
        this.rising.handContact = true
      if (this.rising.elapsed > 7 && this.rising.time < 2.26) {
        this.rising = null
        this.age = 2
        this.active = false
        h.event = '支撑不足 · G 重试'
        return
      }
      if (this.rising.time > 2.26) {
        const top = h.floorY
        const stood =
          this.pelvis.position.y > top + 0.78 * this.s && this.head.position.y > top + 1.42 * this.s
        if (
          stood &&
          (!this.rising.rollExit ||
            (this.lastFeet.some((x) => x > 0.015) && Math.abs(this.pelvis.velocity.y) < 0.55))
        ) {
          if (this.rising.rollExit) {
            h.lastRoll.recovered = true
            const v = centerVelocity(this)
            h.vx = v.x
            h.vz = v.z
            // Advance the old targets and the new gait origin together.
            // A mismatched origin would turn into an artificial velocity
            // in the position servo's finite difference on the next tick.
            h.x += v.x * 0.01
            h.z += v.z * 0.01
            for (const state of Object.values(this.state)) {
              state.pos.x += v.x * 0.01
              state.pos.z += v.z * 0.01
            }
            this.strideTransfer = h.t
            h.v = Math.hypot(h.vx, h.vz)
          }
          this.lastRise = {
            kip: this.rising.kip,
            air: this.rising.airTime,
            hands: this.rising.handSides,
            launch: this.rising.launchSpeed,
            duration: this.rising.elapsed,
            angle: this.rising.sweepAngle,
            sweep: this.rising.sweep,
            hand: this.rising.handContact,
            offset: Math.hypot(
              this.pelvis.position.x - this.rising.root.x,
              this.pelvis.position.z - this.rising.root.z
            ),
          }
          h.reference = new Outcome()
          h.drop = null
          this.rising = null
          this.stress = 0
          this.rescue = null
          this.skid = null
          this.age = 0
          this.tripLeg = null
          this.cool = h.t + 1
          this.flight = [0, 0]
          this.moveLabel = '已起身'
          this.until = h.t + 1.2
          this.stepping = [0, 0]
          this.active = true
        } else if (this.rising.time > 3.8 || (this.rising.rollExit && this.rising.elapsed > 3.8)) {
          this.rising = null
          this.age = 2
          this.active = false
          h.event = '支撑不足 · G 重试'
        }
      }
      return
    }
    if (h.drop && this.age > 1.4) {
      // Put the articulated island to sleep only after sustained support and
      // low mass-weighted kinetic energy.
      const drift = new V()
      if (this.off && !this.props.length) {
        for (const b of this.parts) drift.addScaledVector(b.velocity, b.mass / this.c.weight)
        drift.y = 0
      }
      const residual =
        this.parts.reduce(
          (sum, b) => sum + b.mass * (b.velocity.lengthSquared() + 0.006 * b.angularVelocity.lengthSquared()),
          0
        ) /
          this.c.weight -
        drift.lengthSq()
      const contact = w.contacts.some((c) => !!c.bi.key !== !!c.bj.key && Math.abs(c.ni.y) > 0.45)
      this.calm = contact && residual < (this.off ? 0.37 : 0.21) ? (this.calm || 0) + 1 : 0
      if (this.calm >= 46 && drift.lengthSq() < 0.01) {
        this.resting = true
        this.slide = drift.lengthSq() > 0.01 ? drift : null
        for (const b of this.parts) b.sleep()
      }
    }
    if (h.drop && this.skid?.ice) {
      h.event =
        this.age < 0.7
          ? this.opening > 0.83
            ? '向外滑开 · 尝试撑地'
            : '脚向前滑 · 尝试后撑'
          : this.handDown
            ? '手部已触地'
            : '滑行后落地'
    } else if (!init && h.drop && this.active && this.age > 0.066) {
      const trip = this.tripLeg != null && this.age < 0.34
      h.event = trip
        ? this.raise
          ? '尝试抬脚'
          : '尝试落脚'
        : this.age < 1.36
          ? '保护性屈曲与撑地'
          : '重力与接触响应'
    }
    this.support(p, init)
  }
  orientGuard() {
    // Extrapolate the shoulder's motion relative to the current support.
    // Project onto the horizontal plane. Nearest chest or back alignment
    // is selected by the axis angle modulo pi, with hysteresis near sideways.
    const hip = vec(this.pelvis.position),
      center = vec(this.body.position)
    const shoes = vec(this.b.shoe0.position).lerp(this.b.shoe1.position, 0.5)
    const up = vec(center).sub(hip)
    const landing = vec(center).sub(shoes).addScaledVector(up, 1.12)
    landing.addScaledVector(this.body.velocity, 0.18)
    landing.addScaledVector(vec(this.body.velocity).sub(this.pelvis.velocity), 0.12)
    landing.y = 0
    if (landing.lengthSq() > 0.0001) {
      this.guardDir ??= landing.clone().normalize()
      this.guardDir.lerp(landing.normalize(), 0.042).normalize()
    }
    const dir = this.guardDir
    if (!dir) return
    const f = new V(0, 0, -1).applyQuaternion(quat(this.pelvis))
    f.y = 0
    f.normalize()
    const dot = dir.dot(f),
      cross = f.z * dir.x - f.x * dir.z
    const turn = 0.5 * Math.atan2(2 * cross * dot, dot * dot - cross * cross)
    this.guardFront += 0.038 * (Math.tanh(4 * dot + 1.15 * this.guardFront) - this.guardFront)
    this.guardTurn += 0.054 * (0.51 * Math.tanh(turn / 0.66) - this.guardTurn)
  }
  reach() {
    const pos = vec(this.body.position),
      lead = this.guardDir
    if (!lead) return
    const side = new V(-lead.z, 0, lead.x).multiplyScalar(this.guardFront < 0 ? -1 : 1)
    const gain = clip((this.age - 0.08) / 0.15, 0, 1) * clip((0.81 - this.age) / 0.33, 0, 1)
    for (let i = 0; i < 2; i++) {
      const hand = this.b['hand' + i],
        s = i ? 1 : -1
      const p = pos
        .clone()
        .addScaledVector(lead, 0.38 * this.s)
        .addScaledVector(side, s * 0.28 * this.s)
      p.y = Math.max(ground(p.x, p.z, this.c) + 0.043 * this.s, pos.y - 0.52 * this.s)
      const push = p
        .sub(hand.position)
        .multiplyScalar(158)
        .addScaledVector(vec(this.body.velocity).sub(hand.velocity), 9)
      push.multiplyScalar(gain).clampLength(0, 79 * Math.min(2, this.h.drive.budget))
      this.palms.yieldToSupport(hand, push)
      hand.force.vadd(cv(push), hand.force)
      this.body.force.vsub(cv(push), this.body.force)
    }
  }
  slidingFeet() {
    const a = this.skid
    for (const i of [0, 1]) {
      const side = i ? 1 : -1,
        shoe = this.b['shoe' + i]
      if (this.age < 0.25) {
        const out = vec(a.dir)
          .multiplyScalar(108 - a.opening * (i === a.lead ? 0 : 173))
          .addScaledVector(a.side, side * (23 + 119 * a.opening))
        out.multiplyScalar(1 - this.age / 0.25)
        shoe.force.vadd(cv(out), shoe.force)
        this.pelvis.force.vsub(cv(out), this.pelvis.force)
      }
    }
  }
  pose() {
    const s = this.s,
      b = this.b,
      arms = [],
      legs = []
    const body = quat(b.torso),
      hip = vec(b.pelvis.position)
    for (let i = 0; i < 2; i++) {
      const a = b['upper' + i],
        f = b['fore' + i],
        hand = b['hand' + i],
        th = b['thigh' + i],
        sh = b['shin' + i],
        foot = b['shoe' + i]
      arms.push({
        shoulder: at(a, 0, a.half, 0),
        elbow: at(f, 0, f.half, 0),
        wrist: at(f, 0, -f.half, 0),
        q: quat(f),
        handQ: quat(hand),
      })
      legs.push({
        socket: at(th, 0, th.half, 0),
        knee: at(sh, 0, sh.half, 0),
        ankle: at(foot, 0, 0.049 * s, 0.05 * s),
        q: quat(foot),
      })
    }
    return {
      body,
      hip,
      pelvis: quat(b.pelvis),
      yaw: rot(Y, this.h.yaw),
      arms,
      legs,
      head: vec(b.head.position),
      headQ: quat(b.head),
      fall: this.h.drop ? 1 : 0,
    }
  }
}
