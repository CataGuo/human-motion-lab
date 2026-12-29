const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function smoke() {
  fs.mkdirSync('artifacts', { recursive: true })
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'msedge',
    args: ['--enable-unsafe-swiftshader'],
  })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    const errors = [],
      requests = []
    page.on('pageerror', (err) => {
      errors.push(err.message)
      console.error(err)
    })
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url())
    })
    await page.addInitScript(() => {
      Math.random = () => 30.1 / 9999
      let queue = [],
        time = 0
      window.requestAnimationFrame = (f) => queue.push(f)
      window.advance = (ms) => {
        if (!time) time = performance.now()
        while (ms > 0) {
          const pending = queue
          queue = []
          time += Math.min(ms, 60)
          ms -= 60
          for (const callback of pending) callback(time)
        }
      }
    })
    await page.goto(pathToFileURL(path.resolve('index.html')).href)
    const step = (ms) => page.evaluate((n) => window.advance(n), ms)
    const key = (k) => page.keyboard.press(k)
    const read = (id) => page.locator('#' + id).textContent()
    const photo = (name) => page.screenshot({ path: 'artifacts/' + name + '.png' })
    await step(720)
    assert.deepEqual(errors, [])
    const language = (lang) =>
      page.evaluate((code) => document.querySelector('[data-lang="' + code + '"]').click(), lang)
    const lang = () => page.locator('html').getAttribute('lang')
    const english = async () => {
      assert.equal(await lang(), 'en')
      const leaks = await page.evaluate(() => {
        const copy = [document.title]
        for (const root of document.querySelectorAll('main,header,dialog[open]')) {
          copy.push(root.innerText.replace('中文', ''))
          for (const el of root.querySelectorAll('[aria-label],[title]')) {
            if (!el.closest('#language')) copy.push(el.title, el.getAttribute('aria-label') || '')
          }
        }
        return copy.filter((text) => /\p{Script=Han}/u.test(text))
      })
      assert.deepEqual(leaks, [])
    }
    await english()
    assert.equal(await read('act'), 'Standing')
    await page.evaluate(() => document.querySelector('#help').click())
    await english()
    assert.match(await page.locator('#helpBox').innerText(), /Palm friction/)
    await page.evaluate(() => document.querySelector('#close').click())
    await photo('standing')
    const modes = page.locator('#modes button')
    assert.deepEqual(await modes.evaluateAll((els) => els.map((el) => el.querySelector('kbd').textContent)), [
      '`',
      '1',
      '2',
      '3',
      'Space',
      'Q',
      'C',
      'B',
      'H',
      'J',
      'T',
      'O',
      'Z',
    ])
    assert.ok(
      await page.evaluate(
        () =>
          document.querySelector('#trials').getBoundingClientRect().top >=
          document.querySelector('#modes').getBoundingClientRect().bottom
      )
    )
    await key('z')
    await step(840)
    assert.equal(await read('autoLabel'), 'Stop')
    assert.ok(parseFloat(await read('velocity')) > 0)
    await page.evaluate(() => document.querySelector('#auto').click())
    assert.equal(await read('autoLabel'), 'Auto move')
    await key('r')
    await step(720)
    await key('Backquote')
    await key('2')
    await page.keyboard.down('w')
    await step(3180)
    await photo('running')
    await english()
    const state = () =>
      page.evaluate(() =>
        ['clock', 'steps', 'path', 'velocity', 'act'].map((id) => document.getElementById(id).textContent)
      )
    const running = await state()
    await language('zh-CN')
    assert.equal(await lang(), 'zh-CN')
    assert.equal(await read('act'), '快跑')
    assert.deepEqual((await state()).slice(0, 4), running.slice(0, 4))
    await photo('running-zh')
    await language('en')
    assert.deepEqual(await state(), running)
    await english()
    assert.ok(Number(await read('steps')) > 2)
    assert.ok(parseFloat(await read('velocity')) > 1)
    await key('Space')
    await step(1500)
    await page.keyboard.up('w')
    assert.match(await read('jumpRead'), /Jump/)
    await language('zh-CN')
    assert.match(await read('jumpRead'), /质心跃高/)
    const ready = page.waitForEvent('download')
    await page.evaluate(() => document.querySelector('#csv').click())
    const download = await ready
    await download.saveAs('artifacts/motion.csv')
    const [header, ...rows] = fs
      .readFileSync('artifacts/motion.csv', 'utf8')
      .trim()
      .split(/\r?\n/)
      .map((r) => r.split(','))
    assert.equal(header[0], 'time_s')
    assert.equal(header.length, 62)
    assert.equal(header.at(-1), 'right_hand_slip_m_s')
    assert.ok(rows.length >= 500)
    assert.ok(
      rows.every(
        (r, i) =>
          r.length === header.length &&
          +r[0] === (i + 1) / 100 &&
          !r.some((s) => /NaN|Infinity|undefined/.test(s))
      )
    )
    assert.ok(rows.some((r) => +r[header.indexOf('jump_rise_m')] > 0))
    console.log('CSV', rows.length, 'rows', header.length, 'columns')
    await key('r')
    for (const [k, label] of [
      ['c', '坐姿'],
      ['b', '坐姿抖腿'],
      ['b', '坐姿'],
      ['c', '站立'],
      ['o', '办公'],
    ]) {
      await key(k)
      await step(1760)
      assert.ok((await read('act')).startsWith(label))
      assert.equal(await read('steps'), '0')
    }
    await photo('office-zh')
    await language('en')
    await step(130)
    assert.match(await read('act'), /Desk work/)
    await english()
    await photo('office')
    await page.evaluate(() => document.querySelector('#tabs button:last-child').click())
    await page.evaluate(() => {
      const slider = document.querySelector('#palm')
      slider.value = 0
      slider.dispatchEvent(new Event('input'))
    })
    assert.equal(await page.locator('#palm + output').textContent(), '0 ×')
    await key('p')
    const paused = await state()
    await language('zh-CN')
    assert.equal(await read('pauseLabel'), '继续')
    assert.equal(await page.locator('#palm').inputValue(), '0')
    await page.evaluate(() => document.querySelector('#help').click())
    assert.match(await page.locator('#helpBox').innerText(), /手掌摩擦/)
    await page.evaluate(() => document.querySelector('#close').click())
    await language('en')
    await step(240)
    assert.deepEqual(await state(), paused)
    assert.equal(await read('pauseLabel'), 'Resume')
    await english()
    assert.equal(await page.locator('#awake').isChecked(), true)
    await page.evaluate(() => document.querySelector('#awake').click())
    await page.evaluate(() => document.querySelector('#replay').click())
    assert.equal(await page.locator('#awake').isChecked(), false)
    assert.equal(await page.locator('#palm').inputValue(), '1')
    await step(12500)
    await photo('ice')
    await english()
    assert.match(await read('ground'), /Fallen/)
    await language('zh-CN')
    assert.match(await read('ground'), /已倒地/)
    assert.match(await read('awareness'), /摔倒后不失去意识/)
    await page.evaluate(() => document.querySelector('#awake').click())
    await step(2600)
    assert.match(await read('guideLine'), /放松关节|减轻肢体受压/)
    await photo('relief')
    await language('en')
    await english()
    await page.evaluate(() => document.querySelector('#braceDemo').click())
    await step(7210)
    await photo('brace')
    assert.match(await read('palmRead'), /hand (stable|sliding)/)
    console.log('Brace', await read('guideLine'), await read('palmRead'))
    await step(5250)
    await photo('catch')
    console.log('Result', await read('guideLine'), await read('ground'))
    assert.match(await read('guideLine'), /Balance recovered with hand support/)
    assert.equal(await read('act'), 'Standing')
    assert.deepEqual(errors, [])
    assert.deepEqual(requests, [])
    await key('l')
    await page.evaluate(() => document.querySelector('#routes button').click())
    await step(800)
    await key('8')
    await step(2550)
    assert.equal(await read('fallLabel'), 'Get up')
    assert.equal(await read('act'), 'Loss of consciousness')
    await language('zh-CN')
    assert.equal(await read('fallLabel'), '爬起')
    assert.equal(await read('act'), '失去意识')
    await language('en')
    await key('f')
    await step(760)
    await english()
    await photo('palm')
    await step(3400)
    assert.equal(await read('fallLabel'), 'Repeat')
    assert.equal(await read('act'), 'Standing')
    const next = page.waitForEvent('download')
    await page.evaluate(() => document.querySelector('#csv').click())
    await (await next).saveAs('artifacts/palm.csv')
    const sample = fs
      .readFileSync('artifacts/palm.csv', 'utf8')
      .trim()
      .split(/\r?\n/)
      .slice(1)
      .map((r) => r.split(','))
    assert.ok(sample.every((r) => r.length === header.length && r.at(-7) === '1'))
    for (const i of [-6, -3]) {
      assert.ok(sample.some((r) => +r.at(i) > 0.1 && +r.at(i + 1) > 0 && r.at(i + 2) !== ''))
    }
    assert.deepEqual(errors, [])
    await page.evaluate(() => document.querySelector('#hazards [data-kind="slip"]').click())
    await step(240)
    assert.equal(await read('zoneText'), 'No grip')
    await key('f')
    await step(240)
    assert.notEqual(await read('zoneText'), 'No grip')
    await language('zh-CN')
    await page.reload()
    await step(600)
    assert.equal(await lang(), 'zh-CN')
    assert.equal(await read('act'), '站立')
    await language('en')
    await page.reload()
    await step(600)
    await english()
    assert.deepEqual(errors, [])
    await key('Backquote')
    await page.evaluate(() => {
      for (const id of ['strength', 'intensity']) {
        const input = document.getElementById(id)
        input.value = input.max
        input.dispatchEvent(new Event('input'))
      }
      document.querySelector('#straight').click()
    })
    await page.keyboard.down('w')
    await step(2000)
    const entrySpeed = parseFloat(await read('speed'))
    await key('t')
    await step(660)
    await photo('roll-tuck')
    await step(720)
    await photo('roll-rise')
    await step(1160)
    await photo('roll-run')
    const resumedSpeed = parseFloat(await read('speed'))
    console.log('Browser roll, pelvis speed (m/s)', entrySpeed, resumedSpeed, await read('act'))
    assert.ok(entrySpeed > 17 && resumedSpeed > 10)
    assert.equal(await read('act'), 'Sprint')
    await page.keyboard.up('w')
    assert.deepEqual(errors, [])
    await page.evaluate(() => {
      for (const [id, value] of [
        ['strength', 1],
        ['intensity', 100],
      ]) {
        const input = document.getElementById(id)
        input.value = value
        input.dispatchEvent(new Event('input'))
      }
      document.querySelector('#straight').click()
    })
    await page.keyboard.down('w')
    await step(2000)
    assert.ok(parseFloat(await read('velocity')) > 5)
    await page.evaluate(() => document.querySelector('[data-action="sit"]').click())
    await step(300)
    assert.equal(await read('act'), 'Slowing to sit')
    await page.keyboard.up('w')
    await step(3100)
    assert.equal(await read('act'), 'Seated')
    await page.mouse.move(180, 380)
    await page.mouse.down()
    for (let j = 1; j <= 12; j++) {
      await page.mouse.move(180 + j * 18, 380 - j * 3)
      await step(50)
    }
    await page.mouse.up()
    await step(420)
    await photo('moving-seat')
    await key('c')
    await step(1300)
    await key('Space')
    await step(560)
    await photo('ankle-flight')
    await step(1400)
    assert.equal(await read('act'), 'Standing')
    assert.deepEqual(errors, [])
    console.log('PASS offline bilingual UI, language persistence, motion, ice trial and CSV')
  } finally {
    await browser.close()
  }
}
smoke().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
