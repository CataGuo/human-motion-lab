import { plantarRange } from './ankle.js'
// Illustrative nominal controller torques in N m, not a population database.
// Each row: negative / positive on local X, Y and anatomical Z axes.
export const capacities = {
  hip: [
    [184, 128],
    [43, 49],
    [76, 101],
  ],
  knee: [
    [93, 155],
    [13, 15],
    [10, 10],
  ],
  ankle: [
    [109, 39],
    [11, 14],
    [17, 21],
  ],
  shoulder: [
    [54, 64],
    [23, 31],
    [42, 59],
  ],
  elbow: [
    [38, 57],
    [12, 14],
    [6, 6],
  ],
  wrist: [
    [9, 13],
    [5, 5],
    [6, 8],
  ],
  neck: [
    [18, 24],
    [11, 11],
    [15, 15],
  ],
  waist: [
    [102, 158],
    [53, 53],
    [62, 62],
  ],
}
const stiffness = {
  hip: [
    [1.9, 0.7],
    [1.17, 1.1],
    [1.7, 1.27],
  ],
  knee: [
    [0.69, 2.4],
    [1.9, 1.72],
    [2.6, 2.6],
  ],
  ankle: [
    [0.93, 1.45],
    [1.85, 1.5],
    [1.34, 1.72],
  ],
  shoulder: [
    [1.28, 0.73],
    [1.04, 1.15],
    [1.71, 0.91],
  ],
  elbow: [
    [2.1, 0.63],
    [0.9, 0.88],
    [2.1, 2.1],
  ],
  wrist: [
    [0.92, 1.02],
    [1.51, 1.4],
    [1.14, 1.35],
  ],
  waist: [
    [0.8, 1.7],
    [1.14, 1.14],
    [1.2, 1.2],
  ],
  neck: [
    [1, 1.15],
    [0.81, 0.81],
    [1.13, 1.13],
  ],
}
const clip = (v, a, b) => Math.min(b, Math.max(a, v))
const axes = ['x', 'y', 'z']
function signOf(j, i, v) {
  return +(v * (i === 2 ? j.side : 1) > 0)
}
export function stiffnessAt(j, i, x) {
  return stiffness[j.type][i][signOf(j, i, x)] / Math.pow(j.mobility, 1.12)
}
export function available(j, i, direction, angle, velocity, strength) {
  const sign = signOf(j, i, direction),
    cap = capacities[j.type][i][sign]
  const span = Math.max(0.04, angle > 0 ? j.high[i] : -j.low[i])
  const length = clip(1 - 0.5 * (angle / span) ** 2, 0.28, 1)
  const rate = clip(1 - 0.033 * Math.max(0, velocity * Math.sign(direction)), 0.37, 1)
  return strength * cap * length * rate
}
export function boundMotor(j, local, spin, strength) {
  for (let i = 0; i < 3; i++) {
    const axis = axes[i],
      v = local[axis]
    const max = available(j, i, v, j.actual[axis], spin[axis], strength)
    local[axis] = clip(v, -max, max)
  }
  j.active.copy(local)
  return local
}
export function mobility(j, f) {
  const s = f <= 1.6 ? f - 1 : 0.6 + 0.49 * (1 - Math.exp(-(f - 1.6)))
  for (let i = 0; i < 3; i++) {
    const spread = 1 + s * (i === 0 ? 0.4 : 0.56)
    j.low[i] *= spread
    j.high[i] *= spread
  }
  if (j.type === 'hip') {
    j.low[0] = -0.415 * (1 + s * 0.62)
    if (j.side === 1) j.high[2] = 0.73 + s * 0.78
    else j.low[2] = -0.73 - s * 0.78
    j.high[0] = Math.min(2.71, j.high[0] + 0.2)
  } else if (j.type === 'ankle') {
    j.high[0] = 0.79 + 0.41 * s
    j.low[0] = -plantarRange(f)
  } else if (j.type === 'knee') {
    j.high[0] = 0.035
    j.low[0] = Math.max(-2.91, j.low[0] - 0.07)
  } else if (j.type === 'elbow') {
    j.low[0] = -0.045
    j.high[0] = Math.min(2.8, j.high[0])
  }
  for (let i = 0; i < 3; i++) {
    const max = i === 2 ? 1.465 : 2.96
    j.low[i] = Math.max(-max, j.low[i])
    j.high[i] = Math.min(max, j.high[i])
  }
  j.mobility = f
}
export function gait(h) {
  const v = h.v / Math.sqrt(h.scale)
  const blend = (from, to) => {
    const x = clip((v - from) / (to - from), 0, 1)
    return x * x * (3 - 2 * x)
  }
  const running = blend(1.68, 2.43),
    sprint = blend(2.7, 6.4)
  const slow = blend(0, 1.25)
  const drive = clip(h.drive.force / h.cfg.weight / 8, 0, 1)
  const freq = clip(
    0.75 + slow * 1.01 + running * 0.69 + 0.64 * blend(2.45, 4.05) + 0.95 * blend(4.05, 8.8),
    0.64,
    4.64
  )
  return {
    running,
    sprint,
    slow,
    drive,
    freq,
    stance: 0.67 - 0.09 * slow - 0.17 * running - 0.157 * sprint,
    label:
      v < 0.1
        ? '站立'
        : v < 0.65
          ? '蹒跚'
          : v < 1.38
            ? '散步'
            : v < 1.94
              ? '快走'
              : v < 3
                ? '慢跑'
                : v < 4.8
                  ? '跑步'
                  : v < 8
                    ? '冲刺'
                    : '极限奔跑',
  }
}
