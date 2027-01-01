import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, addPieces, divideBoard, editPiece, riser, moved, orientations } from '../boards.mjs'
import { solve } from '../model.mjs'
import { run } from '../cli.mjs'

test('a blank board is not a part and the stock budget is hard', () => {
  const start = run({ op: 'build' })
  assert.deepEqual(start.plan, blank)
  assert.equal(start.sheets.length, 0)
  const { plan } = run({ op: 'command', plan: start.plan, text: 'Use an 8ft x 1ft board' })
  assert.deepEqual(plan, blank)
  assert.deepEqual(run({ op: 'command', plan, text: '8ft × 1ft' }).plan, blank)
  const measured = run({ op: 'command', plan, text: 'Use 95 1/2" x 11 1/4" board' })
  assert.equal(measured.plan.stockLength, 2425.7)
  assert.equal(measured.plan.quantity, 1)
  const short = run({ op: 'command', plan, text: 'Add 2 tops 4ft x 12"' })
  assert.equal(short.ok, false)
  assert.equal(short.unplaced.length, 1)
  assert.equal(short.sheets.length, 1)
  const enough = run({ op: 'command', plan: short.plan, text: 'Use 2 8ft x 1ft boards' })
  assert.equal(enough.ok, true)
  assert.equal(enough.sheets.length, 2)
  const exact = run({ op: 'change', plan: short.plan, patch: { kerf: 0 } })
  assert.equal(exact.ok, true)
  assert.equal(exact.waste, 0)
  assert.equal(exact.sheets.length, 1)
})

test('equal rips and crosscuts subtract only separating cuts', () => {
  for (const axis of ['width', 'length'])
    for (const count of [2, 3, 5, 12, 64]) {
      const pieces = divideBoard(blank, count, axis)
      const job = solve({ ...blank, pieces })
      assert.deepEqual(job.errors, [])
      assert.equal(job.sheets.length, 1)
      assert.equal(job.sheets[0].steps.length, count - 1)
      assert.equal(job.sheets[0].offcuts.length, 0)
      assert.equal(job.sheets[0].steps[0].axis, axis === 'length' ? 'crosscut' : 'rip')
      assert.equal(new Set(pieces.map((p) => p[axis])).size, 1)
    }
  const halves = run({ op: 'command', plan: blank, text: 'Split into 2 equal pieces' })
  assert.equal(halves.parts[0].length, 1217.6125)
  assert.throws(() => divideBoard(halves.plan, 2))
  assert.throws(() => divideBoard({ ...blank, stockLength: 5 }, 3))
})

test('one board riser fits and responds to measured dimensions', () => {
  for (const plan of [
    blank,
    { ...blank, stockWidth: 285.75, stockLength: 2123, thickness: 22.5, units: 'mm' },
  ]) {
    const r = riser(plan)
    const job = solve(r)
    assert.deepEqual(job.errors, [])
    assert.equal(job.sheets.length, 1)
    assert.equal(job.sheets[0].steps.length, 5)
    const [top, left, right, rail] = job.parts
    assert.equal(top.dz, plan.stockWidth)
    assert.equal(left.dy, top.y)
    assert.equal(right.dx, plan.thickness)
    assert.equal(rail.length, top.length - 2 * plan.thickness)
    assert.equal(rail.x, left.dx)
    assert.equal(rail.z + rail.dz, plan.stockWidth)
    assert.deepEqual(run({ op: 'inspect', plan: JSON.parse(JSON.stringify(r)) }).sheets, job.sheets)
  }
})

test('part placements and rotations leave the stock layout alone and block overlaps', () => {
  const plan = riser(blank)
  const first = solve(plan)
  for (const axes of Object.keys(orientations)) {
    const pieces = editPiece(plan, 'P4', { axes, x: -2000 })
    const after = solve({ ...plan, pieces })
    assert.deepEqual(after.errors, [])
    assert.deepEqual(after.sheets, first.sheets)
    const p = after.parts[3]
    assert.equal(p['d' + axes[0]], p.length)
    assert.equal(p['d' + axes[1]], p.width)
    assert.equal(p['d' + axes[2]], p.thickness)
  }
  const conflict = run({ op: 'command', text: 'move P1 to 0, 0, 0', plan })
  assert.match(conflict.errors[0], /overlap/)
  assert.deepEqual(conflict.sheets, first.sheets)
  const repaired = run({ op: 'command', text: 'move P1 to 0, 8", 0', plan: conflict.plan })
  assert.equal(repaired.ok, true)
  assert.deepEqual(moved(first.parts[0], first.parts, { x: 0.8, y: 2 }, 'xy', 'mm', true), { x: 0, y: 203.2 })
})

test('piece and inventory validation rejects malformed files and duplicate IDs', () => {
  const p = riser(blank).pieces[0]
  for (const patch of [
    { name: '' },
    { length: null },
    { axes: 'xxx' },
    { x: '0' },
    { extra: true },
    { id: '<P>' },
    { width: -3 },
  ]) {
    assert.ok(solve({ ...blank, pieces: [{ ...p, ...patch }] }).errors.length)
  }
  for (const patch of [
    { pieces: [p, p] },
    { pieces: [null] },
    { pieces: {} },
    { pieces: Array(65).fill(p) },
    { quantity: 0 },
    { quantity: 21 },
    { kerf: -1 },
    { title: 3 },
    { stockWidth: null },
  ]) {
    const result = solve({ ...blank, ...patch })
    assert.ok(result.errors.length)
    assert.deepEqual(result.sheets, [])
  }
  assert.throws(() => addPieces(blank, p, 1000))
  assert.throws(() => run({ op: 'command', plan: blank, text: 'add 2 shelves 2ft x 8" and a door' }))
})
