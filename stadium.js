import * as T from 'three'
import { localizeTexture, pick } from './locale.js'
import { radius as R } from './land.js'
import { fixtures, hill, mound, trees, route } from './terrain.js'
const pi = Math.PI
function loop(c, r) {
  c.beginPath()
  c.moveTo(-r, -17)
  c.arc(0, -17, r, pi, 2 * pi)
  c.lineTo(r, 17)
  c.arc(0, 17, r, 0, pi)
  c.closePath()
}
function texture(w, h, draw) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  draw(el.getContext('2d'))
  const t = new T.CanvasTexture(el)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return localizeTexture(t, draw)
}
function pitch(c) {
  c.scale(32, 32)
  c.translate(50, 59)
  const line = (x, y, u, v) => {
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(u, v)
    c.stroke()
  }
  const circle = (x, y, r, a = 0, b = pi * 2) => {
    c.beginPath()
    c.arc(x, y, r, a, b)
    c.stroke()
  }
  c.fillStyle = '#497e61'
  c.fillRect(-50, -59, 100, 118)
  c.fillStyle = '#438370'
  loop(c, R + 7.9)
  c.fill()
  c.fillStyle = '#b04b3a'
  loop(c, R + 5.5)
  c.fill()
  c.fillStyle = '#46885a'
  loop(c, R - 0.5)
  c.fill()
  c.strokeStyle = '#ffeddf'
  c.lineWidth = 0.076
  for (let i = 0; i <= 6; i++) {
    loop(c, R - 0.5 + i)
    c.stroke()
  }
  c.font = 'bold .69px Arial'
  c.fillStyle = '#fff4e2'
  c.textAlign = 'center'
  for (let i = 0; i < 6; i++) {
    const x = R + i
    c.fillText(i + 1, -x, 1.27)
    for (let z of [-15, -10, -5, 5, 10, 15]) line(-x - 0.25, z, -x + 0.25, z)
  }
  line(-R + 0.5, 0, -R - 5.5, 0)
  c.save()
  c.translate(-R - 2.5, -2)
  c.fillStyle = '#ffefe6'
  c.font = 'bold .9px Arial'
  c.fillText('200 M', 0, 0)
  c.restore()
  c.fillStyle = '#4c9965'
  loop(c, R - 0.68)
  c.fill()
  c.strokeStyle = '#efe3ad'
  c.lineWidth = 1.2
  line(-17, 0, 17, 0)
  line(0, -28, 0, 28)
  c.strokeStyle = '#c6c2a0'
  c.lineWidth = 0.1
  for (let s of [-1, 1]) {
    line(-17, 0.65 * s, 17, 0.65 * s)
    line(0.65 * s, -28, 0.65 * s, 28)
  }
  c.fillStyle = '#367966'
  for (const [x, y, w, h] of [
    [-10, 12.6, 17.4, 18.2],
    [10.2, 11.1, 16.4, 19],
    [10, -11, 13, 15],
  ]) {
    c.fillRect(x - w / 2, y - h / 2, w, h)
    c.strokeStyle = '#efecd9'
    c.strokeRect(x - w / 2, y - h / 2, w, h)
  }
  c.fillStyle = '#f8efcf'
  c.font = 'bold .66px Arial'
  c.fillText(pick('03   /   OBSTACLES', '03  /  障碍赛'), -10, 4.46)
  c.fillText(pick('04  /  SKY LOOP', '04  /  跳跳乐'), 12, 4)
  c.fillText(pick('01  /  ATRIUM', '01  /  两层楼'), 10, -2.38)
  c.fillText(pick('02  /  TWIN PEAKS', '02  /  双峰山'), -10, -1.67)
  c.lineWidth = 0.1
  c.setLineDash([0.17, 0.22])
  c.strokeStyle = '#ffe89b'
  c.beginPath()
  for (const [x, z] of route) c.lineTo(x, z)
  c.stroke()
  c.setLineDash([])
  for (const x of [-17, -13, -8, -3.6])
    for (const z of [3.9, 17.2]) {
      c.strokeStyle = '#bde6d0'
      c.beginPath()
      c.moveTo(x - 0.42, z - 0.32)
      c.lineTo(x, z + 0.04)
      c.lineTo(x + 0.42, z - 0.32)
      c.stroke()
    }
  c.beginPath()
  c.arc(0, 0, 1.5, 0, pi * 2)
  c.fillStyle = '#127067'
  c.fill()
  c.fillStyle = '#fff'
  c.fillText('07', 0, 0.24)
  c.fillStyle = '#50897a'
  c.fillRect(27, -19, 15.5, 38)
  c.lineWidth = 0.06
  c.strokeStyle = '#c7e5d8'
  c.strokeRect(27, -19, 15.5, 38)
  c.font = 'bold .66px Arial'
  c.fillStyle = '#ddf6e7'
  c.fillText(pick('TRACTION     /     LAB', '摩擦实验区'), 34.65, 3)
  // Fine turf flecks are baked once and cost no per-frame geometry.
  let seed = 77
  const random = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296
  for (let i = 0; i < 340000; i++) {
    c.fillStyle = i % 2 ? '#efffdc1c' : '#00292024'
    c.fillRect(random() * 96 - 48, random() * 104 - 52, 0.04, 0.076)
  }
}
export function stadium(scene) {
  const unit = new T.BoxGeometry(1, 1, 1),
    dummy = new T.Object3D()
  const blocks = []
  function box(x, y, z, w, h, d, color) {
    blocks.push({ x, y, z, w, h, d, color })
  }
  function plane(w, h, pos, map, rot = -pi / 2) {
    const o = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map, side: T.DoubleSide }))
    o.position.set(...pos)
    o.rotation.x = rot
    scene.add(o)
    return o
  }
  scene.background = new T.Color(0xbddff1)
  scene.fog = new T.FogExp2(0xd2e5e8, 0.0105)
  scene.add(new T.HemisphereLight(0xf1faff, 0xffe6cd, 1.83))
  const sun = new T.DirectionalLight(0xfff4e0, 2.2)
  sun.position.set(-4, 7, 2)
  scene.add(sun)
  const rim = new T.DirectionalLight(0xc4edff, 1.1)
  rim.position.set(0, 4, -6)
  scene.add(rim)
  const floor = plane(100, 118, [0, 0, 0], texture(3200, 3776, pitch))
  const { x: hx, z: hz, r, n } = hill
  const geo = new T.PlaneGeometry(2 * r, 2 * r, n, n)
  geo.rotateX(-Math.PI / 2)
  const v = geo.attributes.position,
    col = []
  for (let k = 0; k < v.count; k++) {
    const x = v.getX(k),
      z = v.getZ(k),
      h = mound(hx + x, hz + z)
    v.setY(k, h + 0.003)
    const color = new T.Color(
      Math.abs(x - 3.46 * Math.sin(z * 0.59)) < 0.68
        ? 0xe4c58f
        : h > 3.16
          ? 0xa0aa87
          : h > 2.35
            ? 0x709e51
            : 0x409453
    )
    color.multiplyScalar(0.77 + 0.084 * h + 0.038 * Math.cos(k * 7))
    col.push(color.r, color.g, color.b)
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(col, 3))
  geo.computeVertexNormals()
  const rise = new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, flatShading: true }))
  rise.position.set(hx, 0, hz)
  scene.add(rise)
  const upper = [],
    facade = [],
    rail = [],
    house = []
  for (const f of fixtures) {
    if (f.group === 'upper') upper.push(f)
    else if (f.group === 'lower' && f.z >= -4.01) facade.push(f)
    else if (f.group === 'lower') house.push(f)
    else if (f.kind === 'rail') rail.push(f)
    else blocks.push(f)
  }
  for (const [i, [x, z]] of route.entries()) {
    const t = texture(256, 256, (c) => {
      c.fillStyle = i === route.length - 1 ? '#ffbb47' : '#75c7ae'
      c.fillRect(0, 0, 256, 256)
      c.fillStyle = i === route.length - 1 ? '#533b12' : '#10394c'
      c.font = 'bold 104px Arial'
      c.textAlign = 'center'
      c.fillText(i === route.length - 1 ? 'GO' : String(i + 1), 128, 168)
      c.lineWidth = 6
      c.strokeStyle = c.fillStyle
      c.strokeRect(15, 15, 226, 226)
    })
    plane(1.14, 1.14, [x, (3.42 * (i + 1)) / route.length + 0.021, z], t)
  }
  const deckSign = texture(640, 128, (c) => {
    c.fillStyle = '#173e54'
    c.fillRect(0, 0, 640, 128)
    c.fillStyle = '#e2f8eb'
    c.font = 'bold 56px Arial'
    c.textAlign = 'center'
    c.fillText(pick('MOTION  /  07', '运动  /  07'), 320, 86)
  })
  const sign = plane(2.76, 0.55, [10, 2.91, -3.708], deckSign, 0)
  for (const { x, z, base } of trees) {
    const tree = new T.Mesh(
      new T.IcosahedronGeometry(1.42, 0),
      new T.MeshStandardMaterial({ color: 0x328059, flatShading: true })
    )
    tree.position.set(x, base + 2.95, z)
    tree.scale.y = 1.31
    scene.add(tree)
    const shade = new T.Mesh(
      new T.CircleGeometry(1.34, 16),
      new T.MeshBasicMaterial({ color: 0x0a493a, transparent: true, opacity: 0.26 })
    )
    shade.rotation.x = -Math.PI / 2
    shade.position.set(x + 0.33, base + 0.006, z)
    shade.visible = base < 0.05
    scene.add(shade)
  }
  const banner = texture(1024, 128, (c) => {
    c.fillStyle = '#164556'
    c.fillRect(0, 0, 1024, 128)
    c.textAlign = 'center'
    c.font = 'bold 62px Arial'
    c.fillStyle = '#84f1d2'
    c.fillText(pick('MOTION LAB    /    200 M', '运动实验室    /    200 米'), 512, 85)
  })
  for (let s of [-1, 1]) {
    for (let n = 0; n < 10; n++) {
      const col = n % 4 < 2 ? 0x246479 : 0x388093
      box(0, 0.58 + n * 0.35, (51 + n * 0.63) * s, 76, 0.39, 0.64, col)
      box((45 + n * 0.62) * s, 0.58 + n * 0.35, 0, 0.66, 0.39, 72, col)
    }
    for (let j = -3; j <= 3; j++) {
      box(j * 10, 1.93, 54.3 * s, 1.6, 3.84, 6.8, 0xa1b1b8)
      box(48 * s, 1.93, j * 10, 6.6, 3.84, 1.6, 0xa1b1b8)
      if (j !== 3) plane(9.9, 1.22, [j * 10 + 5, 0.62, 50.2 * s], banner, 0).rotation.y = s === 1 ? pi : 0
    }
    for (let j of [-1, 1]) {
      box(31 * j, 14, 43 * s, 4.5, 2, 0.44, 0x475865)
      for (let x = -3; x <= 3; x++)
        for (let y = 0; y < 3; y++)
          box(31 * j + x * 0.6, 13.42 + y * 0.59, 42.75 * s, 0.5, 0.46, 0.17, 0xfffbe6)
    }
    for (let i = 0; i < 46; i++) {
      const x = i * 2.5 - 57,
        h = 4 + Math.sin(i * 1.7) * 2.8
      box(x, h / 2, 60 * s, 2.43, h, 4, 0x407f66)
      box(x, h + 1, 60 * s, 2.38, 2.1, 3.45, 0x43866a)
      box(54 * s, h / 2, x, 3.5, h + 4, 2.55, 0x457d6b)
    }
  }
  function batch(blocks) {
    const all = new T.InstancedMesh(unit, new T.MeshStandardMaterial({ roughness: 0.81 }), blocks.length)
    blocks.forEach(({ x, y, z, w, h, d, color, yaw = 0, pitch = 0 }, i) => {
      dummy.rotation.set(pitch, yaw, 0, 'YXZ')
      dummy.scale.set(w, h, d)
      dummy.position.set(x, y, z)
      dummy.updateMatrix()
      all.setMatrixAt(i, dummy.matrix)
      all.setColorAt(i, new T.Color(color))
    })
    scene.add(all)
    return all
  }
  batch(blocks)
  const upstairs = batch(upper),
    front = batch(facade),
    lower = batch(house)
  const lip = batch(rail)
  lip.material.transparent = true
  lip.material.opacity = 0.64
  const bounds = new T.Box3(new T.Vector3(3.9, 0, -18.1), new T.Vector3(16.1, 6.15, -3.69))
  const ray = new T.Ray(),
    hit = new T.Vector3()
  return (h, overview, camera) => {
    const p = h.pose.hip
    ray.origin.copy(p)
    ray.direction.subVectors(camera.position, p).normalize()
    const obstructed =
      !overview &&
      !bounds.containsPoint(p) &&
      ray.intersectBox(bounds, hit) &&
      hit.distanceTo(p) < camera.position.distanceTo(p) + 0.12
    for (const b of [upstairs, lower, front]) {
      const fade = !!obstructed
      if (b.material.transparent !== fade) {
        b.material.transparent = fade
        b.material.opacity = fade ? 0.115 : 1
        b.material.depthWrite = !fade
        b.material.needsUpdate = true
      }
    }
    sign.visible = !obstructed
    front.visible = overview || !(p.x > 3.73 && p.x < 16.27 && p.z < -3.84 && p.z > -18.25)
    upstairs.visible = overview || !(p.x > 3.7 && p.x < 16.3 && p.z < -3.85 && p.z > -18.2 && p.y < 2.28)
  }
}
