// Continuously evaluated motor targets. All values are soft intentions for
// the torque/force servos. No segment transform is written by these curves.
const clip = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
function smooth(x) {
  x = clip(x)
  return x * x * (3 - 2 * x)
}
export function jumpDrive(h) {
  const d = h.drive,
    t = h.jumpT
  if (t < 0)
    return {
      long: 0,
      reach: 0,
      hang: 0,
      cycle: 0,
      weight: 0,
      load: 0,
      arm: 0,
      flex: 0,
      wrist: 0,
      push: 0,
      land: 0,
      float: 0,
    }
  const prep = t / d.prep,
    extension = clip(d.push / (d.compression || 0.161 * h.scale))
  const air = d.air ? clip(d.elapsed / Math.max(0.08, d.duration)) : d.landed ? 1 : 0
  const rebound = d.landed ? clip(d.elapsed / 0.33) : 0
  const weight = smooth(prep * 2.1) * (1 - smooth(rebound))
  const load = smooth(prep) * (1 - smooth(Math.sqrt(extension)))
  const upswing = smooth((t - 0.54 * d.prep) / Math.max(0.23, 0.46 * d.prep + 0.235))
  const returnArm = smooth((air - 0.26) * 1.31)
  // Choose a mixture of the knee-drive, hang and landing intentions
  // from measured forward momentum, time to apex and descent velocity.
  const vForward = -h.vx * Math.sin(h.yaw) - h.vz * Math.cos(h.yaw)
  const long = smooth((vForward - 1.8) / 3.5) * smooth((d.duration - 0.22) / 0.29)
  const descent = smooth((air - 0.37) / 0.51)
  const hang = long * Math.sin(Math.PI * air) ** 2
  const reach = long * descent * (1 - smooth(rebound * 2.5))
  const cycle = long * Math.sin(2 * Math.PI * air) * smooth(air * 4)
  return {
    reach,
    hang,
    cycle,
    long,
    weight,
    load,
    arm: (-0.46 + 1.92 * upswing - 0.93 * returnArm) * (1 - 0.82 * d.runningJump),
    flex:
      0.46 +
      0.92 * smooth((t - 0.2 * d.prep) / Math.max(0.28, d.prep)) -
      0.63 * smooth((air - 0.08) * 1.66) +
      0.23 * returnArm,
    wrist: -0.13 + 0.32 * upswing - 0.32 * returnArm,
    push: Math.sqrt(extension) * (1 - smooth(air * 3)) * (d.jumpPower > 0 ? 1 : 0),
    land: d.landed ? Math.sin(Math.PI * rebound) : 0,
    float: air,
  }
}
export function strideToe(f, stance, walk) {
  const phase = f / stance
  return walk * smooth((phase - 0.62) / 0.38) * (1 - smooth((phase - 1) / 0.35))
}
export function jointTargets(h, step, side, phase, jump, deep) {
  const { running: run, sprint, slow } = h.style
  const swing = side * Math.cos(phase - 0.19)
  const arm =
    -0.086 +
    0.116 * step +
    deep * 0.99 +
    step * ((0.13 + 0.17 * slow + 0.23 * run + 0.33 * sprint) * swing - 0.11 - 0.18 * run + 0.07 * sprint)
  const bend =
    0.218 + step * (0.152 + 0.9 * run + 0.36 * sprint + (0.12 + 0.14 * sprint) * swing) + 1.06 * deep
  return {
    shoulder: arm + (jump.arm - arm) * jump.weight,
    elbow: bend + (jump.flex - bend) * jump.weight,
    splay:
      side *
      (0.028 +
        0.077 * step +
        0.34 * deep +
        0.036 * Math.sin(phase) * step +
        jump.weight * (0.16 + 0.07 * jump.land)),
    wrist: jump.wrist * jump.weight - 0.14 * step * Math.sin(phase - 0.52) * side,
    inward: side * (0.035 + 0.11 * run) * step,
  }
}
