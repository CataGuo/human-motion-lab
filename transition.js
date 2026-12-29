// Local heel / forefoot roll and one closing action. No world-space
// foot targets. Friction and the current joint state determine actual slip.
const clip = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const ease = (x) => {
  x = clip(x)
  return x * x * (3 - 2 * x)
}
export function turnIntent(h, canPivot, steer) {
  const p = (h.pivot ??= {
    side: 0,
    effort: 0,
    arc: 0,
    closing: 0,
    rest: 0,
    lag: 0,
    rate: 0,
    arm: 0,
    weight: 0,
  })
  const speed = Math.abs(h.turn),
    request = canPivot ? ease((Math.max(speed, Math.abs(steer) * 0.52) - 0.09) / 1.28) : 0
  if (!canPivot) {
    p.side = p.arc = p.closing = p.rest = 0
  } else if (request > 0.08) {
    // Accumulate the whole commanded turn, not successive yaw detents.
    const side = Math.sign(h.turn || steer)
    if (p.side && side !== p.side && speed > 0.38) p.arc = 0
    if (!p.side || speed > 0.38) p.side = side
    p.arc += 0.01 * speed
    p.closing = p.rest = 0
  } else if (p.side) {
    p.rest += 0.01
    if (p.rest > 0.04) p.closing += (0.01 * (0.85 + 0.15 * h.drive.control)) / 0.31
    if (p.closing >= 1) p.side = p.arc = p.closing = p.rest = 0
  }
  const target = canPivot ? Math.min(1, p.arc / 1.18) * ease((1.02 - p.closing) / 0.85) : 0
  const grip = clip(h.rig.traction / 0.65)
  p.weight += (target * grip - p.weight) * 0.15
  p.effort += (request * grip - p.effort) * 0.14
  p.lag += 0.13 * ((canPivot ? h.turn : 0) - p.lag)
  p.rate += 0.01 * (95 * (-0.085 * p.lag - p.arm) - 12 * p.rate)
  p.arm += 0.01 * p.rate
}
export function pivotFoot(h, side) {
  const p = h.pivot
  if (!p?.side) return { yaw: 0, pitch: 0, lift: 0, z: 0, x: 0 }
  // For a left turn, use the left heel and right forefoot. Reverse
  // the roles for a right turn. Release the trailing foot only once.
  const lead = p.side * side < 0
  const close = lead ? 0 : Math.sin(Math.PI * clip(p.closing)) ** 2 * ease(p.arc / 0.85)
  const press = p.effort * (0.28 + 0.72 * ease(p.arc / 0.62))
  const pitch = press * (lead ? 0.21 : -0.36)
  return {
    yaw: lead ? 0.022 * p.lag : -0.075 * p.lag,
    pitch,
    lift: (lead ? 0.012 : 0.035) * press + 0.073 * close,
    z: (lead ? -0.066 : 0.084) * p.weight - 0.052 * close,
    x: side * (0.019 * p.weight + 0.016 * close),
  }
}
// Settle on the next weight transfer. Do not restart a periodic swing
// as speed falls through the gait threshold.
export function settle(h, pace, plan) {
  const d = h.drive
  const stopping = !pace && !d.command && h.jumpT < 0 && !h.goalSit
  const vrel = h.v / Math.max(0.45, plan.speed)
  if (!stopping || vrel > 0.61) h.finish = null
  if (stopping && h.blend > 0 && !h.finish && vrel <= 0.61) {
    const a = h.phase
    const next = Math.ceil(a - 0.14) + 0.14
    h.finish = { limit: next - a > 0.79 ? a + 0.23 : next }
  }
  const f = h.finish
  if (!f) return false
  const remaining = Math.max(0, f.limit - h.phase)
  h.phase += Math.min(remaining, 0.01 * h.hz * clip(vrel * 1.46 + 0.11) * Math.min(1, remaining * 8))
  h.blend = Math.max(0, h.blend - 0.01 * (1.55 + 1.55 * (1 - clip(vrel))))
  if (!h.blend) h.phase = 0.48
  return true
}
