import { Vector3 } from 'three'

// Model-space dimensions. The rendered seat and rigid box use the same center.
export const bench = { width: 0.58, thickness: 0.065, depth: 0.43, top: 0.372, offset: 0.076 }

export function approachSeat(h) {
  if (!h.goalSit || h.sit > 0) return true
  const v = h.rig.pelvis.velocity
  // The input delay can still contain steps requested before the seat command.
  return (
    h.jumpT < 0 &&
    !h.rig.rescue &&
    h.rig.supported &&
    !h.drive.inputs.some((input) => input[0]) &&
    h.drive.command < 0.01 &&
    h.v < 0.04 &&
    Math.hypot(v.x, v.z) < 0.14 &&
    Math.abs(v.y) < 0.16 &&
    Math.abs(h.turn) < 0.05 &&
    h.blend < 0.01
  )
}

export function syncBench(rig, pose) {
  const h = rig.h
  if (h.drop && !rig.rising) return
  if (h.office || h.sit <= 0.54) {
    if (rig.seat) {
      rig.world.removeBody(rig.seat)
      rig.props = rig.props.filter((p) => p.b !== rig.seat)
      rig.seat = null
    }
    return
  }
  if (rig.seat) return
  const { width, thickness, depth, top, offset } = bench
  const pos = new Vector3(0, top - thickness / 2, offset).multiplyScalar(h.scale).applyQuaternion(pose.yaw)
  pos.add(new Vector3(h.x, h.floorY, h.z))
  rig.seat = rig.add('bench', pos, [width * h.scale, thickness * h.scale, depth * h.scale], pose.yaw)
}

export function buildBench(group, box, surface, legs) {
  const { width, thickness, depth, top } = bench
  box(group, surface, width, thickness, depth, 0, 0, 0)
  const length = top - thickness
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      box(group, legs, 0.046, length, 0.047, x * (width / 2 - 0.04), -top / 2, z * (depth / 2 - 0.04))
    }
}

export function drawBench(group, h) {
  const seat = h.rig.seat
  group.visible = !!seat
  if (!seat) return
  group.scale.setScalar(h.scale)
  group.position.copy(seat.position)
  group.quaternion.copy(seat.quaternion)
}
