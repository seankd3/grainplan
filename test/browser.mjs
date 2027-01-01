// Uses an installed Playwright and Chromium. No browser dependencies in the app.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { server } from '../server.mjs'
import { solve } from '../model.mjs'

const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright-core')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
server.listen(0, '127.0.0.1')
await once(server, 'listening')
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.push(msg.text())
  })
  page.setDefaultTimeout(4500)
  // Observe the labels actually painted, without reaching into app state.
  await page.addInitScript(() => {
    const prototype = CanvasRenderingContext2D.prototype
    const original = prototype.fillText
    window.painted = []
    window.dimensions = []
    prototype.fillText = function (text, ...args) {
      if (this.canvas.id === 'drawing') window.painted.push(text)
      if (this.canvas.id === 'figure' && /mm|″/.test(text)) {
        window.dimensions.push({ text, x: args[0], y: args[1], width: this.measureText(text).width + 12 })
      }
      return original.call(this, text, ...args)
    }
  })
  async function checkPrintedLabels() {
    await page.pdf({ format: 'Letter' })
    const dimensions = await page.evaluate(() => window.dimensions.splice(0))
    assert.equal(dimensions.length, 3)
    for (const [i, a] of dimensions.entries())
      for (const b of dimensions.slice(i + 1)) {
        assert.ok(
          Math.abs(a.x - b.x) >= (a.width + b.width) / 2 || Math.abs(a.y - b.y) >= 20,
          a.text + ' overlaps ' + b.text,
        )
      }
  }
  const field = async (name, value) => {
    await page.fill('#' + name, String(value))
    await page.press('#' + name, 'Enter')
  }
  const command = (text) => field('phrase', text)
  const get = (id) => page.innerText('#' + id)
  const painted = () => page.evaluate(() => window.painted.splice(0))
  const snapshot = () => page.locator('canvas#drawing').screenshot()
  const download = async () => {
    const ready = page.waitForEvent('download')
    await page.click('#save')
    return readFile(await (await ready).path())
  }
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.waitForFunction(() => window.painted.length >= 3)
  assert.match(await get('usage'), /55.7%/)
  assert.match(await get('parts'), /864 mm × 300 mm/)
  assert.ok((await painted()).includes('1800 mm'))
  if (process.env.CAPTURE) await page.screenshot({ path: 'docs/workshop.png' })
  await page.click('#in')
  await checkPrintedLabels()
  await page.click('#mm')
  await field('width', 500)
  await checkPrintedLabels()
  await page.click('#undo')
  const start = await snapshot()
  const box = await page.locator('#drawing').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + 150)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 - 100, box.y + 180, { steps: 5 })
  await page.mouse.up()
  assert.ok(!(await snapshot()).equals(start), 'orbit did not change the view')
  await page.click('#fit')
  await page.click('#labels')
  assert.ok((await painted()).includes('C4'))
  await command('Make it 960 mm wide with 2 shelves')
  const edited = await painted()
  assert.ok(edited.includes('960 mm') && edited.includes('C2') && !edited.includes('C4'))
  assert.equal(await get('total'), '6 pcs')
  assert.match(await get('parts'), /924 mm × 300 mm/)
  assert.match(await get('usage'), /1 \/ 2/)
  await page.click('#in')
  await field('thickness', '3/4')
  assert.equal(await page.inputValue('#thickness'), '3/4')
  await page.click('#mm')
  assert.equal(await page.inputValue('#thickness'), '19.05')
  assert.match(await get('parts'), /921.9 mm/)
  assert.equal(await page.getAttribute('#sheets [data-cut=B1] rect', 'width'), '921.9')
  await page.click('#quantity-minus')
  await field('kerf', '6')
  assert.match(await get('alerts'), /Need 2 sheets/)
  assert.ok(await page.isDisabled('#print'))
  assert.equal(await page.getAttribute('#sheets [data-cut=A2] rect', 'y'), '306')
  await command('Set kerf to 1/8 inch')
  assert.equal(await page.inputValue('#kerf'), '3.175')
  assert.ok(await page.isHidden('#alerts'))
  const saved = await download()
  const plan = JSON.parse(saved)
  assert.equal(plan.quantity, 1)
  assert.equal(solve(plan).sheets.length, 1)
  await page.click('#layout')
  assert.equal(await page.locator('#sheets [data-cut]').count(), 6)
  assert.match(await get('sheets'), /Grain →/)
  assert.equal(await page.getAttribute('#sheets [data-cut=A2] rect', 'y'), '303.175')
  if (process.env.CAPTURE) await page.screenshot({ path: 'docs/layout.png' })
  await page.click('#model')
  await field('stockLength', '1200')
  assert.match(await get('alerts'), /grain/)
  assert.equal(await page.locator('#sheets [data-cut]').count(), 0)
  await field('width', '30')
  assert.match(await get('alerts'), /combined thickness/)
  assert.equal(await get('total'), '0 pcs')
  await page.click('#undo')
  assert.equal(await get('total'), '6 pcs')
  await page.click('#redo')
  assert.equal(await get('total'), '0 pcs')
  const load = (buffer) =>
    page.setInputFiles('#file', { name: 'plan.json', mimeType: 'application/json', buffer })
  await load(saved)
  await page.waitForFunction(() => document.querySelector('#width').value === '960')
  assert.ok(saved.equals(await download()))
  await load(Buffer.from('{"width":"bogus"}'))
  await page.waitForFunction(() => document.querySelector('#reply').textContent.startsWith('Could not open'))
  await command('Make it 940 mm wide and add a drawer')
  assert.match(await get('reply'), /Unknown instruction/)
  assert.equal(await page.inputValue('#width'), '960')
  await page.click('#explode')
  assert.ok(await page.isDisabled('#dims'))
  const pdf = await page.pdf({ format: 'Letter' })
  assert.ok(pdf.length > 10000)
  assert.match(await get('paper'), /921.9 mm/)
  assert.match(await get('paper'), /Sheet 1 of 1/)
  assert.equal(await page.locator('#paper [data-cut]').count(), 6)
  for (const width of [1280, 920, 390, 320]) {
    await page.setViewportSize({ width, height: 800 })
    assert.ok((await page.locator('#drawing').boundingBox()).y < 200, 'model below fold at ' + width)
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth), 'overflow at ' + width)
  }
  assert.deepEqual(problems, [])
  console.log(
    'Chromium passed: orbit, labels, edits, stock thresholds, errors, files, print, responsive widths',
  )
} finally {
  await browser.close()
  server.close()
}
