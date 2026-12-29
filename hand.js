import { Vector3 as V, Quaternion as Q } from 'three'
import { Vec3, Sphere } from 'cannon-es'

// Local -Y runs toward the fingers, and the inward X face is the palm.
// All distances below are relative to the wrist at the reference height.
export const wristOffset = 0.067
export function buildHand(body, s) {
  const side = body.key === 'hand0' ? -1 : 1
  const pad = (region, along, r, across, inset) => {
    const sphere = new Sphere(r * s)
    sphere.region = region
    body.addShape(sphere, new Vec3(-side * inset * s, (wristOffset - along) * s, across * s))
  }
  for (const z of [-0.017, 0.017]) {
    pad('heel', 0.026, 0.024, z, 0.005)
    pad('pad', 0.085, 0.024, z, 0.005)
    pad('finger', 0.146, 0.015, z, 0)
  }
}

// The engine can reorder the two shapes independently of the two bodies.
// Test the normal against the anatomical palm at solve time.
export function handRegion(eq, body) {
  const region = (eq.si.body === body ? eq.si : eq.sj).region
  if (region === 'finger') return 'finger'
  const local = body.vectorToLocalFrame(eq.ni)
  const facing = local.x * (body.key === 'hand0' ? 1 : -1) * (body === eq.bi ? 1 : -1)
  return facing > 0.8 ? region || 'other' : 'other'
}
export function isPalm(region) {
  return region === 'heel' || region === 'pad'
}

export function palmPose(facing, side) {
  return new Q()
    .setFromAxisAngle(new V(0, 1, 0), facing)
    .multiply(new Q().setFromAxisAngle(new V(1, 0, 0), Math.PI / 2))
    .multiply(new Q().setFromAxisAngle(new V(0, 1, 0), (side * Math.PI) / 2))
}
