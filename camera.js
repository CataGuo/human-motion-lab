// Input -> bounded relative deltas -> spring-follow camera. The view never
// writes back to the heading while Ctrl is held or while offset decays.
const clip = (v, a, b) => Math.min(b, Math.max(a, v))
const arc = (x) => Math.atan2(Math.sin(x), Math.cos(x))
export class Look {
  constructor() {
    this.reset(0, 0.25)
  }
  reset(yaw, pitch) {
    this.yaw = yaw
    this.pitch = pitch
    this.offset = 0
    this.tilt = 0
    this.ctrl = false
    this.dx = this.dy = 0
    this.angle = yaw
    this.elevation = pitch
    this.distance = 0
    this.lastInput = -1e5
  }
  hold(f) {
    if (this.ctrl === f) return
    this.ctrl = f
    this.dx = this.dy = 0
  }
  move(x, y, drag = false) {
    if (!Number.isFinite(x + y) || Math.abs(x) > 600 || Math.abs(y) > 540) return
    this.dx = clip(this.dx - clip(x, -150, 150) * (drag ? 0.007 : 0.0031), -0.64, 0.64)
    this.dy = clip(this.dy + clip(y, -145, 145) * (drag ? 0.005 : 0.0025), -0.41, 0.41)
    if (!this.ctrl) this.lastInput = performance.now()
  }
  tick(ms, guide = null) {
    const t = Math.min(40, Math.max(0, ms)) / 1000
    const dx = clip(this.dx, -t * 7, t * 7),
      dy = clip(this.dy, -t * 5, t * 5)
    this.dx -= dx
    this.dy -= dy
    if (this.ctrl) {
      this.offset = clip(this.offset + dx, -Math.PI, Math.PI)
      this.tilt = clip(this.tilt + dy, 0.025 - this.pitch, 1.42 - this.pitch)
    } else {
      this.yaw += dx
      this.pitch = clip(this.pitch + dy, 0.025, 1.42)
      const k = 1 - Math.exp(-t * 11)
      this.offset -= clip(this.offset * k, -t * 8, t * 8)
      this.tilt *= 1 - k
    }
    if (guide !== null && performance.now() - this.lastInput > 750 && !this.ctrl)
      this.yaw += clip(arc(guide - this.yaw), -3.2 * t, 3.2 * t)
    const ease = 1 - Math.exp(-t * 31)
    this.angle += clip(arc(this.yaw + this.offset - this.angle) * ease, -t * 8, t * 8)
    this.elevation += clip((this.pitch + this.tilt - this.elevation) * ease, -t * 5, t * 5)
  }
  range(wanted, ms) {
    if (!this.distance) this.distance = wanted
    const t = Math.min(0.04, ms * 0.001)
    const rate = wanted < this.distance ? 17 : 8
    const change = (wanted - this.distance) * (1 - Math.exp(-t * rate))
    this.distance += clip(change, -t * 18, t * 14)
    return this.distance
  }
}
