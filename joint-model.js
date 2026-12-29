import { Quaternion as Q, Vector3 as V, Euler } from 'three'
import { stiffnessAt, mobility } from './muscles.js'
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const axes = ['x', 'y', 'z'],
  xyz = (q) => new Euler().setFromQuaternion(q, 'XZY')
const basis = [new V(1, 0, 0), new V(0, 1, 0), new V(0, 0, 1)]
const orientation = (b) => new Q().copy(b.quaternion)
const rel = (j) => orientation(j.a).invert().multiply(orientation(j.b))
const neutral = { knee: -0.22, elbow: 0.23, hip: 0.1, shoulder: 0.13, waist: -0.04 }
const spring = { waist: 29, neck: 21, shoulder: 8, elbow: 9, wrist: 19, hip: 14, knee: 11, ankle: 18 }
export function setupAnatomy(rig) {
  // 15 distinct broadphase groups. Skip adjacent segments sharing an anchor.
  for (const [i, b] of rig.parts.entries()) {
    b.collisionFilterGroup = 1 << (i + 1)
    b.collisionFilterMask = 0xffff ^ b.collisionFilterGroup
  }
  for (const j of rig.joints) {
    const { a, b } = j
    a.collisionFilterMask &= ~b.collisionFilterGroup
    b.collisionFilterMask &= ~a.collisionFilterGroup
    j.side = b.key.endsWith('0') ? -1 : 1
    j.actual = new Euler()
    j.low = j.ranges.map((r) => r[0])
    j.high = j.ranges.map((r) => r[1])
    j.torque = new V()
    j.active = new V()
    j.passive = new V()
    j.elastic = new V()
    j.mobility = 1
    j.branches = [b]
    for (const sub of rig.joints) if (j.branches.includes(sub.a)) j.branches.push(sub.b)
  }
  rig.softPairs = []
  for (const a of rig.parts)
    for (const b of rig.parts) {
      if (
        a.id >= b.id ||
        !(a.collisionFilterMask & b.collisionFilterGroup) ||
        !a.shapes[0].radius ||
        !b.shapes[0].radius
      )
        continue
      rig.softPairs.push([a, b])
    }
  rig.chain = Object.fromEntries(rig.joints.map((j) => [j.b.key, j]))
}
export function couple(rig) {
  for (const j of rig.joints) j.actual.setFromQuaternion(rel(j), j.type === 'wrist' ? 'XYZ' : 'XZY')
  for (const j of rig.joints) {
    const a = j.actual,
      lo = j.low,
      hi = j.high,
      key = j.b.key.slice(-1)
    for (let i = 0; i < 3; i++) {
      lo[i] = j.ranges[i][0]
      hi[i] = j.ranges[i][1]
    }
    const angle = (seg) => rig.chain[seg + key].actual.x
    // Heuristic biarticular coupling, radians. The neutral envelope narrows
    // continuously under simultaneous flexion, extension and axial twist.
    if (j.type === 'knee') {
      const bent = clamp(-a.x / 1.4, 0, 1)
      hi[1] = 0.09 + 0.165 * bent
      lo[1] = -hi[1]
      hi[2] = 0.077 + 0.039 * bent
      lo[2] = -hi[2]
      lo[0] += 0.39 * clamp(-angle('thigh') / 0.52, 0, 1)
    } else if (j.type === 'hip') {
      hi[0] -= 0.55 * clamp(1 + angle('shin') / 1.05, 0, 1)
      hi[1] = 0.66 - 0.21 * clamp(Math.abs(a.z) / 0.81, 0, 1)
      lo[1] = -hi[1]
      if (j.side === 1) lo[2] = -0.32
      else hi[2] = 0.32
    } else if (j.type === 'ankle') {
      hi[0] -= 0.052 * clamp(1 + angle('shin') / 0.63, 0, 1)
      hi[2] -= 0.09 * clamp(Math.abs(a.x) / 0.65, 0, 1)
      lo[2] = -hi[2]
    } else if (j.type === 'waist') {
      hi[1] = 0.6 - 0.23 * clamp(Math.abs(a.x) / 0.8, 0, 1)
      lo[1] = -hi[1]
      hi[2] = 0.36 - 0.14 * clamp(Math.abs(a.y) / 0.6, 0, 1)
      lo[2] = -hi[2]
    } else if (j.type === 'elbow') {
      const rotator = Math.abs(rig.chain['upper' + key].actual.y)
      lo[2] = -0.15
      hi[2] = 0.15
      hi[1] -= 0.22 * clamp(rotator / 1.35, 0, 1)
      lo[1] = -hi[1]
      hi[1] -= 0.38 * clamp((a.x - 1.25) / 1.25, 0, 1)
      lo[1] = -hi[1]
    } else if (j.type === 'wrist') {
      const pronation = Math.abs(rig.chain['fore' + key].actual.y)
      if (rig.h.drop && (rig.active || rig.rising) && !rig.h.roll) {
        lo[0] = -0.52
        hi[0] = 0.52
        lo[2] = j.side < 0 ? -1.46 : -1.2
        hi[2] = j.side > 0 ? 1.46 : 1.2
        hi[1] = 0.31
        lo[1] = -0.31
        mobility(j, rig.h.flex)
        continue
      }
      hi[2] -= 0.16 * clamp(Math.abs(a.x) / 1.15, 0, 1)
      lo[2] = -hi[2]
      hi[1] -= 0.15 * clamp(pronation / 1.3, 0, 1)
      lo[1] = -hi[1]
    } else if (j.type === 'shoulder') {
      lo[0] = -1.12
      hi[0] = 2.91
      lo[2] = j.side === 1 ? -0.61 : -1.46
      hi[2] = j.side === 1 ? 1.46 : 0.61
      hi[1] -= 0.27 * clamp(Math.abs(a.z) / 1.46, 0, 1)
      lo[1] = -hi[1]
    }
    mobility(j, rig.h.flex)
  }
}
export function restoring(j, omega, qa) {
  const local = omega.clone().applyQuaternion(qa.clone().invert())
  const out = j.torque
  for (let i = 0; i < 3; i++) {
    const axis = axes[i],
      center = i === 0 ? neutral[j.type] || 0 : 0,
      x = j.actual[axis] - center
    const span = x < 0 ? center - j.low[i] : j.high[i] - center
    const frac = clamp(Math.abs(x) / Math.max(span, 0.05), 0, 1.3)
    // Passive elastic potential ~ k*x^2/2 + k*x^6/span^4.
    const k = spring[j.type] * stiffnessAt(j, i, x)
    const elastic = -k * x * (1 + 1.7 * frac ** 2 + 5.2 * frac ** 6)
    const damping = -(1.4 + 7 * frac ** 4) * local[axis]
    j.elastic[axis] = elastic
    out[axis] = elastic + damping
  }
  return out.applyQuaternion(qa)
}
export function projectLimits(rig) {
  // Project only out-of-range motion. Rotate the distal subtree about its
  // actual joint anchor; retain inward motion and free axes.
  for (const j of rig.joints) {
    const a = j.a,
      b = j.b,
      qa = orientation(a),
      qb = orientation(b)
    const prev = qa.clone().invert().multiply(qb),
      e = j.type === 'wrist' ? new Euler().setFromQuaternion(prev, 'XYZ') : xyz(prev)
    let hit = false
    for (let i = 0; i < 3; i++) {
      const ax = axes[i],
        v = clamp(e[ax], j.low[i], j.high[i])
      if (v !== e[ax]) {
        e[ax] = v
        hit = true
      }
    }
    if (['waist', 'neck', 'hip', 'wrist', 'shoulder'].includes(j.type)) {
      const rho = Math.hypot(...axes.map((ax, i) => e[ax] / (e[ax] < 0 ? -j.low[i] : j.high[i])))
      const limit = j.type === 'shoulder' ? 1.28 : j.type === 'wrist' ? 1.36 : 1.16
      if (rho > limit) {
        for (const ax of axes) e[ax] *= limit / rho
        hit = true
      }
    }
    if (!hit) continue
    const q = qa.multiply(new Q().setFromEuler(e)).multiply(qb.invert()).normalize()
    const normal = new V(q.x, q.y, q.z).multiplyScalar(-Math.sign(q.w)).normalize()
    const rate = new V().copy(b.angularVelocity).sub(a.angularVelocity).dot(normal)
    const dv = normal.multiplyScalar(-Math.max(0, rate))
    const anchor = b.pointToWorldFrame(j.pivot)
    for (const part of j.branches) {
      part.quaternion.copy(orientation(part).premultiply(q).normalize())
      part.position.copy(new V().copy(part.position).sub(anchor).applyQuaternion(q).add(anchor))
      part.aabbNeedsUpdate = true
    }
    if (rate > 0) {
      const before = b.angularVelocity.length()
      b.angularVelocity.vadd(dv, b.angularVelocity)
      const after = b.angularVelocity.length()
      if (after > before && after > 0) b.angularVelocity.scale(before / after, b.angularVelocity)
    }
    b.aabbNeedsUpdate = true
  }
  // Remove residual anchor drift without changing angular velocity.
  for (let k = 0; k < (rig.h.drop ? 10 : 3); k++) {
    if (rig.h.drop && (k === 0 || k === 3 || k === 6)) separate(rig)
    for (const j of rig.joints) {
      const p = j.a.pointToWorldFrame(j.base),
        r = j.b.pointToWorldFrame(j.pivot)
      const err = p.vsub(r),
        d = err.length()
      if (d < 0.002) continue
      const f = j.b.mass / (j.a.mass + j.b.mass)
      j.a.position.addScaledVector(-f * 0.89, err, j.a.position)
      j.b.position.addScaledVector((1 - f) * 0.89, err, j.b.position)
    }
    if (rig.h.drop && k < 8) groundContacts(rig)
  }
}
function groundContacts(rig) {
  for (const b of rig.parts) {
    const { x, y, z, w } = b.quaternion
    const u = 2 * (x * y + w * z),
      v = 1 - 2 * (x * x + z * z),
      t = 2 * (y * z - w * x)
    let bottom = Infinity
    for (let i = 0; i < b.shapes.length; i++) {
      const sh = b.shapes[i],
        offset = b.shapeOffsets[i]
      const ext = sh.halfExtents
      const r = sh.radius ?? Math.abs(u) * ext.x + Math.abs(v) * ext.y + Math.abs(t) * ext.z
      bottom = Math.min(bottom, b.position.y + u * offset.x + v * offset.y + t * offset.z - r)
    }
    if (bottom < -0.001) {
      b.position.y -= bottom + 0.001
      if (b.velocity.y < 0) b.velocity.y *= 0.2
      b.aabbNeedsUpdate = true
    }
  }
}

function separate(rig) {
  for (const b of rig.parts) {
    const { x, y, z, w } = b.quaternion
    if (b.key.startsWith('hand')) {
      for (const offset of b.shapeOffsets) {
        const v = b.quaternion.vmult(offset)
        offset.wx = v.x
        offset.wy = v.y
        offset.wz = v.z
      }
      continue
    }
    const ux = 2 * (x * y - w * z),
      uy = 1 - 2 * (x * x + z * z),
      uz = 2 * (y * z + w * x)
    for (let i = 0; i < b.shapeOffsets.length; i++) {
      const s = b.shapeOffsets[i]
      s.wx = ux * s.y
      s.wy = uy * s.y
      s.wz = uz * s.y
    }
  }
  for (const [a, b] of rig.softPairs) {
    const x = a.position.x - b.position.x,
      y = a.position.y - b.position.y,
      z = a.position.z - b.position.z
    if (x * x + y * y + z * z > 0.36) continue
    let depth = 0,
      dx = 0,
      dy = 0,
      dz = 0
    for (let i = 0; i < a.shapeOffsets.length; i++)
      for (let j = 0; j < b.shapeOffsets.length; j++) {
        const l = a.shapeOffsets[i],
          r = b.shapeOffsets[j]
        const allow = a.shapes[i].radius + b.shapes[j].radius - 0.006
        const u = x + l.wx - r.wx,
          v = y + l.wy - r.wy,
          t = z + l.wz - r.wz
        const d2 = u * u + v * v + t * t
        if (d2 >= allow * allow) continue
        const d = Math.sqrt(d2) || 0.00001
        if (allow - d > depth) {
          depth = allow - d
          dx = u / d
          dy = v / d
          dz = t / d
        }
      }
    if (depth > 0) {
      const s = b.mass / (a.mass + b.mass)
      for (const [obj, amt] of [
        [a, s],
        [b, s - 1],
      ]) {
        obj.position.x += dx * depth * amt
        obj.position.y += dy * depth * amt
        obj.position.z += dz * depth * amt
        obj.aabbNeedsUpdate = true
      }
    }
  }
}
