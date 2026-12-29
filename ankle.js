// Signed ankle angle in the shank frame. Negative pitch points the toes.
const clip = (x) => Math.min(1, Math.max(0, x))
function ease(x) {
  const u = clip(x)
  return u * u * (3 - 2 * u)
}

export function plantarRange(flex) {
  const extra = flex <= 1.6 ? flex - 1 : 0.6 + 0.49 * (1 - Math.exp(-(flex - 1.6)))
  return 0.94 + 0.5 * extra
}

// Blend propulsion into an unloaded ankle target. The foot should recover
// before touchdown and stay clear of the terrain even as the knee flexes.
export function anklePitch(h, i, shank, terrainPitch, clearance, swing, jump, stride, running) {
  const range = plantarRange(h.flex)
  const grounded = Math.min(shank + 0.72, Math.max(shank - range, terrainPitch))
  const free = 1 - ease((h.rig?.lastFeet?.[i] || 0) / 0.22)
  const room = ease((clearance - 0.085) / 0.13)
  const earlySwing = ease(swing / 0.18) * (1 - ease((swing - 0.22) / 0.32))
  const flight = ease(jump.float / 0.16) * (1 - ease((jump.float - 0.48) / 0.32))
  const push = earlySwing * stride * (0.48 + 0.28 * running)
  const point = Math.max(push, flight * jump.weight)
  const aim = shank - range * (0.48 + 0.39 * flight + 0.06 * running)
  return grounded + free * room * point * (Math.min(grounded, aim) - grounded)
}
