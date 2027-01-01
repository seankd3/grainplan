// Uses an installed Playwright and Chromium. No browser dependencies in the app.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { server } from '../server.mjs'
import { solve } from '../model.mjs'

const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright-core')
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  // Full Chrome otherwise leaves window.print() waiting for preview to close in headless mode.
  args: ['--disable-print-preview'],
})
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
  assert.equal(await page.inputValue('#mode'), '2')
  await page.selectOption('#mode', '1')
  await page.evaluate(() => window.painted.splice(0))
  await page.click('#fit')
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
  // Start a new job and check both the paper and the tab-local copy.
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.reload()
  await page.click('#savings summary')
  assert.match(await get('savings'), /846 mm/)
  assert.match(await get('savings'), /14.7% waste/)
  await page.click('[data-setting=width]')
  assert.equal(await page.inputValue('#width'), '846')
  assert.match(await get('usage'), /1 \/ 2/)
  assert.match(await get('parts'), /810 mm/)
  await page.click('#undo')
  assert.equal(await page.inputValue('#width'), '900')
  await page.click('#layout')
  assert.match(await get('usage'), /2440 mm × 916.8 mm/)
  await page.locator('.remnants summary').first().click()
  assert.match(await get('sheets'), /636.8 mm × 300 mm/)
  await page.check('[data-piece=A1]')
  assert.equal(await get('progress'), '1 / 8 parts ready')
  assert.equal(await page.locator('#sheets .done').count(), 1)
  assert.equal(await page.locator('#savings').count(), 0)
  await page.click('#in')
  await page.reload()
  assert.ok(await page.isChecked('[data-piece=A1]'))
  assert.equal(await page.getAttribute('#in', 'aria-pressed'), 'true')
  await page.click('#mm')
  await page.evaluate(() => {
    window.addEventListener(
      'afterprint',
      () => {
        window.labelsPrinted = true
      },
      { once: true },
    )
  })
  await page.click('#print-labels')
  await page.waitForFunction(() => window.labelsPrinted)
  assert.equal(await page.locator('.sticker').count(), 8)
  assert.match(await get('paper'), /Underside from case bottom\s+356.4 mm/)
  const guide = await page.pdf({ format: 'Letter' })
  assert.ok(guide.length > 10000)
  assert.match(await get('paper'), /\[x\]/)
  assert.match(await get('paper'), /Offcuts after kerf/)
  assert.equal(await page.locator('.sticker').count(), 0)
  assert.equal(await page.locator('#paper [data-cut]').count(), 8)
  await page.click('#clear-cuts')
  assert.equal(await get('progress'), '0 / 8 parts ready')
  await page.check('[data-piece=C4]')
  await field('kerf', 4)
  assert.equal(await get('progress'), '0 / 8 parts ready')
  await page.click('#quantity-minus')
  assert.ok(await page.isDisabled('#print-labels'))
  assert.ok(await page.isDisabled('[data-piece=A1]'))
  await page.click('#savings summary')
  await page.click('[data-setting=shelves]')
  assert.equal(await page.inputValue('#shelves'), '2')
  assert.ok(await page.isHidden('#alerts'))
  await page.check('[data-piece=A1]')
  const design = await download()
  await load(design)
  await page.waitForFunction(() => document.querySelector('#progress').textContent === '0 / 6 parts ready')
  for (const width of [880, 390, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await page.click('#in')
    assert.ok(
      await page.evaluate(
        () => document.getElementById('sheets').scrollWidth <= document.getElementById('sheets').clientWidth,
      ),
      'sheet overflow at ' + width,
    )
  }
  await page.setViewportSize({ width: 880, height: 800 })
  await page.click('#mm')
  await page.click('#model')
  await command('Make it 1800 mm wide, 400 mm tall with one shelf')
  const scene = await page.locator('#drawing').boundingBox()
  const orbit = await page.locator('#orbit').boundingBox()
  assert.ok(scene.y + scene.height <= orbit.y + 2, 'drawing covers orbit controls')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.selectOption('#mode', '2')
  assert.equal(await get('total'), '0 pcs')
  assert.match(await get('raw-size'), /96″ × 12″ × 3\/4″/)
  await command('Use an 8ft x 1ft board')
  await page.click('#split button')
  assert.match(await get('parts'), /47 15\/16″/)
  assert.equal(await page.locator('.guide tbody tr').count(), 1)
  await page.click('#undo')
  await page.fill('#add-name', 'Shelf')
  await page.fill('#add-length', '4ft')
  await page.fill('#add-width', '1ft')
  await page.click('#add-part button')
  await page.click('[data-action=duplicate]')
  assert.match(await get('alerts'), /Could not fit/)
  assert.match(await get('parts'), /No fit/)
  assert.ok(await page.isDisabled('#print'))
  assert.ok(await page.isDisabled('[data-piece=P1]'))
  const short = await download()
  await page.fill('#edit-part [name=length]', '47 7/8')
  await page.click('#edit-part .primary')
  assert.ok(await page.isHidden('#alerts'))
  assert.equal(await page.locator('#stockline [data-cut]').count(), 2)
  await page.selectOption('#align', '0.5')
  await page.click('[data-action=join]')
  assert.equal(await page.inputValue('#edit-part [name=y]'), '3/4')
  await page.click('[data-action=delete]')
  const area = await page.locator('#drawing').boundingBox()
  const x = area.x + area.width / 2,
    y = area.y + area.height / 2 - 7
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 65, y - 30, { steps: 5 })
  await page.mouse.up()
  assert.notEqual(await page.inputValue('#edit-part [name=x]'), '0')
  await page.click('#undo')
  assert.equal(await page.inputValue('#edit-part [name=x]'), '0')
  await page.selectOption('#edit-part [name=axes]', 'yzx')
  await page.click('#edit-part .primary')
  assert.equal(JSON.parse(await download()).pieces[0].axes, 'yzx')
  await load(short)
  await page.waitForFunction(() => !document.getElementById('alerts').hidden)
  assert.ok(short.equals(await download()))
  await page.click('#new-build')
  await field('stockWidth', '11 1/4')
  await page.click('#example-build')
  assert.match(await get('parts'), /11 1\/4″/)
  await page.click('#new-build')
  assert.equal(await page.inputValue('#stockWidth'), '11 1/4')
  await field('stockWidth', '12')
  await page.click('#example-build')
  await page.click('#fit')
  if ((await page.getAttribute('#labels', 'aria-pressed')) === 'false') await page.click('#labels')
  assert.match(await get('parts'), /Back rail/)
  assert.ok((await painted()).includes('P4'))
  assert.equal(await page.locator('.guide tbody tr').count(), 5)
  if (process.env.CAPTURE) await page.screenshot({ path: 'docs/free-build.png' })
  await page.click('#to-guide')
  if (process.env.CAPTURE) await page.screenshot({ path: 'docs/board-guide.png' })
  await page.check('[data-piece=P2]')
  assert.ok(await page.isDisabled('[data-offcut="0-0"]'))
  await page.selectOption('#mode', '1')
  await page.selectOption('#mode', '2')
  await page.reload()
  assert.ok(await page.isChecked('[data-piece=P2]'))
  await page.pdf({ format: 'Letter' })
  assert.match(await get('paper'), /Back rail/)
  assert.match(await get('paper'), /43 5\/8″/)
  assert.equal(await page.locator('#paper .guide tbody tr').count(), 5)
  await page.click('#clear-cuts')
  await page.click('[data-offcut="0-0"]')
  assert.equal(await get('total'), '5 pcs')
  assert.ok(await page.isHidden('#alerts'))
  await page.click('#undo')
  await command('Move P1 to 0, 0, 0')
  assert.match(await get('alerts'), /overlap/)
  await page.click('#undo')
  await page.click('#model')
  for (const width of [920, 390, 320]) {
    await page.setViewportSize({ width, height: 800 })
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      'Free build overflow at ' + width,
    )
  }
  assert.deepEqual(problems, [])
  console.log(
    'Chromium passed: orbit, labels, edits, stock thresholds, errors, files, print, responsive widths, cut progress, savings, part labels, Free Build, dragging, stock limits, split and offcut reuse',
  )
} finally {
  await browser.close()
  server.close()
}
