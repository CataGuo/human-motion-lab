import assert from 'node:assert/strict'
import * as C from 'cannon-es'
import { Human } from '../physics.js'
import { PalmSolver } from '../palm.js'
import { defaults, lanes } from '../land.js'

function checkBudget(h) {
  assert.ok(Number.isFinite(h.slip) && h.normal >= 0)
  assert.ok(h.shear <= h.capacity + 1e-8, 'friction must stay inside the contact cone')
}

// Controlled test fixture. Prevent the pad from rolling, leave all three
// translations free. Gravity and the applied press give the specified load.
function bench({
  x = 0,
  z = -10,
  pull = 35,
  press = 100,
  angle = 0,
  palm = 1,
  floorFactor = 1,
  skin = 0.46,
  region = 'pad',
  back = false,
} = {}) {
  const world = new C.World({ gravity: new C.Vec3(0, -9.81, 0) })
  const floor = new C.Body({ shape: new C.Plane(), material: new C.Material({ friction: floorFactor }) })
  floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0)
  const pad = new C.Body({
    mass: 0.55,
    fixedRotation: true,
    linearDamping: 0,
    position: new C.Vec3(x, 0.043, z),
    shape: new C.Sphere(0.043),
    material: new C.Material({ friction: skin }),
  })
  pad.key = 'hand0'
  pad.shapes[0].region = region
  pad.quaternion.setFromEuler(0, 0, ((back ? 1 : -1) * Math.PI) / 2)
  world.addBody(floor)
  world.addBody(pad)
  const solver = (world.solver = new PalmSolver({ floor, c: { ...defaults, palm, skin } }))
  for (let i = 0; i < 60; i++) {
    const force = i < 40 ? 0 : pull
    pad.force.set(Math.cos(angle) * force, 9.81 * pad.mass - press, Math.sin(angle) * force)
    solver.begin()
    world.step(0.005)
    solver.sample(0.005)
    checkBudget(solver.hands[0])
    assert.equal(solver.hands[1].normal, 0)
  }
  const result = solver.hands[0]
  if (back || region === 'finger') assert.equal(result.purchase, 0)
  assert.ok(Math.abs(result.normal / 0.005 - press) < 0.5)
  return { mm: 1000 * Math.hypot(pad.position.x - x, pad.position.z - z), force: result.shear / 0.005 }
}

for (const face of [{ back: true }, { region: 'finger', press: 12 }]) {
  const test = { ...face, pull: 8, skin: 0.2 }
  assert.deepEqual(bench({ ...test, palm: 0 }), bench({ ...test, palm: 2 }))
}
const dry = bench(),
  ice = bench({ x: lanes[0] }),
  off = bench({ floorFactor: 0 })
console.log('100 N press, 35 N pull, 100 ms displacement (mm)', { dry: dry.mm, ice: ice.mm, off: off.mm })
assert.ok(dry.mm < 1 && Math.abs(dry.force - 35) < 0.2)
assert.ok(ice.mm > 100 && ice.mm < off.mm && off.force === 0)
assert.deepEqual(bench({ palm: 0 }), off)
assert.deepEqual(bench({ skin: 0 }), dry)
assert.ok(bench({ press: 25 }).mm > 50)
assert.ok(bench({ pull: 100 }).mm > 50)
assert.ok(bench({ pull: 100, x: lanes[1] }).mm < 1)
assert.ok(bench({ pull: 100, palm: 1.5 }).mm < 1)
assert.ok(Math.abs(bench({ pull: 100, angle: Math.PI / 4 }).mm - bench({ pull: 100 }).mm) < 0.1)

// A fast walk onto ice should produce loaded sliding contacts, not a pin.
const iceTrial = new Human(101, { intensity: 80 }, lanes[0])
let sliding = false
for (let i = 0; i < 450; i++) {
  iceTrial.step(Number(i >= 61))
  for (const hand of iceTrial.rig.palms.hands) {
    checkBudget(hand)
    if (iceTrial.drop && hand.normal > 0.1 && hand.slip / hand.normal > 0.3) sliding = true
  }
}
assert.ok(iceTrial.reference.fallen && sliding)

function recover(action, palm) {
  const human = new Human(101, { intensity: 60, palm })
  let load = 0,
    slip = 0,
    stable = 0,
    steady = 0
  const run = [0, 0]
  for (let i = 0; i < 890; i++) {
    if (i === 80) human.fall('limp')
    if (i === 335) human.action(action)
    human.step()
    if (i < 335) continue
    for (const [side, h] of human.rig.palms.hands.entries()) {
      checkBudget(h)
      if (!palm) assert.equal(h.palmShear, 0)
      if (h.palm >= 0.1) {
        load += h.palm
        slip += h.palmSlip
      }
      run[side] = h.palm >= 0.1 && h.palmSlip / h.palm < 0.04 ? run[side] + 1 : 0
      stable = Math.max(stable, run[side])
      if (run[side]) steady++
    }
    if (human.rig.lastRise) break
  }
  return { steady, load, speed: slip / load, stableSeconds: stable / 100, stood: !!human.rig.lastRise }
}
const normal = recover('rise', 1),
  smooth = recover('rise', 0)
console.log('Recovery, impulse-weighted slip (m/s)', { normal, smooth })
assert.ok(normal.stood && normal.stableSeconds >= 0.1 && normal.speed < smooth.speed * 0.5)
assert.ok(recover('sweep', 1).stood)
assert.ok(recover('kip', 1).stood)

for (const mode of [0, 1, 2, 3]) {
  const human = new Human(101, { intensity: mode === 3 ? 100 : 60, runMode: mode >= 2 })
  for (let i = 0; i < 680 && !human.rig.lastRise; i++) {
    if (i === 200) human.action('roll')
    human.step(Number(mode > 0 && i < 630), 0, 0)
  }
  assert.ok(human.lastRoll?.recovered, 'roll mode ' + mode)
}
console.log('PASS palm contact, rise, sweep, kip and four roll entries')
