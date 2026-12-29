import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import * as T from 'three'
import { localizeTexture, t } from './locale.js'
import { tiles, zones, ground } from './land.js'
const mat = (color, ext = {}) => new T.MeshStandardMaterial({ color, ...ext })
function add(g, o, x = 0, y = 0, z = 0) {
  g.add(o)
  o.position.set(x, y, z)
  return o
}
function mesh(g, geo, m, ...v) {
  return add(g, new T.Mesh(geo, m), ...v)
}
function box(g, m, x, y, z, ...v) {
  return mesh(g, new T.BoxGeometry(x, y, z), m, ...v)
}
export function hair(head) {
  const tones = ['#e5c476', '#f2d998', '#ffe9ab', '#efd28c', '#dec284'].map((color) =>
    mat(color, { roughness: 0.54 })
  )
  const cap = mesh(head, new T.SphereGeometry(1, 32, 22), tones[0], 0, 0.049, 0.027)
  cap.scale.set(0.107, 0.103, 0.108)
  const locks = tones.map(() => [])
  for (const side of [-1, 1]) {
    for (let j = 0; j < 25; j++) {
      const a = (j / 24) * Math.PI,
        ca = Math.cos(a),
        sa = Math.sin(a)
      const points = [
        [0.002, 0.145, -0.102 * ca],
        [0.043, 0.149 - 0.017 * ca * ca, -0.117 * ca],
        [0.094 - 0.045 * ca ** 2, 0.116, -0.134 * ca],
        [0.114 - 0.058 * ca ** 2, 0.078, -0.137 * ca],
        [0.122 - 0.05 * ca ** 2, 0.034 - 0.034 * (1 - ca), -0.117 * ca],
        [
          0.117 - 0.044 * ca ** 2,
          -0.047 + 0.099 * ca ** 6 - 0.037 * (1 - ca) + 0.011 * Math.cos(j * 3),
          -0.102 * ca,
        ],
      ]
      if (ca < 0) {
        points[3][0] = 0.111 * sa
        points[3][2] = -0.136 * ca
        points[4][0] = 0.12 * sa
        points[4][2] = -0.139 * ca
        points[5][0] = 0.121 * sa
        points[5][2] = -0.116 * ca
      }
      // The part and short fringe stay above the visor. Side and rear
      // strands continue down toward C7, with small variations at the tips.
      const length = Math.max(0, Math.min(1, (0.88 - ca) * 1.78))
      if (length > 0) {
        const tip = points[5]
        tip[1] -= 0.035 * length
        points.push([
          tip[0] * 0.92,
          tip[1] * (1 - length) + (-0.204 + 0.012 * Math.sin(j * 2.6)) * length,
          tip[2] + length * 0.031,
        ])
      }
      const line = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x * side, y, z)))
      const thick = 0.015 + 0.003 * sa
      const tube = new T.TubeGeometry(line, 16, thick, 7, false)
      const pos = tube.attributes.position
      for (let k = 0; k < pos.count; k++) {
        const t = Math.floor(k / 8) / 16,
          center = line.getPointAt(t)
        const v = new T.Vector3()
          .fromBufferAttribute(pos, k)
          .sub(center)
          .multiplyScalar((0.4 + 0.6 * Math.min(1, t * 4)) * (1 - 0.94 * Math.max(0, (t - 0.75) * 4)))
          .add(center)
        pos.setXYZ(k, v.x, v.y, v.z)
      }
      tube.computeVertexNormals()
      locks[(j * 7 + (j % 3)) % tones.length].push(tube)
    }
  }
  locks.forEach((group, i) => mesh(head, mergeGeometries(group), tones[i]))
}
function paint(f, localized = false) {
  const c = document.createElement('canvas')
  c.width = 768
  c.height = 1024
  f(c.getContext('2d'))
  const tex = new T.CanvasTexture(c)
  tex.anisotropy = 4
  tex.colorSpace = T.SRGBColorSpace
  return localized ? localizeTexture(tex, f) : tex
}
export function surfaces(scene) {
  const yellow = mat(0xffbe52),
    orange = mat(0xf45e22),
    navy = mat(0x2d4758),
    silver = mat(0x8b9da8)
  const stool = mat(0xce5922)
  zones.slice(0, 3).forEach((a, i) => {
    const tex = paint((g) => {
      const grad = g.createLinearGradient(0, 0, 720, 920)
      grad.addColorStop(0, ['#78e0f7', '#ae5134', '#748598'][i])
      grad.addColorStop(1, ['#2487bb', '#773423', '#3d5568'][i])
      g.fillStyle = grad
      g.fillRect(0, 0, 768, 1024)
      g.strokeStyle = '#ffffff34'
      g.lineWidth = 3
      if (!i) {
        for (let j = 0; j < 110; j++) {
          let x = (j * 241) % 900,
            y = (j * 417) % 1024
          g.beginPath()
          g.moveTo(x, y)
          g.lineTo(x - 100 - (j % 5) * 40, y + 120 + (j % 3) * 68)
          g.stroke()
        }
      } else {
        for (let j = 0; j < 50; j++) {
          const y = j * 28
          g.beginPath()
          g.moveTo(60, y)
          g.lineTo(382, y - 116)
          g.lineTo(706, y)
          g.stroke()
        }
      }
      g.strokeStyle = 'white'
      g.lineWidth = 7
      g.strokeRect(8, 8, 752, 1008)
    })
    const plane = mesh(
      scene,
      new T.PlaneGeometry(a.w, a.d),
      mat(0xffffff, { map: tex, roughness: i ? 0.89 : 0.16 }),
      a.x,
      0.004,
      a.z
    )
    plane.rotation.x = -Math.PI / 2
    const label = paint((g) => {
      g.fillStyle = ['#116da8', '#95371b', '#344958'][i]
      g.fillRect(0, 0, 768, 1024)
      g.fillStyle = '#fff'
      g.scale(1, 5.5)
      g.font = 'bold 95px Microsoft YaHei'
      g.textAlign = 'center'
      g.fillText('0' + (i + 1) + '   ' + t(a.name), 384, 128, 714)
    }, true)
    mesh(
      scene,
      new T.PlaneGeometry(a.w, 0.66),
      new T.MeshBasicMaterial({ map: label }),
      a.x,
      0.008,
      a.z + a.d / 2 + 0.38
    ).rotation.x = -Math.PI / 2
  })
  const inst = new T.InstancedMesh(new T.BoxGeometry(), mat(0xffffff), 240)
  scene.add(inst)
  let rough = -1
  const props = new Map()
  const ice = mesh(
    scene,
    new T.PlaneGeometry(100, 118),
    mat(0x78deff, { transparent: true, opacity: 0.31, depthWrite: false }),
    0,
    0.012,
    0
  )
  ice.rotation.x = -Math.PI / 2
  const geometries = new Map()
  function block(g, m, w, h, d, x = 0, y = 0, z = 0) {
    const key = [w, h, d].join()
    if (!geometries.has(key)) geometries.set(key, new T.BoxGeometry(w, h, d))
    return mesh(g, geometries.get(key), m, x, y, z)
  }
  return (h) => {
    const rig = h.rig
    ice.visible = rig.off
    if (rough !== h.cfg.rough) {
      rough = h.cfg.rough
      tiles(h.cfg).forEach(({ x, z, w, d, h }, i) => {
        inst.setMatrixAt(
          i,
          new T.Matrix4().makeScale(w - 0.004, Math.max(0.001, h), d - 0.004).setPosition(x, h * 0.5, z)
        )
        inst.setColorAt(i, new T.Color(0x435967).lerp(new T.Color(0x99b5b7), h / 0.17))
      })
      inst.instanceMatrix.needsUpdate = true
      inst.instanceColor.needsUpdate = true
      inst.computeBoundingSphere()
    }
    for (const [p, g] of props)
      if (!rig.props.includes(p)) {
        scene.remove(g)
        props.delete(p)
      }
    for (const p of rig.props) {
      if (p.type === 'bench') continue
      if (!props.has(p)) {
        const g = add(scene, new T.Group())
        props.set(p, g)
        const [w, h, d] = p.size
        if (p.type === 'stool') {
          block(g, stool, w, 0.072, d, 0, 0.115, 0)
          for (const x of [-0.188, 0.188])
            for (const z of [-0.112, 0.112]) block(g, navy, 0.052, 0.266, 0.052, x, -0.017, z)
          block(g, yellow, w + 0.001, 0.017, d + 0.001, 0, 0.124, 0)
        } else {
          block(g, p.type === 'trip' ? orange : navy, w, h, d)
          block(g, yellow, w, 0.012, 0.04, 0, h / 2, d / 2 - 0.02)
        }
      }
      const g = props.get(p)
      g.position.copy(p.b.position)
      g.quaternion.copy(p.b.quaternion)
    }
  }
}
