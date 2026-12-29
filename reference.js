// Independent physical reference. Uses body pose and contact forces.
import { elevation } from './terrain.js'
import { Vector3 } from 'three'
export class Outcome {
  constructor() {
    this.fallen = false
    this.low = 0
    this.touched = false
    this.tilt = 0
    this.state = '直立'
    this.firstContact = null
    this.at = null
    this.impact = 0
  }
  read(p, contacts, t, s) {
    const axis = new Vector3(0, 1, 0).applyQuaternion(p.body)
    this.tilt = (Math.acos(Math.max(-1, Math.min(1, axis.y))) * 180) / Math.PI
    let touch = false,
      force = 0
    for (const c of contacts) {
      const a = c.bi.key ? c.bi : c.bj,
        env = a === c.bi ? c.bj : c.bi
      if (
        !a.key ||
        env.key ||
        ((env.kind === 'bench' || env.kind === 'chair' || (env.kind === 'slide' && this.tilt < 32)) &&
          a.key === 'pelvis')
      )
        continue
      if (
        /^(torso|head|pelvis|upper|fore|hand)/.test(a.key) &&
        Math.abs(c.ni.y) > 0.36 &&
        Math.abs(c.multiplier) > 1.0
      ) {
        touch = true
        if (/^(torso|head|pelvis)/.test(a.key)) this.lastCore = t
        force += Math.abs(c.multiplier)
      }
    }
    this.impact = Math.max(this.impact, force)
    const head = (p.head.y - elevation(p.head.x, p.head.z, p.hip.y)) / s,
      hip = (p.hip.y - elevation(p.hip.x, p.hip.z, p.hip.y)) / s
    if (touch && head < 1.3 && (hip < 0.82 || this.tilt > 44)) {
      if (this.firstContact == null) this.firstContact = t
      this.lastTouch = t
    }
    this.touched = t - (this.lastTouch ?? -10) < 0.35
    const low = head < 1.1 && hip < 0.87 && (this.tilt > 48 || (hip < 0.3 && head < 0.84))
    // A loaded palm and a low trunk can still be a successful catch. Let
    // the measured head trajectory distinguish unloading from collapse.
    const climbing = head > (this.previousHead ?? head) + 0.0007
    this.previousHead = head
    const core = t - (this.lastCore ?? -10) < 0.18
    const braced = !core && hip > 0.32 && head > 0.48 && (climbing || head > 0.68)
    this.low = low && this.touched && !braced ? this.low + 0.01 : Math.max(0, this.low - 0.02)
    if (this.low >= 0.3 && !this.fallen) {
      this.fallen = true
      this.at = t
    }
    this.state = this.fallen
      ? '已倒地'
      : low
        ? '低姿态待确认'
        : hip < 0.66
          ? '坐姿或屈身'
          : this.tilt > 46
            ? '倾斜'
            : '未倒地'
  }
}
