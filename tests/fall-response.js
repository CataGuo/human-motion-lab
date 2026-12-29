import assert from 'node:assert/strict'
import { Human } from '../physics.js'
import { lanes } from '../land.js'
import { discomfort, pressure, strain } from '../fall-response.js'

// Sample actual contacts and poses independently of UI state.
function trial(kind, awake, { seed = 101, intensity = 60, at = 160, runMode = false, palm = 1 } = {}) {
  const ice = kind === 'ice'
  const h = new Human(seed, { awake, intensity, runMode, palm }, ice ? lanes[0] : 0, ice ? 0 : 24)
  const r = h.rig
  let firstFall = null,
    handLoad = 0,
    frames = 0,
    maxStep = 0,
    firstImpact = null,
    contact = 0,
    flex = 0
  let started = false,
    handOnFloor = false,
    transferred = false,
    adjusted = false
  for (let i = 0; i < 950; i++) {
    if (!ice && i === at) h.fall(kind)
    const hip = h.pose.hip
    h.step(Number(i >= 61 && !started))
    if (!h.drop && !started) continue
    started = true
    const a = r.response
    maxStep = Math.max(maxStep, h.pose.hip.distanceTo(hip))
    assert.ok(Number.isFinite(maxStep))
    if (h.reference.fallen) firstFall ??= i
    if (a.adjusting) {
      assert.ok(awake && firstFall && kind !== 'limp' && !r.rising)
      adjusted = true
    }
    if (a.catch) transferred = true
    for (const c of r.world.contacts) {
      if (!!c.bi.key === !!c.bj.key || c.multiplier < 1) continue
      const name = c.bi.key || c.bj.key
      if (/^(head|torso|pelvis)/.test(name)) firstImpact ??= i
    }
    for (const [index, hand] of r.palms.hands.entries()) {
      if (hand.normal < 0.3 || firstFall) continue
      handOnFloor = true
      handLoad += hand.normal
      frames++
      flex = Math.max(flex, r.chain['fore' + index].actual.x)
    }
    if (r.resting || (!h.drop && a.stage === 'saved')) break
  }
  const trapped = [...pressure(r)].filter(([b, p]) => b.key.startsWith('hand') && p.value > 0.08).length
  return {
    h,
    firstFall,
    handOnFloor,
    frames,
    handLoad,
    firstImpact,
    maxStep,
    transferred,
    adjusted,
    trapped,
    flex,
  }
}

for (const [kind, awake] of [
  ['trip', true],
  ['stairs', true],
  ['trip', false],
]) {
  const t = trial(kind, awake)
  const { h } = t
  assert.ok(t.handOnFloor && t.frames >= 4 && t.handLoad > 10 && t.transferred)
  assert.equal(t.firstImpact, null)
  assert.equal(t.firstFall, null)
  assert.ok(!h.drop && h.rig.lastFeet.some((f) => f > 0.05) && h.reference.tilt < 24)
  assert.ok(t.maxStep < 0.08 && !h.rig.lastRise)
  assert.equal(h.rig.response.stage, 'saved')
  for (let i = 0; i < 100; i++) h.step()
  assert.ok(!h.drop && !h.reference.fallen)
  console.log(
    kind,
    awake,
    'palm impulse',
    t.handLoad.toFixed(1),
    'Ns, maximum loaded elbow flexion',
    Math.round((t.flex * 180) / Math.PI),
    'deg'
  )
}
const slick = trial('trip', true, { palm: 0 })
assert.ok(!slick.transferred && slick.firstFall)
const off = trial('ice', false, { intensity: 80 })
const on = trial('ice', true, { intensity: 80 })
assert.ok(off.firstFall && off.firstFall === on.firstFall)
assert.ok(on.adjusted && !off.adjusted && on.h.rig.resting && off.h.rig.resting)
assert.ok(on.h.drop && !on.h.rig.rising && on.h.reference.fallen)
assert.ok(discomfort(on.h.rig) < discomfort(off.h.rig))
console.log(
  'Ice, residual joint strain index',
  discomfort(off.h.rig).toFixed(2),
  '->',
  discomfort(on.h.rig).toFixed(2)
)
off.h.cfg.awake = true
off.h.step()
assert.ok(off.h.rig.response.adjusting && !off.h.rig.resting)
off.h.cfg.awake = false
off.h.step()
assert.equal(off.h.rig.response.adjusting, false)
on.h.action('rise')
assert.ok(on.h.rig.rising)
on.h.step()
assert.equal(on.h.rig.response.adjusting, false)
const options = { seed: 100, intensity: 95, at: 155, runMode: true }
const pinned = trial('stairs', false, options)
const free = trial('stairs', true, options)
assert.ok(pinned.firstFall && free.firstFall === pinned.firstFall)
assert.ok(pinned.trapped && !free.trapped && free.h.drop)
console.log('Stair trial, hands under pressure', pinned.trapped, '->', free.trapped)
const loss = trial('limp', true)
assert.ok(loss.firstFall && !loss.adjusted && !loss.transferred && loss.h.rig.response.impulse === 0)
assert.equal(strain({ type: 'elbow', elastic: { x: -3, y: 2, z: 0 } }).length(), 0)
assert.equal(strain({ type: 'elbow', elastic: { x: 6, y: 0, z: 0 } }).length(), 0)
console.log('PASS contact rescue, rest, switch, manual override and loss of consciousness')
