import { palmPose, wristOffset } from './hand.js'
import { Vector3 as V, Quaternion as Q } from 'three'
import { elevation, fixtures } from './terrain.js'
const axis = new V(0, 1, 0),
  pitch = new V(1, 0, 0),
  roll = new V(0, 0, 1)
const ease = (v) => {
  v = Math.max(0, Math.min(1, v))
  return v * v * (3 - 2 * v)
}
const pose = (a, b, c = 0) =>
  new Q()
    .setFromAxisAngle(axis, b)
    .multiply(new Q().setFromAxisAngle(pitch, a))
    .multiply(new Q().setFromAxisAngle(roll, c))
export function beginRise(h, sweep = false, kip = false, automatic = false) {
  const r = h.rig
  if (!h.drop || r.rising) return false
  const rollExit = automatic && r.kind === 'roll' && h.lastRoll?.complete && !sweep && !kip
  if (!rollExit && (r.age < 0.65 || r.pelvis.velocity.length() > 1.8)) {
    r.pending = kip ? 'kip' : sweep ? 'sweep' : 'rise'
    return true
  }
  const root = new V().copy(r.pelvis.position),
    head = new V().copy(r.head.position)
  const v = head.sub(root)
  v.y = 0
  const facing =
    kip && v.length() > 0.24
      ? Math.atan2(v.x, v.z)
      : r.kind === 'roll'
        ? h.yaw
        : v.length() > 0.24
          ? Math.atan2(-v.x, -v.z)
          : h.yaw
  const momentum = new V()
  for (const b of r.parts) momentum.addScaledVector(b.velocity, b.mass / h.cfg.weight)
  const forward = new V(0, 0, -1).applyQuaternion(h.pose.yaw)
  let spot = root.clone(),
    best = 100
  if (rollExit) {
    const shoes = new V().copy(r.b.shoe0.position).lerp(r.b.shoe1.position, 0.5).sub(root)
    const reach = Math.min(0.62 * h.scale, Math.max(0.18 * h.scale, shoes.dot(forward) - 0.05 * h.scale))
    spot.addScaledVector(forward, reach * 0.71 + 0.12 * h.scale)
    spot.addScaledVector(new V(momentum.x, 0, momentum.z).clampLength(0, 2.6), 0.095)
  }
  // Choose a clear hand/foot patch next to the pelvis without moving any body.
  for (let i = 0; !rollExit && i < 25; i++) {
    const c = root.clone(),
      a = (i * Math.PI) / 4
    const d = i === 0 ? 0 : i <= 8 ? 0.4 : i <= 16 ? 0.75 : 1.15
    c.x += d * Math.sin(a)
    c.z += d * Math.cos(a)
    const y = elevation(c.x, c.z, root.y)
    let cost = d + Math.abs(y - elevation(root.x, root.z, root.y)) * 0.6
    const near = (x, z, w, b) => Math.abs(c.x - x) < w / 2 + 0.46 && Math.abs(c.z - z) < b / 2 + 0.46
    for (const p of r.props) if (near(p.b.position.x, p.b.position.z, p.size[0], p.size[2])) cost += 3
    for (const p of fixtures) if (p.kind !== 'mark' && p.y > 0.55 && near(p.x, p.z, p.w, p.d)) cost += 3
    if (cost < best) {
      spot = c
      best = cost
    }
  }
  for (const b of r.parts) b.wakeUp()
  r.pending = false
  r.resting = false
  r.slide = null
  r.rescue = null
  r.calm = 0
  const from = {}
  for (const b of r.parts)
    from[b.key] = {
      pos: new V().copy(b.position),
      q: new Q().copy(b.quaternion),
      v: new V().copy(b.velocity),
      spin: new V().copy(b.angularVelocity),
    }
  const lead = r.b.shoe0.position.y < r.b.shoe1.position.y ? -1 : 1
  r.rising = {
    time: 0,
    from,
    spot,
    facing,
    root,
    handContact: false,
    lead,
    sweep,
    kip,
    rollExit,
    toe: [0, 0],
    airTime: 0,
    launch: 0,
    handSides: 0,
    momentum,
    fold: 0,
    extend: 0,
    stance: 0,
    sweepAngle: 0,
    sweepRate: 0,
    weight: 0,
    footWeight: 0,
    progress: 0,
    elapsed: 0,
  }
  h.floorY = h.baseY = elevation(spot.x, spot.z, root.y)
  h.pivot = null
  h.finish = null
  h.breath = 0
  h.drive.turnDebt = h.drive.latAccel = 0
  h.goalCrouch = h.goalSit = h.goalBounce = false
  h.lapRest = h.sit = h.crouch = h.manual = h.wave = h.bounce = h.scratch = h.blend = 0
  h.gesture = ''
  h.turn = 0
  h.x = spot.x
  h.z = spot.z
  h.yaw = facing
  h.vx = rollExit ? momentum.x : 0
  h.vz = rollExit ? momentum.z : 0
  h.v = Math.hypot(h.vx, h.vz)
  h.office = null
  h.drive.air = h.drive.landed = false
  h.drive.bank = h.drive.bankRate = 0
  h.drive.unstable = null
  h.drive.sag = 0
  h.drive.load = 0
  if (!rollExit) h.drive.inputs = []
  h.drive.recover = null
  h.jumpT = -1
  h.drive.lift = h.drive.tuck = 0
  h.walkDir = 0
  h.drive.budget = (h.power * 72) / h.cfg.weight
  h.style = { ...h.style, running: 0, sprint: 0, slow: 0, drive: 0 }
  r.state = from
  return true
}
export function risingTarget(h, standing) {
  const r = h.rig,
    up = r.rising,
    { from, spot, facing } = up
  const s = h.scale,
    base = elevation(spot.x, spot.z, up.root.y)
  const rolling = up.rollExit
  // Contact-driven phase progression. No stored frame transforms. Load the
  // palms, bring a foot under the pelvis, then extend the supporting leg.
  const mass = h.cfg.weight,
    effort = Math.max(0.53, Math.min(1.55, Math.sqrt(h.power) * h.drive.control))
  let palms = 0,
    feet = 0,
    back = 0
  for (const c of r.world.contacts) {
    if (!!c.bi.key === !!c.bj.key || Math.abs(c.ni.y) < 0.4) continue
    const k = c.bi.key || c.bj.key
    const load = Math.abs(c.multiplier) / (mass * 9.81)
    if (k.startsWith('hand') && r.palms.supports(c)) {
      palms += load
      up.handSides |= k.endsWith('0') ? 1 : 2
    }
    if (k === 'torso' || k.startsWith('upper')) back += load
    if (k.startsWith('shoe')) feet += load
  }
  up.elapsed += 0.01
  up.weight += 0.15 * (Math.min(1, palms * 5) - up.weight)
  up.footWeight += 0.15 * (Math.min(1, feet * 4) - up.footWeight)
  const clearance = (r.pelvis.position.y - base) / s
  const drive = effort
  const t = up.time
  const grip = r.off ? 0 : Math.min(1, r.traction / 0.72)
  const planted = up.weight * r.palms.grip
  const anchorReady = up.kip ? 1 : Math.min(1, 0.34 + planted + up.footWeight * 0.42)
  const transfer = ease((t - 0.42) / 0.45) * (1 - ease((t - 1.2) / 0.43))
  const riseSupport = ease((t - 1.22) / 0.4) * (1 - ease((t - 1.92) / 0.38))
  const rate =
    1 -
    (1 - anchorReady) * transfer -
    (1 - Math.min(1, 0.42 + up.footWeight + Math.max(0, clearance - 0.41))) * riseSupport
  // Angular momentum persists through support transfers. Friction and
  // hand loading control acceleration; contact loss cannot start a sweep.
  const pi = Math.PI
  const accel = planted * Math.min(2.15, h.drive.budget) * 34
  if (up.sweep && up.progress < 1 && t > 0.62) {
    up.sweepRate += 0.01 * (accel - (0.69 + planted * 4.35) * up.sweepRate)
    up.sweepAngle += 0.01 * up.sweepRate
    up.progress = Math.min(1, up.sweepAngle / (2 * pi))
  }
  const sweeping = up.sweep && t > 0.69 && up.progress < 1
  let coil = 0,
    release = 0
  if (up.kip) {
    const support = palms + back
    if (!up.launch && t > 0.82 && support > 0.025) {
      up.launch = up.elapsed
      up.launchSpeed = 0
    }
    if (up.launch) {
      const age = up.elapsed - up.launch
      if (age < 0.16 && support > 0) up.launchSpeed += 0.01 * (Math.min(46, 39 * h.drive.budget) - 9.81)
      up.airborne = !up.landed && age > 0.05 && !feet && support < 0.01
      if (up.airborne) up.airTime += 0.01
      if (age > 0.23 && feet > 0.018) {
        up.landed = true
        up.airborne = false
      }
      release = ease(age / Math.max(0.39, 0.51 - 0.016 * up.launchSpeed))
    }
    coil = 1 - release
  }
  const waiting = up.kip && !up.landed && t > 0.85
  if (rolling) {
    // Track the measured weight transfer, with a bounded effort-dependent
    // rate. Airborne limbs may tuck, but extension requires sustained support.
    const speed = Math.max(0.73, Math.min(1.05, Math.sqrt(effort)))
    const contact = feet > 0.008
    up.stance = Math.max(0, Math.min(0.18, up.stance + (contact ? 0.01 : -0.015)))
    up.fold = Math.min(1, up.fold + 0.01 * speed * (1.52 + 0.3 * up.weight))
    const upright = ease((r.head.position.y - r.pelvis.position.y) / (0.35 * s))
    const grounded = Math.max(ease(up.stance / 0.085), h.blend * ease((clearance - 0.58) / 0.26))
    const push = ease((up.fold - 0.69) / 0.28) * upright * grounded * grip
    up.extend = Math.min(1, up.extend + 0.01 * speed * 1.59 * push)
    up.time = up.fold + 1.28 * up.extend
    if (up.elapsed > 3.8 && up.extend < 0.98) {
      up.elapsed = 7.01
      h.lastRoll.recovered = false
    }
  } else up.time += 0.01 * drive * rate * (sweeping || waiting ? 0 : up.kip && up.landed ? 1.66 : 1.16)
  const phi = up.progress * 2 * pi
  const arc = up.sweep ? ease(up.progress / 0.16) * ease((1 - up.progress) / 0.16) : 0
  const toHands = rolling ? ease(up.fold) : ease(t / (up.kip ? 0.78 : 0.64))
  const toFeet = rolling
    ? ease(up.fold * 1.5)
    : up.kip
      ? release
      : ease((t - (up.sweep ? 0.73 : 0.85)) / 0.98)
  const rise = rolling ? ease(up.extend) : ease((t - (up.kip ? 0.98 : 1.31)) / (up.kip ? 0.96 : 0.93))
  h.event = up.kip
    ? !up.launch
      ? '仰卧 · 卷髋蓄力'
      : up.landed
        ? '屈膝承重 · 伸髋'
        : '蹬腿推地 · 收足'
    : sweeping
      ? '换手支撑 · 分腿环扫'
      : rise > 0.02
        ? '重心移入支撑足 · 伸髋'
        : toFeet > 0.05
          ? '交替收膝 · 换重'
          : '侧转 · 掌撑'
  if (rolling)
    h.event =
      up.extend > 0.02
        ? '双脚承重 · 伸膝站起'
        : up.fold > 0.62
          ? '重心前移 · 等待足底承重'
          : '顺势收腿 · 手臂前送'
  const anchor = spot.clone()
  anchor.y = base
  const yaw = pose(0, facing)
  function pt(x, y, z) {
    return new V(x, y, z).multiplyScalar(s).applyQuaternion(yaw).add(anchor)
  }
  function blend(a, b) {
    return a + (b - a) * toFeet
  }
  const goals = {}
  function goal(name, pos, q) {
    const a = from[name],
      b = standing[name]
    const start = a.pos.clone()
    if (rolling) {
      const carry = 0.108 * (1 - Math.exp(-up.elapsed / 0.108))
      start.addScaledVector(a.v, carry)
      start.x -= up.momentum.x * carry
      start.z -= up.momentum.z * carry
    }
    goals[name] = {
      pos: start.lerp(pos, toHands).lerp(b.pos, rise),
      q: a.q.clone().slerp(q, toHands).slerp(b.q, rise),
    }
  }
  function segment(name, top, end) {
    const y = top.clone().sub(end).applyQuaternion(yaw.clone().invert()).normalize()
    goal(
      name,
      top.clone().lerp(end, 0.5),
      pose(Math.atan2(y.z, y.y), facing, -Math.asin(Math.max(-1, Math.min(1, y.x))))
    )
  }
  const weightShift = up.lead * Math.sin(pi * toFeet)
  const orbit = up.lead * Math.sin(phi) * arc
  const hip = pt(
    -0.053 * weightShift - 0.105 * orbit,
    blend(rolling ? 0.33 : 0.35, 0.52) + 0.067 * arc - 0.033 * arc * (1 - Math.cos(phi)) * 0.5,
    blend(rolling ? 0.104 : 0.174, 0.063) + 0.124 * arc * (Math.cos(phi) - 1)
  )
  if (rolling) hip.copy(pt(0, 0.39, 0.19))
  const spin = 0.29 * orbit
  const torso = pose(
    blend(rolling ? -0.6 : -1.21, -0.75) + arc * (1 - Math.cos(phi)) * 0.87,
    facing + spin + 0.16 * weightShift,
    0.17 * weightShift + 0.78 * orbit
  )
  const belt = pose(
    blend(-0.73, -0.22) + arc * (-0.56 + 1.1 * (1 - Math.cos(phi))),
    facing + spin * 1.32,
    0.13 * weightShift + 0.95 * orbit
  )
  if (arc > 0) {
    // Lean onto alternating arms. Lead with the pelvis, then unfold each
    // leg in its anatomical local frame as the shoulders cross the support.
    const roll = 1.21 * up.lead * Math.sin(phi),
      pitch = -0.44 - 1.01 * Math.cos(phi)
    belt.slerp(
      yaw
        .clone()
        .multiply(pose(0, 0, roll))
        .multiply(pose(pitch, 0)),
      arc
    )
    torso.slerp(
      yaw
        .clone()
        .multiply(pose(0, 0, roll * 0.86))
        .multiply(pose(pitch - 0.14, 0)),
      arc
    )
  }
  if (up.kip) {
    const spring = Math.sin(pi * release)
    hip.copy(pt(0, 0.32 + 0.17 * ease(t / 0.81) + 0.38 * spring + 0.064 * release, -0.05 - 0.29 * release))
    torso.copy(pose(1.89 - 2.58 * release + 0.22 * spring, facing))
    belt.copy(pose(2.05 - 2.28 * release, facing))
  }
  if (rolling) {
    torso.copy(pose(-0.89, facing))
    belt.copy(pose(-0.31, facing))
  }
  const spine = (x, y, z) => new V(x, y, z).multiplyScalar(s).applyQuaternion(torso).add(hip)
  goal('pelvis', hip, belt)
  goal('torso', spine(0, 0.31, 0), torso)
  goal('head', spine(0, 0.737, -0.01), torso.clone().multiply(pose(up.kip ? -0.44 * coil : 0.29, 0)))
  for (let i = 0; i < 2; i++) {
    const d = i ? 1 : -1
    const shoulder = spine(d * 0.215, 0.49, 0)
    const trail = d === up.lead
    const handLoad = ease((toFeet - (trail ? 0.38 : 0.67)) / (trail ? 0.62 : 0.33))
    const shiftArm = arc * ease((d * orbit + 0.22) / 1.05)
    const wrist = pt(d * 0.27, 0.013 + 0.37 * handLoad, -0.426 - 0.064 * toFeet)
    wrist.lerp(new V(shoulder.x, base + 0.024 * s, shoulder.z), arc)
    wrist.y += 0.24 * shiftArm * s
    if (rolling) wrist.copy(pt(d * 0.269, 0.485, -0.607))
    const elbow = shoulder
      .clone()
      .lerp(wrist, 0.53)
      .add(new V(d * 0.075, 0.024, 0.067).multiplyScalar(s).applyQuaternion(yaw))
    if (up.kip) {
      wrist.copy(pt(d * 0.27, 0.037 + 0.52 * release, 0.484 - 0.975 * release))
      elbow
        .copy(shoulder)
        .lerp(wrist, 0.47)
        .add(new V(0.119 * d, 0.154, 0.112).multiplyScalar(s).applyQuaternion(yaw))
    }
    const socket = hip.clone().add(new V(d * 0.106 * s, 0, 0).applyQuaternion(belt))
    const transfer = rolling ? toFeet : ease((toFeet - (trail ? 0 : 0.29)) / 0.71)
    const swing = Math.sin(pi * transfer)
    const ankle = pt(
      d * (0.158 + 0.08 * swing),
      0.081 + (rolling ? 0.045 : 0.135) * (1 - transfer) + 0.119 * swing,
      (rolling ? -0.065 : 0.38) * (1 - transfer) - 0.048 * transfer
    )
    const knee = pt(
      d * (0.164 + 0.076 * swing),
      blend(rolling ? 0.46 : 0.065, 0.427) + 0.032 * swing,
      blend(rolling ? -0.246 : -0.117, -0.302)
    )
    if (rolling) {
      ankle.copy(pt(d * 0.153, 0.08, 0))
      knee.copy(pt(d * 0.185, 0.404, -0.209))
    }
    let shoePitch = rolling ? 0.012 : -0.72 * (1 - transfer) + 0.21 * swing
    let shoeRoll = d * 0.105 * swing
    let toeFlex = 0.42 * (1 - transfer) + 0.24 * swing
    let sweepBones = null
    if (arc > 0) {
      const x = up.lead * Math.sin(phi)
      const front = 0.5 - 0.5 * Math.cos(phi)
      // The leg travelling past the low side folds slightly sooner.
      const low = Math.max(0, -d * x)
      const side = d * (0.64 - 0.5 * x * x)
      const retreat = low * ease((up.progress - 0.65) / 0.16)
      const flex = 0.075 + 1.19 * front + 0.64 * low - 1.23 * retreat
      const thigh = belt.clone().multiply(pose(flex, 0, side))
      const shin = thigh.clone().multiply(pose(-0.135 - 0.16 * low - 0.74 * retreat, 0))
      const sole = shin.clone().multiply(pose(0.21, 0))
      const k = socket.clone().add(new V(0, -0.456 * s, 0).applyQuaternion(thigh))
      const a = k.clone().add(new V(0, -0.458 * s, 0).applyQuaternion(shin))
      sweepBones = { thigh, shin, sole }
      ankle.lerp(a, arc)
      knee.lerp(k, arc)
      toeFlex += 0.18 * arc
    }
    if (up.kip) {
      const kick = Math.sin(pi * release)
      ankle.copy(pt(d * 0.169, 0.92 * coil + 0.102 + 0.61 * kick, 0.64 * coil - 0.57 * release - 0.38 * kick))
      knee.copy(
        pt(
          d * 0.17,
          0.88 * coil + 0.453 * release + 0.27 * kick,
          0.158 * coil - 0.868 * release - 0.32 * kick
        )
      )
      shoePitch = 2.71 * coil + 0.08 * release - 0.38 * kick
      toeFlex = 0.16 * coil + 0.24 * kick
    }
    const clearance = Math.sin(pi * toHands)
    up.toe[i] = Math.min(0.82, (toeFlex + 0.31 * clearance) * (1 - rise))
    up.press ??= [0, 0]
    up.press[i] = ease((toHands - 0.76) / 0.24) * (1 - handLoad) * (1 - rise) * Math.max(0, 1 - shiftArm)
    segment('upper' + i, shoulder, elbow)
    segment('fore' + i, elbow, wrist)
    if (!rolling)
      goals['fore' + i].q.multiply(new Q().setFromAxisAngle(axis, d * 1.39 * toHands * (1 - rise)))
    const palmQ = rolling ? pose(blend(1.17, 0.66), facing) : palmPose(facing, d)
    goal('hand' + i, wrist.clone().add(new V(0, -wristOffset * s, 0).applyQuaternion(palmQ)), palmQ)
    segment('thigh' + i, socket, knee)
    segment('shin' + i, knee, ankle)
    const foot = pose(shoePitch, facing, shoeRoll)
    goal('shoe' + i, ankle.clone().add(new V(0, -0.049, -0.05).multiplyScalar(s).applyQuaternion(foot)), foot)
    if (sweepBones) {
      for (const [name, q] of [
        ['thigh', sweepBones.thigh],
        ['shin', sweepBones.shin],
        ['shoe', sweepBones.sole],
      ])
        goals[name + i].q.slerp(q, arc)
    }
    // Move the free leg up as it travels, then lower the ankle to load it.
    // Act on thigh and shank targets only, never translate a shoe.
    const lift = s * clearance * (rolling ? 0 : up.kip ? 0.063 : 0.24)
    const free = goals['shin' + i]
    const delayed = ease(toHands)
    const transport = (delayed - toHands) * 0.75
    if (!rolling && !up.kip) {
      const start = from['shin' + i].pos
      free.pos.addScaledVector(knee.clone().lerp(ankle, 0.5).sub(start), transport)
    }
    free.pos.y += lift + 0.085 * s * arc
    goals['thigh' + i].pos.y += 0.46 * lift
    if (arc > 0) {
      // Estimate where the foot will be at the end of the neural delay.
      // Raise the lower-leg goal when the sweeping foot loses clearance.
      const b = r.b['shoe' + i],
        gap = b.position.y + 0.055 * b.velocity.y - base
      const avoid = arc * ease((0.32 * s - gap) / (0.24 * s))
      free.pos.y += 0.19 * s * avoid
      goals['thigh' + i].pos.y += 0.088 * s * avoid
      up.toe[i] = Math.min(0.82, up.toe[i] + 0.32 * avoid)
    }
    goals['shoe' + i].q.multiply(pose(0.21 * clearance, 0))
    // Re-solve the two links during extension: a blend between bent and
    // straight bone orientations shortens the chain and lifts both feet.
    if (rise > 0 || (rolling && toHands > 0.5)) {
      const k = goals['pelvis'],
        socket = k.pos.clone().add(new V(d * 0.106 * s, 0, 0).applyQuaternion(k.q))
      const foot = ankle
        .clone()
        .lerp(
          rolling
            ? standing['shoe' + i].pos
                .clone()
                .add(new V(0, 0.049 * s, 0.05 * s).applyQuaternion(standing['shoe' + i].q))
            : pt(d * 0.114, 0.082, 0),
          rise
        )
      const delta = foot.clone().sub(socket),
        len = Math.min(delta.length(), s * 0.914)
      delta.normalize()
      const pole = new V(d * 0.08, 0, -1).applyQuaternion(yaw)
      pole.addScaledVector(delta, -pole.dot(delta)).normalize()
      const thigh = 0.456 * s,
        shin = 0.458 * s
      const x = (thigh ** 2 - shin ** 2 + len ** 2) / (2 * Math.max(0.05, len))
      const bend = socket
        .clone()
        .addScaledVector(delta, x)
        .addScaledVector(pole, Math.sqrt(Math.max(0, thigh ** 2 - x ** 2)))
      const patch = (key, a, b) => {
        const dir = a.clone().sub(b).normalize().applyQuaternion(yaw.clone().invert())
        const g = goals[key + i],
          v = rolling ? ease((toHands - 0.5) / 0.5) : ease(rise / 0.19)
        g.pos.lerp(a.clone().lerp(b, 0.5), v)
        g.q.slerp(pose(Math.atan2(dir.z, dir.y), facing, -Math.asin(dir.x)), v)
      }
      patch('thigh', socket, bend)
      patch('shin', bend, foot)
    }
  }
  if (rolling) {
    // Center the tracking targets on the measured body. Reconfigure limbs
    // without asking the whole body to chase an old ground position.
    const shift = new V()
    for (const b of r.parts)
      shift.addScaledVector(new V().copy(b.position).sub(goals[b.key].pos), b.mass / mass)
    shift.y = 0
    for (const key in goals) {
      goals[key].pos.add(shift)
      from[key].pos.add(shift)
    }
    spot.add(shift)
    h.x = spot.x
    h.z = spot.z
  }
  return goals
}
