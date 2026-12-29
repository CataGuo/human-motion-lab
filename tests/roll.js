import assert from 'node:assert/strict'
import { Human } from '../physics.js'

// Forward is -Z. Measure the bodies, never the target speed or the HUD.
function trial(strength, intensity, flexibility, press, held) {
  const h = new Human(101, { runMode: true, strength, intensity, flexibility }, 0, 41)
  const speed = () => h.rig.parts.reduce((v, b) => v - b.velocity.z * b.mass, 0) / h.cfg.weight
  let entry,
    exit,
    finished,
    min = Infinity,
    maxJump = 0,
    previous
  for (let i = 0; i < press + 480; i++) {
    if (i === press) {
      entry = speed()
      h.action('roll')
    }
    const before = h.pose.hip.clone()
    h.step(i < press || held ? 1 : 0, 0, 0)
    if (i < press) continue
    const now = speed()
    assert.ok(Number.isFinite(now))
    assert.ok(h.pose.hip.distanceTo(before) < 0.35, 'pelvis position discontinuity')
    if (finished == null && h.lastRoll?.recovered) {
      finished = i
      exit = now
      assert.ok(h.rig.lastFeet.some((x) => x > 0.015))
    }
    if (finished != null && i > finished) maxJump = Math.max(maxJump, Math.abs(now - previous))
    previous = now
    min = Math.min(now, min)
    if (finished != null && i === finished + 30) break
  }
  assert.ok(finished != null, 'expected a completed recovery')
  return { entry, exit, min, after: speed(), maxJump }
}
const sprint = trial(14, 150, 1, 200, true)
const flexible = trial(14, 150, 4, 225, true)
const run = trial(1, 100, 1, 200, true)
const brake = trial(14, 150, 1, 200, false)
console.table({ sprint, flexible, run, brake })
for (const r of [sprint, flexible]) {
  assert.ok(r.entry > 20 && r.min > r.entry * 0.4, 'a successful high-speed roll must not stop or reverse')
  assert.ok(r.maxJump < 3, 'speed spike on handover')
}
assert.ok(run.min > 1 && run.after > run.exit, 'ordinary running resumes')
assert.ok(brake.exit > 0 && brake.after < brake.exit && brake.exit < sprint.exit, 'released input must brake')
