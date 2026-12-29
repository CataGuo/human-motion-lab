import * as T from 'three'
const tau = 2 * Math.PI,
  Y = new T.Vector3(0, 1, 0)
function surface(rows, columns, material, parent) {
  const g = new T.BufferGeometry(),
    index = []
  const points = new T.BufferAttribute(new Float32Array(columns * rows * 3), 3)
  points.setUsage(T.DynamicDrawUsage)
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < columns; i++) {
      const k = j * columns + i,
        n = j * columns + ((i + 1) % columns)
      index.push(k, k + columns, n, n, k + columns, n + columns)
    }
  g.setAttribute('position', points)
  g.setIndex(index)
  const mesh = new T.Mesh(g, material)
  mesh.frustumCulled = false
  parent.add(mesh)
  return (fn) => {
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < columns; i++) {
        const v = fn(j, (tau * i) / columns)
        points.setXYZ(j * columns + i, v.x, v.y, v.z)
      }
    points.needsUpdate = true
    g.computeVertexNormals()
  }
}
export function outfit(scene, hips) {
  const blue = new T.MeshStandardMaterial({ color: 0x205caa, roughness: 0.82, side: T.DoubleSide })
  // Close the lower contour at the same depth as the pelvis collider.
  const lining = new T.Mesh(new T.SphereGeometry(1, 24, 16), blue)
  lining.scale.set(0.123, 0.098, 0.105)
  lining.position.set(0, -0.028, 0.011)
  hips.add(lining)
  const brief = surface(13, 48, blue, hips)
  brief((j, a) => {
    const t = j / 12,
      l = Math.abs(Math.sin(a)),
      w = 0.174 + 0.025 * Math.sin(t * Math.PI)
    return new T.Vector3(
      w * Math.sin(a) * (0.985 - 0.24 * t * t),
      0.087 - t * (0.217 - 0.139 * l ** 1.6),
      (0.109 + 0.023 * Math.sin(Math.PI * t) - 0.019 * t * t) * Math.cos(a)
    )
  })
  const belt = surface(2, 48, new T.MeshStandardMaterial({ color: 0x17447e, side: T.DoubleSide }), hips)
  belt((j, a) => new T.Vector3(0.173 * Math.sin(a), 0.088 - 0.015 * j, 0.109 * Math.cos(a)))
  const robe = new T.Group()
  scene.add(robe)
  const linen = new T.MeshStandardMaterial({ color: 0xe4e5e1, roughness: 0.94, side: T.DoubleSide })
  const hem = new T.MeshStandardMaterial({ color: 0xb6c0c2, roughness: 0.94, side: T.DoubleSide })
  const caps = [0, 1].map(() =>
    [0, 1].map(() => {
      const ball = new T.Mesh(new T.SphereGeometry(1, 20, 14), linen)
      robe.add(ball)
      return ball
    })
  )
  const fabric = surface(29, 48, linen, robe),
    border = surface(2, 48, hem, robe)
  const sleeves = [0, 1].map(() => [
    surface(8, 22, linen, robe),
    surface(8, 22, linen, robe),
    surface(2, 22, hem, robe),
  ])
  const v = new T.Vector3(),
    c = new T.Vector3(),
    q = new T.Quaternion()
  return function dress(h, p, s, bulk) {
    robe.visible = !!h.cfg.robe
    if (!robe.visible) return
    const knee = [0, 1].map((i) =>
      p.legs[i].knee.clone().sub(p.hip).applyQuaternion(p.pelvis.clone().invert()).divideScalar(s)
    )
    const mid = knee[0].clone().lerp(knee[1], 0.5),
      span = knee[1].clone().sub(knee[0])
    const down = mid.clone().normalize(),
      side = span.clone().normalize()
    const basis = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, -1, 0), down)
    const waist = p.hip.clone().add(new T.Vector3(0, 0.113 * s, 0).applyQuaternion(p.pelvis))
    const seat = Math.sin((Math.min(1, h.sit) * Math.PI) / 2) ** 2
    const hipDir = p.yaw.clone().invert()
    const left = p.legs[0].knee.clone().sub(p.hip).applyQuaternion(hipDir).divideScalar(s)
    const right = p.legs[1].knee.clone().sub(p.hip).applyQuaternion(hipDir).divideScalar(s)
    const calf = p.legs[0].ankle
      .clone()
      .lerp(p.legs[1].ankle, 0.5)
      .sub(p.hip)
      .applyQuaternion(hipDir)
      .divideScalar(s)
    const torso = (j, a) => {
      let t = j / 10
      const sin = Math.sin(a),
        cos = Math.cos(a),
        ripple = 0.004 * Math.cos(9 * a + t)
      if (t <= 1) {
        const r =
          (t < 0.17
            ? 0.082 + 0.155 * Math.sin(((t / 0.17) * Math.PI) / 2)
            : 0.235 - (0.039 * (t - 0.17)) / 0.83) + ripple
        const d = 0.146 - 0.064 * Math.max(0, 1 - t / 0.19)
        return v
          .set(r * sin * bulk, 0.449 * (1 - t), cos * (d + ripple) * bulk)
          .multiplyScalar(s)
          .applyQuaternion(p.body)
          .add(waist)
      }
      t = (j - 10) / 18
      const fold = (0.003 + 0.013 * t) * Math.sin(12 * a + 0.38 * t + 0.17 * Math.sin(h.t * 2))
      const width = 0.197 * bulk + 0.062 * t + Math.max(0, span.length() - 0.22) * t * 0.4
      const depth = 0.148 * bulk + 0.067 * t
      q.identity().slerp(basis, Math.min(1, t * 1.52))
      v.set((width + fold) * sin, 0, (depth + fold) * cos).applyQuaternion(q)
      const f = Math.max(0, (t - 0.165) / 0.835)
      c.set(0, 0.113 * (1 - t / 0.165), 0)
      if (f > 0) {
        c.copy(mid).multiplyScalar(0.97 * f)
        c.y -= 0.237 * f * f * f
        c.z += 0.018 * Math.sin(3.3 * h.t) * h.blend * f
        v.addScaledVector(side, Math.sin(a) * 0.012 * f)
      }
      v.add(c).multiplyScalar(s).applyQuaternion(p.pelvis).add(p.hip)
      if (seat > 0) {
        // Draped panels span the thighs before folding down over the knees.
        const dist = Math.min(1, t / 0.635),
          drop = Math.max(0, (t - 0.635) / 0.365)
        const rz = (left.z + right.z) / 2
        const ky = (left.y + right.y) / 2
        const width =
          (0.216 * bulk +
            (Math.max(0.268, (right.x - left.x) * 0.5 + 0.155) - 0.216) * Math.sin((dist * Math.PI) / 2)) *
          (1 + 0.045 * drop)
        const roll = Math.min(1, dist * 5) * (1 - Math.min(1, drop * 3))
        const ry = 0.108 * bulk + 0.006 * Math.cos(7 * a)
        const dip = drop * 0.341
        const y = 0.113 + dist * (ky - 0.094) - dip + (ry + fold * 0.43) * cos * roll
        const z =
          rz * dist +
          0.067 * Math.sin(dist * Math.PI) -
          0.049 * dist +
          (calf.z - rz) * drop * 0.65 +
          (1 - roll) * (0.148 + 0.022 * drop) * cos
        c.set((width + fold * 0.5) * sin, y, z)
          .multiplyScalar(s)
          .applyQuaternion(p.yaw)
          .add(p.hip)
        v.lerp(c, seat)
      }
      return v
    }
    fabric(torso)
    border((j, a) => torso(27.37 + j * 0.69, a))
    for (let i = 0; i < 2; i++) {
      const m = p.arms[i],
        sleeve = sleeves[i]
      caps[i][0].scale.setScalar(0.087 * s * bulk)
      caps[i][0].position.copy(m.shoulder)
      caps[i][1].scale.setScalar(0.072 * s * bulk)
      caps[i][1].position.copy(m.elbow)
      const drape =
        (start, end, ra, rb, trim = false) =>
        (j, a) => {
          const t = trim ? 0.91 + 0.09 * j : j / 7
          c.copy(end).sub(start).normalize()
          q.setFromUnitVectors(Y, c)
          const r = s * (bulk * (ra + (rb - ra) * t) + 0.003 * Math.sin(7 * a))
          return v
            .set(r * Math.sin(a), 0, r * Math.cos(a))
            .applyQuaternion(q)
            .add(c.copy(start).lerp(end, t))
        }
      const cuff = m.elbow.clone().lerp(m.wrist, 0.61)
      const cap = m.shoulder
      sleeve[0](drape(cap, m.elbow, 0.085, 0.071))
      sleeve[1](drape(m.elbow, cuff, 0.071, 0.067))
      sleeve[2](drape(m.elbow, cuff, 0.073, 0.068, true))
    }
  }
}
