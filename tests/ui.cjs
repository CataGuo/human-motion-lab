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
    assert.equal(await read('act'), '站立')
    await photo('standing')
    await key('Backquote')
    await key('2')
    await page.keyboard.down('w')
    await step(3180)
    await photo('running')
    assert.ok(Number(await read('steps')) > 2)
    assert.ok(parseFloat(await read('velocity')) > 1)
    await key('Space')
    await step(1500)
    await page.keyboard.up('w')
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
    await photo('office')
    await page.evaluate(() => document.querySelector('#tabs button:last-child').click())
    await page.evaluate(() => {
      const slider = document.querySelector('#palm')
      slider.value = 0
      slider.dispatchEvent(new Event('input'))
    })
    assert.equal(await page.locator('#palm + output').textContent(), '0 ×')
    await page.evaluate(() => document.querySelector('#replay').click())
    assert.equal(await page.locator('#palm').inputValue(), '1')
    await step(12500)
    await photo('ice')
    assert.match(await read('ground'), /已倒地/)
    assert.deepEqual(errors, [])
    assert.deepEqual(requests, [])
    await key('l')
    await page.evaluate(() => document.querySelector('#routes button').click())
    await step(800)
    await key('8')
    await step(2550)
    await key('g')
    await step(760)
    await photo('palm')
    await step(3400)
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
    console.log('PASS offline rendering, actions, ice trial and CSV')
  } finally {
    await browser.close()
  }
}
smoke().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
