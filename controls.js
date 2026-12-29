import { onLanguageChange, pick, t } from './locale.js'
import { plan } from './step-control.js'
import { defaults, zones, starts, radius } from './land.js'
const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)]
export const cfg = { ...defaults }
export function controls(reset, get) {
  const labels = [
    ['intensity', '烈度 ↑↓', 10, 150, 1, '%'],
    ['strength', '肌力 ←→', 0.35, 14, 0.05, '×'],
    ['flexibility', '柔韧性', 0.6, 4, 0.05, '×'],
    ['rough', '起伏上限', 0, 0.18, 0.005, 'm'],
    ['grip', '起伏地摩擦', 0, 2.5, 0.01, ''],
    ['shoe', '鞋底摩擦', 0.05, 2, 0.01, ''],
    ['skin', '体表摩擦', 0, 1.6, 0.01, ''],
    ['palm', '手掌摩擦', 0, 2, 0.01, '×'],
    ['height', '身高', 140, 210, 1, 'cm'],
    ['weight', '体重', 40, 130, 1, 'kg'],
    ['curvature', '佝偻程度', 0, 100, 1, '%'],
  ]
  for (const [key, name, min, max, step, unit] of labels) {
    if (key === 'rough' || key === 'height') {
      const heading = document.createElement('h2')
      const refresh = () => {
        heading.textContent = t(key === 'rough' ? '接触与地形' : '人体参数')
      }
      refresh()
      onLanguageChange(refresh)
      $('#sliders').append(heading)
    }
    const label = document.createElement('label')
    label.innerHTML =
      '<span></span>' +
      '<input id="' +
      key +
      '" type="range" min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '" value="' +
      cfg[key] +
      '"><output>' +
      cfg[key] +
      ' ' +
      unit +
      '</output>'
    $('#sliders').append(label)
    const input = label.querySelector('input')
    const refresh = () => {
      label.querySelector('span').textContent = t(name)
      input.setAttribute('aria-label', t(name))
    }
    refresh()
    onLanguageChange(refresh)
    if (['intensity', 'strength', 'flexibility'].includes(key)) {
      const scale = document.createElement('div')
      scale.className = 'ticks'
      const points =
        key === 'intensity'
          ? [
              [10, '散步'],
              [35, '轻松'],
              [60, '常速'],
              [80, '快走'],
              [100, '竞赛'],
              [150, '超人'],
            ]
          : key === 'strength'
            ? [
                [0.35, '虚弱'],
                [1, '常人'],
                [1.5, '运动员'],
                [2, '双倍'],
                [3, '三倍'],
                [14, '超人'],
              ]
            : [
                [0.6, '僵硬'],
                [1, '常人'],
                [1.25, '灵活'],
                [1.6, '运动员'],
                [4, '超人'],
              ]
      for (const [v, title] of points) {
        const b = document.createElement('button')
        b.dataset.value = v
        b.dataset.caption = title
        b.onclick = () => {
          input.value = v
          input.oninput()
        }
        scale.append(b)
      }
      $('#power').insertBefore(label, $('#refLine'))
      $('#power').insertBefore(scale, $('#refLine'))
    }
    input.oninput = () => {
      cfg[key] = +input.value
      if (key === 'curvature' && get()) {
        get().cfg.stoop = cfg.stoop = cfg.curvature > 0
        $('#stoop').classList.toggle('on', cfg.stoop)
      }
      if (!['height', 'weight'].includes(key)) get().cfg[key] = cfg[key]
      else $('#apply').classList.add('on')
      label.querySelector('output').textContent = input.value + ' ' + unit
      reference(get()?.cfg || cfg)
    }
  }
  for (const name of ['stoop', 'robe'])
    $('#' + name).onclick = () => {
      if (name === 'stoop' && !cfg.curvature) {
        const input = $('#curvature')
        input.value = 55
        input.oninput()
        return
      }
      get().cfg[name] = cfg[name] = !cfg[name]
      $('#' + name).classList.toggle('on', cfg[name])
    }
  all('#tabs button').forEach(
    (b, i) =>
      (b.onclick = () => {
        all('#tabs button').forEach((btn, j) => btn.classList.toggle('on', i === j))
        $('#stats').hidden = !!i
        $('#setup').hidden = !i
      })
  )
  reference(cfg)
  $('#apply').onclick = () => reset()
  all('#routes button').forEach(
    (b, i) =>
      (b.onclick = () =>
        reset(
          starts[i],
          true,
          undefined,
          i === 9 ? 15.24 : i === 10 ? -5.45 : 0,
          i === 9 ? 3.42 : 0,
          [7, 8, 9, 11].includes(i) ? Math.PI : 0
        ))
  )
}
export function reference(c) {
  const value = plan(c)
  const captions = c.runMode
    ? ['小跑', '慢跑', '快跑', '疾跑', '竞赛', '超人']
    : ['散步', '轻松', '常速', '快走', '竞赛', '超人']
  for (const group of all('#power .ticks')) {
    const key = group.previousElementSibling.querySelector('input').id
    Array.from(group.children).forEach((b, i) => {
      const level = b.dataset.value
      const title = key === 'intensity' ? captions[i] : b.dataset.caption
      const valueText = level + (key === 'intensity' ? '%' : '×')
      const short = title === '快走' ? 'Brisk' : title === '灵活' ? 'Flexible' : t(title)
      const label = valueText + pick('\n' + short, ' ' + title)
      if (b.textContent !== label) b.textContent = label
      b.classList.toggle('on', Number(level) === c[key])
    })
  }
  $('#refLine').textContent =
    pick(c.runMode ? 'Run target · ' : 'Walk target · ', c.runMode ? '跑步正向意图　' : '走路正向意图　') +
    value.speed.toFixed(2) +
    ' m/s · ' +
    Math.round(value.freq * 60) +
    pick(' steps/min · ', ' 步/分　·　') +
    value.length.toFixed(2) +
    pick(' m/step', ' m/步')
  $('#explain').textContent =
    pick('Torque budget ', '力矩预算 ') +
    Math.round(100 * c.strength) +
    '% · ' +
    t(c.strength > 2 ? '超人试验' : c.strength < 0.57 ? '低支撑能力' : '72 kg 为参考') +
    pick(' · Athlete preset 1.5×', ' · 1.5× 运动员示意')
}
export function map(h, orbit) {
  const c = $('#map'),
    g = c.getContext('2d')
  g.clearRect(0, 0, c.width, c.height)
  g.save()
  g.translate(102, 119)
  g.scale(2, 2)
  g.fillStyle = '#0f3141'
  g.fillRect(-50, -58, 100, 116)
  g.beginPath()
  g.moveTo(-radius, -17)
  g.arc(0, -17, radius, Math.PI, 2 * Math.PI)
  g.lineTo(radius, 17)
  g.arc(0, 17, radius, 0, Math.PI)
  g.closePath()
  g.strokeStyle = '#c97256'
  g.lineWidth = 4
  g.stroke()
  g.fillStyle = '#79b97a'
  for (const [x, z] of [
    [-13, -13],
    [-7, -10],
  ]) {
    g.beginPath()
    g.arc(x, z, 6, 0, Math.PI * 2)
    g.fill()
  }
  g.fillStyle = '#ffc46a'
  g.fillRect(4, -18, 12, 14)
  for (let x of [-17, -13, -8, -4]) g.fillRect(x, 4, 1.7, 16)
  g.fillStyle = '#6bcdc0'
  g.fillRect(3, 3, 2, 8)
  g.fillRect(4, 10, 7, 2)
  g.beginPath()
  g.arc(13, 16, 4, 0, Math.PI * 2)
  g.fill()
  zones.slice(0, 3).forEach((a, i) => {
    g.fillStyle = ['#73d6ff', '#ff8a66', '#a7bfc4'][i]
    g.fillRect(a.x - a.w / 2, a.z - a.d / 2, a.w, a.d)
  })
  g.fillStyle = '#ffce63'
  for (const { b } of h.rig.props) g.fillRect(b.position.x - 0.34, b.position.z - 0.34, 0.68, 0.68)
  g.translate(h.pose.hip.x, h.pose.hip.z)
  g.rotate(-h.yaw)
  g.scale(2.8, 2.8)
  g.fillStyle = '#72ffba'
  g.beginPath()
  g.moveTo(0, -2)
  g.lineTo(1, 1)
  g.lineTo(0, 0.5)
  g.lineTo(-1, 1)
  g.closePath()
  g.fill()
  g.restore()
}
