import assert from 'node:assert/strict'
import { Human } from '../physics.js'
import { lanes } from '../land.js'

function advance(h, n, pace = 0) {
  for (let i = 0; i < n; i++) {
    h.step(pace)
    assert.ok(Number.isFinite(h.drive.com))
    assert.ok(h.rig.lastFeet.every((v) => Number.isFinite(v) && v >= 0))
    for (const part of h.rig.parts) {
      assert.ok(Number.isFinite(part.position.lengthSquared()))
      assert.ok(Math.abs(Math.hypot(...part.quaternion.toArray()) - 1) < 0.001)
    }
  }
}

function trial(cfg = {}, x = 0) {
  const h = new Human(101, cfg, x)
  advance(h, 61)
  return h
}
const rest = trial()
rest.cfg.strength = 3
rest.cfg.intensity = 120
advance(rest, 140)
assert.equal(rest.count, 0)
assert.equal(rest.reference.fallen, false)
assert.ok(rest.rig.lastFeet.every((v) => v > 0))
console.log('PASS standing and parameter changes')

const walk = trial({ intensity: 60 })
const run = trial({ intensity: 60, runMode: true })
for (const h of [walk, run]) {
  advance(h, 350, 1)
  assert.ok(h.count > 3 && !h.drop)
  assert.equal(h.count, h.contacts.length)
}
assert.ok(run.distance > walk.distance)
console.log('PASS walking and running', walk.count, run.count)

const jump = trial({ intensity: 60 })
jump.action('jump')
advance(jump, 200)
assert.ok(jump.drive.jumpH > 0.05 && jump.drive.airTime > 0)
assert.ok(jump.jumpT < 0 && jump.rig.supported)
console.log('PASS jump and landing', jump.drive.jumpH.toFixed(3), 'm')

const seat = trial()
for (const action of ['sit', 'bounce', 'bounce']) {
  seat.action(action)
  advance(seat, 160)
  assert.ok(seat.sit > 0.95 && seat.lapRest > 0.8)
  assert.equal(seat.count, 0)
}
seat.action('sit')
advance(seat, 140)
seat.action('office')
advance(seat, 280)
assert.ok(seat.office && seat.rig.station)
assert.equal(seat.count, 0)
console.log('PASS seating, leg movement and office')

for (const kind of ['trip', 'stairs', 'stool']) {
  const h = trial()
  h.fall(kind)
  advance(h, 130)
  assert.ok(h.rig.props.length > 0 && !h.drop && !h.reference.fallen)
}
console.log('PASS obstacles at rest')

const ice = trial({ intensity: 80 }, lanes[0])
advance(ice, 390, 1)
assert.equal(ice.rig.kind, 'ice')
assert.ok(ice.reference.fallen)
console.log('PASS entering ice')

const fall = trial()
fall.fall('limp')
advance(fall, 360)
assert.ok(fall.reference.fallen)
fall.action('rise')
advance(fall, 650)
assert.ok(!fall.drop && !fall.reference.fallen && fall.rig.lastRise)
console.log('PASS collapse and recovery')
