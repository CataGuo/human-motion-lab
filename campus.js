// Shared geometry, metres. Positive X is east and negative Z is north.
export const hill = { x: -10, z: -12, r: 10, h: 3.95, n: 64 }
const pi = Math.PI
export function mound(x, z) {
  const u = x - hill.x,
    v = z - hill.z
  if (Math.abs(u) >= 10 || Math.abs(v) >= 10) return 0
  const peak = (a, b, w, h) => Math.exp(-(((u - a) / w) ** 2 + ((v - b) / h) ** 2))
  const edge = Math.min(1, (10 - Math.abs(u)) / 2.4, (10 - Math.abs(v)) / 2.4)
  const ridge =
    3.8 * peak(-3.9, -1.9, 4.45, 5.7) + 3.13 * peak(3.65, 1.15, 4.7, 5.5) + 0.54 * peak(-0.4, 4.1, 6.4, 3)
  return (
    ridge *
    edge *
    edge *
    (3 - 2 * edge) *
    (1 + 0.037 * Math.cos(1.35 * u - 0.68 * v) + 0.027 * Math.sin(1.7 * v + 0.55 * u))
  )
}
export const fixtures = [],
  solids = [],
  pads = [],
  trees = [],
  lamps = []
const navy = 0x164555,
  glass = 0x78bdc8,
  white = 0xf3f1df,
  teal = 0x207e82,
  wood = 0xd59e67,
  amber = 0xffb643,
  red = 0xdb613e
let group = ''
function box(x, y, z, w, h, d, color, kind = 'park', yaw = 0, pitch = 0) {
  const f = { x, y, z, w, h, d, color, kind, yaw, pitch, group }
  fixtures.push(f)
  if (!['mark', 'deck', 'slide', 'rail'].includes(kind)) solids.push(f)
  return f
}
function slab(x, z, w, d, top, h, color, kind = 'deck') {
  const f = box(x, top - h / 2, z, w, h, d, color, kind)
  f.top = top
  if (kind === 'deck') pads.push(f)
  return f
}
// Open atrium. The stairs run up the centre to the north landing.
group = 'lower'
for (const s of [-1, 1]) {
  const x = 10 + s * 5.92
  box(x, 1.58, -11, 0.22, 3.16, 14, white)
  box(10 + s * 3.63, 1.5, -4, 4.78, 3, 0.18, white)
  box(10 + s * 3.63, 1.62, -3.895, 3.17, 1.45, 0.035, glass, 'mark')
  box(10 + s * 3.63, 1.62, -3.855, 0.072, 1.5, 0.065, navy, 'mark')
  box(10 + s * 3.63, 1.64, -3.855, 3.24, 0.07, 0.066, navy, 'mark')
  box(10 + s * 1.31, 1.51, -4, 0.18, 3.02, 0.27, teal)
  for (const z of [-6, -11, -16]) box(x - s * 0.16, 1.45, z, 0.12, 2.9, 0.25, navy)
}
box(10, 1.5, -18, 12, 3, 0.22, teal)
for (let i = 0; i < 18; i++) {
  const top = (i + 1) / 6,
    z = -5.25 - 0.5 * i
  slab(10, z, 2.36, 0.5, top, top, 0x58828a)
  box(10, top + 0.006, z + 0.205, 2.36, 0.012, 0.075, amber, 'mark')
}
group = 'upper'
for (const s of [-1, 1]) {
  const x = 10 + s * 3.59
  slab(x, -9, 4.82, 10, 3, 0.2, 0xddcb9f)
  box(x, 3.45, -4, 4.8, 0.9, 0.15, teal)
  box(10 + s * 5.94, 3.46, -11, 0.16, 0.92, 14, teal)
  box(10 + s * 1.24, 3.35, -8.9, 0.1, 0.7, 9.7, navy)
  box(10 + s * 1.24, 3.77, -8.9, 0.15, 0.14, 9.7, amber)
  box(10 + s * 4.28, 4.25, -10.6, 3.4, 2.5, 0.16, white)
  for (const z of [-4.12, -17.92]) box(10 + s * 5.86, 4.49, z, 0.28, 3, 0.28, red)
  for (const z of [-4, -18]) box(x, 5.95, z, 4.97, 0.21, 0.26, navy)
}
slab(10, -16, 12, 4, 3, 0.2, 0xddcb9f)
box(10, 4.4, -18, 12, 2.8, 0.18, white)
box(10, 4.6, -17.88, 9.6, 1.35, 0.04, glass, 'mark')
for (let i = 0; i < 7; i++) box(13.5, 5.96, -4.25 - i * 0.54, 4.9, 0.14, 0.165, wood)
box(10, 2.91, -3.93, 12.26, 0.32, 0.42, navy)
function table(x, z, y) {
  box(x, y + 0.76, z, 1.95, 0.1, 1, wood)
  for (const a of [-0.8, 0.8])
    for (const b of [-0.33, 0.33]) box(x + a, y + 0.36, z + b, 0.1, 0.72, 0.1, navy)
  box(x, y + 0.24, z + 1, 0.61, 0.48, 0.57, teal)
  box(x, y + 0.71, z + 1.26, 0.61, 0.58, 0.09, teal)
  box(x, y + 0.99, z - 0.12, 0.73, 0.39, 0.08, navy)
  box(x, y + 0.84, z + 0.19, 0.65, 0.045, 0.22, white)
}
function sofa(x, z, y) {
  box(x, y + 0.245, z, 2.55, 0.49, 0.94, 0x276776)
  box(x, y + 0.71, z - 0.39, 2.5, 0.57, 0.19, 0x40989a)
  for (const a of [-1, 1]) {
    box(x + a * 1.17, y + 0.56, z, 0.21, 0.33, 0.92, 0x347b83)
    box(x + a * 0.51, y + 0.55, z + 0.09, 0.99, 0.14, 0.66, 0x67b2a6)
  }
}
for (let y of [0, 3]) {
  group = y ? 'upper' : 'lower'
  sofa(6.5, -14.95, y)
  table(13.53, -14.65, y)
  table(6.35, -7.66, y)
  for (let i = 0; i < 3; i++) box(15.1, y + 0.82, -6 - i * 0.83, 0.82, 1.64, 0.79, i === 1 ? teal : navy)
  box(13.43, y + 0.46, -8.56, 1.31, 0.92, 0.72, wood)
}
group = 'course'
// Three switchbacks. Each solid fixture is also installed in the contact world.
for (let i = 0; i < 4; i++) {
  const z = 5.2 + 3.35 * i,
    h = 0.24 + i * 0.087
  for (const s of [-1, 1]) box(-8 + 0.98 * s, h / 2, z, 0.11, h, 0.16, white)
  box(-8, h, z, 2.08, 0.1, 0.13, red)
  for (let j = -2; j <= 2; j++) box(-8 + j * 0.42, h, z, 0.18, 0.105, 0.142, white, 'mark')
}
for (let j = 0; j < 6; j++) {
  const x = -13 + (j % 2 ? 1 : -1) * 0.77
  box(x, 0.8, 5.1 + j * 2.14, 0.31, 1.6, 0.31, j % 2 ? red : amber)
  box(x, 1.56, 5.1 + j * 2.14, 0.33, 0.08, 0.33, white, 'mark')
}
for (const x of [-4.97, -2.2]) {
  box(x, 0.38, 10.8, 0.26, 0.76, 10, teal)
  for (const z of [6, 11, 15.6]) box(x, 0.75, z, 0.28, 1.5, 0.3, navy)
}
for (const z of [6, 11, 15.6]) box(-3.585, 1.45, z, 2.9, 0.16, 0.32, amber)
for (const x of [-17.92, -16.02]) box(x, 0.4, 12, 0.21, 0.8, 13, white)
slab(-16.97, 12, 1.32, 12, 0.15, 0.15, wood)
for (let j = 0; j < 4; j++)
  slab(-6.45 - j * 2.35, 19.2, 1.71, 2.18, 0.16 + 0.11 * j, 0.16 + 0.11 * j, [teal, red, amber, navy][j])
group = 'jump'
export const route = [
  [3.5, 3],
  [3.5, 5.42],
  [3.5, 7.86],
  [3.5, 10.3],
  [5.62, 10.3],
  [7.86, 10.3],
  [9.75, 11.46],
  [9.75, 13.47],
  [9.75, 15.33],
]
export const top = 3.42
route.forEach(([x, z], i) => {
  const y = (top * (i + 1)) / route.length,
    w = i === 8 ? 2.08 : 1.82,
    d = i === 8 ? 1.49 : 1.8
  slab(x, z, w, d, y, i >= 6 ? 0.2 : y, [teal, 0x285879, 0x157275][i % 3])
  box(x, y + 0.008, z, w - 0.11, 0.016, d - 0.11, i === 8 ? amber : 0x63b8a8, 'mark')
  box(x, y - 0.14, z, w + 0.02, 0.1, d + 0.02, amber, 'mark')
})
// Tangent planes form one full helical turn. The box faces used by the
// renderer and rigid bodies have identical centres and rotations.
group = 'helix'
const R = 3.25,
  N = 80,
  pitch = Math.atan(top / (2 * pi * R))
for (let i = 0; i < N; i++) {
  const a = ((i + 0.5) * 2 * pi) / N,
    y = top * (1 - a / (2 * pi))
  const part = (r, cy, w, h, c, k) =>
    box(
      13 - r * Math.cos(a),
      cy,
      16 + r * Math.sin(a),
      w,
      h,
      ((r + w * 0.5) * 2 * Math.tan(pi / N)) / Math.cos(pitch) + 0.012,
      c,
      k,
      a,
      pitch
    )
  part(R, y - 0.084, 2.06, 0.17, i % 8 < 4 ? 0x70dbed : 0x80e0f2, 'slide')
  for (const r of [R - 1.03, R + 1.03]) part(r, y + 0.3, 0.113, 0.76, 0x23678a, 'rail')
  if (i > 9 && i % 11 === 4)
    box(13 - R * Math.cos(a), y / 2 - 0.07, 16 + R * Math.sin(a), 0.23, Math.max(0.08, y - 0.14), 0.23, navy)
}
box(13, 2.32, 16, 0.49, 4.64, 0.49, navy)
box(13, 4.68, 16, 1.4, 0.19, 1.4, amber)
export function helix(x, z, ref) {
  const r = Math.hypot(13 - x, z - 16)
  if (Math.abs(r - R) > 1.05) return null
  let a = Math.atan2(z - 16, 13 - x)
  if (a < 0) a += pi * 2
  const height = top * (1 - a / (2 * pi))
  return height <= ref + 0.32 ? { height, a, r } : null
}
group = 'outdoors'
for (const [x, z] of [
  [-17, -14],
  [-16, -19],
  [-18, -10],
  [-5, -19],
  [-3, -16],
  [-18.9, 5],
  [-14, 22],
  [16, -20],
  [6, -22],
  [17, 8],
]) {
  const base = mound(x, z)
  trees.push({ x, z, base })
  box(x, base + 1.33, z, 0.32, 2.66, 0.32, 0x644731, 'trunk')
}
for (const s of [-1, 1])
  for (const t of [-1, 1]) {
    box(31 * t, 7, 43 * s, 0.26, 14, 0.26, 0x5d7d8c, 'lamp')
    for (const z of [5, 21]) {
      const x = 19 * t
      box(x, 2.25, z * s, 0.18, 4.5, 0.18, navy, 'lamp')
      box(x, 4.53, z * s, 0.78, 0.13, 0.78, amber, 'mark')
      box(x, 4.34, z * s, 0.46, 0.22, 0.46, white, 'mark')
    }
  }
// Four overlapping solid plinths. No gap at the corners or under row one.
for (const s of [-1, 1]) {
  box(0, 0.234, 54.06 * s, 102, 0.76, 7.12, 0x184858, 'wall')
  box(48.15 * s, 0.234, 0, 6.98, 0.76, 102, 0x184858, 'wall')
}
export function elevation(x, z, ref = 0) {
  let y = mound(x, z)
  if (x > 1 || z > 3) {
    for (const f of pads)
      if (f.top <= ref + 0.225 && Math.abs(x - f.x) <= f.w / 2 && Math.abs(z - f.z) <= f.d / 2)
        y = Math.max(y, f.top)
    if (x > 8 && z > 12) y = Math.max(y, helix(x, z, ref)?.height || 0)
  }
  return y
}
export function install(rig, C) {
  const { x, z, r, n } = hill
  const heights = Array.from({ length: n + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => mound(x - r + (i * 2 * r) / n, z + r - (j * 2 * r) / n))
  )
  const hillBody = new C.Body({ mass: 0, material: new C.Material({ friction: 1, restitution: 0 }) })
  hillBody.addShape(new C.Heightfield(heights, { elementSize: (2 * r) / n }))
  hillBody.position.set(x - r, 0, z + r)
  hillBody.quaternion.setFromEuler(-pi / 2, 0, 0)
  hillBody.kind = 'hill'
  rig.world.addBody(hillBody)
  rig.hill = hillBody
  const groups = new Map()
  for (const f of fixtures) {
    if (f.kind === 'mark') continue
    const id = [f.kind, Math.floor(f.x / 4), Math.floor(f.z / 4), Math.floor(f.y / 2)].join('/')
    let b = groups.get(id)
    if (!b) {
      b = new C.Body({
        mass: 0,
        material: new C.Material({
          friction: ['slide', 'rail'].includes(f.kind) ? 0.045 : 1,
          restitution: 0,
        }),
      })
      b.position.set(f.x, f.y, f.z)
      b.kind = f.kind
      rig.world.addBody(b)
      groups.set(id, b)
    }
    const q = new C.Quaternion()
    q.setFromEuler(f.pitch, f.yaw, 0, 'YXZ')
    b.addShape(
      new C.Box(new C.Vec3(f.w / 2, f.kind === 'wall' ? 4 : f.h / 2, f.d / 2)),
      new C.Vec3(f.x - b.position.x, (f.kind === 'wall' ? 3.6 : f.y) - b.position.y, f.z - b.position.z),
      q
    )
    b.aabbNeedsUpdate = true
  }
  rig.staticGroups = groups
}
