import { elevation } from './terrain.js'
export const defaults = {
  height: 180,
  weight: 72,
  strength: 1,
  flexibility: 1,
  intensity: 55,
  runMode: false,
  shoe: 1,
  skin: 0.46,
  palm: 1,
  rough: 0.065,
  grip: 0.8,
  stoop: false,
  curvature: 55,
  robe: false,
  awake: true,
}
export const radius = (200 - 68) / (2 * Math.PI)
export const lanes = [29.6, 35.35, 41.1],
  starts = [0, ...lanes, -radius, -10, 10, -8, 3.5, 9.75, 6.55, -13]
export const zones = [
  { id: 'ice', name: '冰面', x: lanes[0], z: -13.5, w: 5.45, d: 20, mu: 0.045 },
  { id: 'sticky', name: '高摩擦', x: lanes[1], z: -10.75, w: 5.45, d: 14.5, mu: 2.2 },
  { id: 'rough', name: '起伏路', x: lanes[2], z: -10.75, w: 5.45, d: 14.5 },
  { id: 'field', name: '运动场', mu: 0.81 },
]
export const find = (x, z) =>
  zones.find((v) => Math.abs(x - v.x) < v.w / 2 && Math.abs(z - v.z) < v.d / 2) || zones[3]
export const mu = (zone, c) => zone.mu ?? c.grip
export const rows = 20,
  cols = 12
export function ground(x, z, c, ref = 0) {
  const a = zones[2],
    xx = (x - a.x) / a.w + 0.5,
    zz = (z - a.z) / a.d + 0.5
  if (xx < 0 || xx > 1 || zz < 0 || zz > 1) return elevation(x, z, ref)
  return (
    c.rough *
    Math.min(1, xx * 10, zz * 12, (1 - xx) * 10, (1 - zz) * 12) *
    (0.5 +
      0.24 * Math.sin(zz * 55 + xx * 6) +
      0.17 * Math.sin(xx * 29 - zz * 22) +
      0.09 * Math.cos(zz * 19 + xx * 18))
  )
}
export function tiles(c) {
  const a = zones[2],
    w = a.w / cols,
    d = a.d / rows,
    out = []
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const x = a.x + (i + 0.5) * w - a.w / 2,
        z = a.z + (j + 0.5) * d - a.d / 2
      out.push({ x, z, w, d, h: ground(x, z, c) })
    }
  return out
}
