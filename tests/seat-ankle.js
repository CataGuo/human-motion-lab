import assert from 'node:assert/strict'
import { Human } from '../physics.js'
import { Euler, Quaternion } from 'three'
import { plantarRange } from '../ankle.js'

function sitAfterMoving(action, intensity, runMode, strength, height, heading = 0) {
  const h = new Human(101, { intensity, runMode, strength, height }, 0, 41, heading)
  for (let i = 0; i < 200; i++) h.step(1, heading, heading)
  const entry = h.v
  h.action(action)
  let atRest = 0,
    loaded = 0,
    anchor
  for (let i = 0; i < 540; i++) {
    h.step(0, heading, heading)
    assert.ok(!h.drop)
    if (!h.sit) {
      assert.ok(!h.rig.seat && !h.rig.station)
      continue
    }
    if (!atRest) {
      atRest = i
      assert.ok(h.v < 0.04)
    }
    const seat = h.rig.seat
    if (seat) {
      anchor ??= seat.position.clone()
      assert.ok(anchor.distanceTo(seat.position) < 1e-6)
    }
    if (i < 490) continue
    assert.ok(h.sit > 0.99)
    const support = seat || h.rig.station?.bodies.chair
    assert.ok(support)
    const pelvis = h.rig.pelvis
    const local = support.pointToLocalFrame(pelvis.position)
    assert.ok(Math.hypot(local.x, local.z) < 0.16 * h.scale)
    if (
      h.rig.world.contacts.some(
        (c) =>
          ((c.bi === support && c.bj === pelvis) || (c.bj === support && c.bi === pelvis)) && c.multiplier > 1
      )
    )
      loaded++
  }
  assert.ok(loaded >= 40, action + ' loaded frames ' + loaded)
  console.log(action, height, entry.toFixed(2) + ' m/s', 'seat contact', loaded + '/50')
  h.action(action === 'office' ? 'office' : 'sit')
  for (let i = 0; i < 220; i++) h.step()
  assert.ok(!h.rig.station && !h.rig.seat && !h.sit)
}
sitAfterMoving('sit', 80, false, 1, 140, 0.4)
sitAfterMoving('sit', 100, true, 1, 180)
sitAfterMoving('sit', 150, true, 14, 180)
sitAfterMoving('bounce', 60, true, 1, 210)
sitAfterMoving('office', 60, true, 1, 180)

function jump(flexibility) {
  const h = new Human(101, { intensity: 80, flexibility })
  let min = 0
  for (let i = 0; i < 220; i++) {
    if (i === 60) h.action('jump')
    h.step()
    for (const j of [h.rig.chain.shoe0, h.rig.chain.shoe1]) {
      const rel = new Quaternion()
        .copy(j.a.quaternion)
        .invert()
        .multiply(new Quaternion().copy(j.b.quaternion))
      const angle = new Euler().setFromQuaternion(rel, 'XZY').x
      assert.ok(angle >= -plantarRange(flexibility) - 0.001)
      if (h.drive.measuring) min = Math.min(min, angle)
      if (i === 219) assert.ok(Math.abs(angle) < 0.25)
    }
  }
  assert.ok(!h.drop && h.rig.lastFeet.every((x) => x > 0))
  return (-min * 180) / Math.PI
}
const angles = [1, 1.6, 4].map(jump)
assert.ok(angles[0] > 35 && angles[0] < 55 && angles[1] > angles[0] && angles[2] > angles[1])
console.log(
  'PASS seated loads and flight plantar flexion (degrees)',
  angles.map((v) => v.toFixed(1))
)
