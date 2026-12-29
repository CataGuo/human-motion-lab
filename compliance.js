// Lightweight distal dynamics. Angle and velocity persist through contacts.
const clip = (x, a, b) => Math.min(b, Math.max(a, x))
function spring(obj, key, target, k = 115, b = 15, limit = 1.5) {
  const v = key + 'V'
  obj[v] = clip((obj[v] || 0) + 0.01 * (k * (target - (obj[key] || 0)) - b * (obj[v] || 0)), -10, 10)
  obj[key] = clip((obj[key] || 0) + 0.01 * obj[v], -limit, limit)
}
export function compliance(h) {
  const r = h.rig
  h.hands ??= [{}, {}]
  h.hair ??= {}
  const q = h.hair,
    head = r.head,
    vel = head.vectorToLocalFrame(head.velocity),
    spin = head.vectorToLocalFrame(head.angularVelocity)
  const a = clip((vel.z - (q.z ?? vel.z)) * 100, -32, 32),
    x = clip((vel.x - (q.x ?? vel.x)) * 100, -32, 32)
  q.z = vel.z
  q.x = vel.x
  spring(q, 'pitch', 0.005 * a - 0.022 * spin.x, 132, 10, 0.125)
  spring(q, 'roll', -0.005 * x - 0.023 * spin.z, 116, 9, 0.115)
  spring(q, 'twist', -0.042 * spin.y, 92, 11, 0.16)
  for (let i = 0; i < 2; i++) {
    const m = h.hands[i],
      arm = r.b['fore' + i],
      v = arm.vectorToLocalFrame(arm.angularVelocity)
    const movement = clip(Math.abs(v.x) / 8, 0, 1)
    const palm = h.office ? h.sit : 0
    const free = (1 - h.wave * (1 - i)) * (1 - palm) * (h.drop ? 0.07 : 1)
    const tap = (h.office?.[i ? 'tapR' : 'tapL'] || 0) * 35
    spring(
      m,
      'knuckle',
      (0.32 + 0.18 * movement + (0.29 + 0.2 * h.style.sprint) * h.style.running) * free +
        palm * (0.19 + 0.23 * (h.office?.keys || 0) + tap),
      palm ? 580 : 172,
      palm ? 29 : 17
    )
    spring(
      m,
      'middle',
      (0.45 + 0.24 * movement + (0.37 + 0.26 * h.style.sprint) * h.style.running) * free +
        palm * (0.24 + 0.19 * (h.office?.keys || 0) + tap),
      palm ? 510 : 130,
      palm ? 26 : 14
    )
    spring(m, 'lag', clip(-0.029 * v.x, -0.24, 0.24) * free, 155, 14, 0.23)
  }
}
