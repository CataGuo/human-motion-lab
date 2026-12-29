import { FrictionEquation, GSSolver } from 'cannon-es'
import { handRegion, isPalm } from './hand.js'
import { find, mu } from './land.js'

// One coefficient per contact, evaluated at the surface, not at the feet.
// A slider value of 1 uses the ground's nominal coefficient unchanged.
export function contactGrip(rig, body, offset, other) {
  const x = body.position.x + offset.x
  const z = body.position.z + offset.z
  const material = other.material?.friction
  const factor = material >= 0 ? material : 1
  const floor = other === rig.floor || other === rig.terrain || other === rig.hill
  const surface = floor ? mu(find(x, z), rig.c) : 1
  return rig.c.palm * factor * surface
}

// Solve two tangents together. A single circular bound prevents a diagonal
// pull from gaining sqrt(2) times as much grip as a straight pull.
function patch(normal, coefficient, dt, index, sign, relaxation) {
  const u = new FrictionEquation(normal.bi, normal.bj, 0)
  const v = new FrictionEquation(normal.bi, normal.bj, 0)
  normal.ni.tangents(u.t, v.t)
  for (const axis of [u, v]) {
    axis.t.normalize()
    axis.ri.copy(normal.ri)
    axis.rj.copy(normal.rj)
    axis.setSpookParams(1e8, relaxation, dt)
    axis.rhs = axis.computeB(dt)
  }
  // Use a common conservative step size for the 2D projected iteration.
  const step = 0.94 / Math.max(u.computeC(), v.computeC())
  const initialSpeed = Math.hypot(u.computeGW(), v.computeGW())
  const friction = coefficient * (0.76 + 0.24 / (1 + (initialSpeed / 0.055) ** 2))
  let load = 0,
    x = 0,
    y = 0
  // Wrap this row for this solve only. Cannon recycles the original
  // contact objects. Never change a pooled equation or an engine prototype.
  const row = Object.create(normal)
  row.addToWlambda = function (delta) {
    normal.addToWlambda(delta)
    load = Math.max(0, load + delta)
    const a = x + step * (u.rhs - u.computeGWlambda() - u.eps * x)
    const b = y + step * (v.rhs - v.computeGWlambda() - v.eps * y)
    const scale = Math.min(1, (friction * load) / Math.max(1e-12, Math.hypot(a, b)))
    u.addToWlambda(a * scale - x)
    v.addToWlambda(b * scale - y)
    x = a * scale
    y = b * scale
  }
  return {
    row,
    normal,
    index,
    up: sign * normal.ni.y,
    friction,
    shear: () => Math.hypot(x, y),
    speed: () => Math.hypot(u.computeGW(), v.computeGW()),
  }
}

function empty() {
  return {
    normal: 0,
    shear: 0,
    slip: 0,
    purchase: 0,
    capacity: 0,
    heel: 0,
    pad: 0,
    palm: 0,
    finger: 0,
    other: 0,
    palmSlip: 0,
    palmShear: 0,
  }
}

export class PalmSolver extends GSSolver {
  constructor(rig) {
    super()
    this.rig = rig
    this.patches = []
    this.begin()
  }
  supports(c) {
    return this.patches.some((p) => p.normal === c && isPalm(p.region) && p.up > 0.4 && c.multiplier > 0)
  }
  begin() {
    this.hands = [empty(), empty()]
  }
  solve(dt, world) {
    const rows = this.equations
    const patches = this.patches
    patches.length = 0
    const pressing =
      (!this.rig.active && this.rig.kind !== 'roll') || (this.rig.rising && !this.rig.rising.rollExit)
    const rolling =
      this.rig.rising?.rollExit || (this.rig.h?.roll && this.rig.h.drop && this.rig.kind === 'roll')
    // Rolling transfers weight across limbs and the trunk. Use the same
    // normal-impulse bound at every external contact during that transfer.
    // Self-contact and joint constraints are unchanged.
    for (const normal of world.contacts) {
      if (!normal.enabled || !!normal.bi.key === !!normal.bj.key) continue
      const first = !!normal.bi.key
      const part = first ? normal.bi : normal.bj
      const isHand = part.key.startsWith('hand')
      if (!isHand && !rolling) continue
      const at = rows.indexOf(normal)
      if (at < 0) continue
      const other = first ? normal.bj : normal.bi
      const region = isHand ? handRegion(normal, part) : null
      const coefficient = isPalm(region)
        ? contactGrip(this.rig, part, first ? normal.ri : normal.rj, other)
        : part.material.friction * Math.max(0, other.material?.friction ?? 1)
      if (!patches.length) {
        // Effective masses are needed before the first solver iteration.
        for (const b of world.bodies) b.updateSolveMassProperties()
      }
      const p = patch(
        normal,
        coefficient,
        dt,
        isHand ? Number(part.key.at(-1)) : -1,
        first ? -1 : 1,
        pressing ? 10 : 20
      )
      p.region = region
      // Flexible fingers yield under load. A rigid finger cannot serve as a strut.
      if (region === 'finger') p.row.maxForce = dt * 14

      patches.push(p)
      rows.splice(at, 1)
      rows.push(p.row)
    }
    if (patches.length) {
      for (let i = rows.length - 1; i >= 0; i--) {
        const eq = rows[i]
        if (
          eq instanceof FrictionEquation &&
          !!eq.bi.key !== !!eq.bj.key &&
          (rolling || (eq.bi.key || eq.bj.key).startsWith('hand'))
        )
          rows.splice(i, 1)
      }
    }
    const base = this.iterations
    if (patches.length) this.iterations = Math.max(base, pressing ? 48 : 22)
    const iterations = super.solve(dt, world)
    this.iterations = base
    for (const p of patches) p.normal.multiplier = p.row.multiplier
    return iterations
  }
  // Called after integration for each 5 ms substep. Slip is relative speed
  // at the contact point, including both bodies' angular velocities.
  sample(dt) {
    for (const p of this.patches) {
      if (p.index < 0) continue
      const impulse = Math.max(0, p.normal.multiplier) * dt
      if (!impulse) continue
      const hand = this.hands[p.index]
      const speed = p.speed()
      hand.normal += impulse
      hand.shear += p.shear()
      hand.capacity += impulse * p.friction
      hand.slip += impulse * speed
      hand[p.region] += impulse
      if (!isPalm(p.region)) continue
      hand.palm += impulse
      hand.palmShear += p.shear()
      hand.palmSlip += impulse * speed
      hand.purchase +=
        (impulse * Math.max(0, p.up) * Math.min(1, p.friction / 0.65)) / (1 + (speed / 0.35) ** 2)
    }
  }
  // Once loaded, stop chasing a moving wrist target along the support.
  // Retain the normal command and a small share of tangential effort.
  yieldToSupport(body, force) {
    const index = Number(body.key.at(-1))
    let strongest = 0,
      axis
    for (const p of this.patches) {
      const load = p.normal.multiplier * p.up
      if (p.index === index && isPalm(p.region) && load > strongest) {
        strongest = load
        axis = p.normal.ni
      }
    }
    if (!axis) return
    const share = (0.9 * strongest) / (strongest + 0.04 * this.rig.c.weight * 9.81)
    const along = force.dot(axis)
    force.multiplyScalar(1 - share).addScaledVector(axis, along * share)
  }
  get grip() {
    const [a, b] = this.hands
    return (a.purchase + b.purchase) / Math.max(0.001, a.normal + b.normal)
  }
  get columns() {
    return this.hands.flatMap((h) => [
      h.normal.toFixed(5),
      h.shear.toFixed(5),
      h.normal > 0.001 ? (h.slip / h.normal).toFixed(4) : '',
    ])
  }
}
