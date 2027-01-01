import assert from 'node:assert/strict'
import test from 'node:test'
import { packBoards } from '../packing.mjs'

const inch = (n) => (n * 254) / 10
const stock = { stockLength: inch(96), stockWidth: inch(12), quantity: 1, kerf: inch(1 / 8) }
const pieces = (dims) => dims.map(([l, w], i) => ({ id: 'P' + (i + 1), length: inch(l), width: inch(w) }))
const area = (r) => r.width * r.length
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`)

// Independently perform each instruction on its named loose blank. Every
// surviving rectangle must be accounted for, even when the last cut is a trim.
function replay(board, plan) {
  const { stockLength, stockWidth, kerf } = plan
  const blanks = new Map([['Stock', { x: 0, y: 0, length: stockLength, width: stockWidth }]])
  const seen = new Set(['Stock'])
  function add(id, rect) {
    assert.ok(id && !seen.has(id))
    assert.ok(rect.length > 0 && rect.width > 0)
    seen.add(id)
    blanks.set(id, rect)
  }
  let blade = 0
  for (const { source, axis, at, first, rest } of board.steps) {
    const from = blanks.get(source)
    assert.ok(from && (source === 'Stock' || /^B\d+$/.test(source)))
    blanks.delete(source)
    assert.ok(['rip', 'crosscut'].includes(axis))
    const rip = axis === 'rip'
    const size = rip ? 'width' : 'length'
    const edge = rip ? 'y' : 'x'
    assert.ok(at > 0 && at + kerf <= from[size] + 1e-7)
    blade += kerf * (rip ? from.length : from.width)
    add(first, { ...from, [size]: at })
    if (rest === null) close(at + kerf, from[size])
    else add(rest, { ...from, [edge]: from[edge] + at + kerf, [size]: from[size] - at - kerf })
  }
  function consume(id, expected) {
    const rect = blanks.get(id)
    assert.ok(rect)
    blanks.delete(id)
    for (const k of ['x', 'y', 'length', 'width']) close(rect[k], expected[k])
  }
  board.cuts.forEach((c) => consume(board.steps.length ? c.id : 'Stock', c))
  board.offcuts.forEach((c, i) => consume('R' + (i + 1), c))
  assert.equal(blanks.size, 0)
  close(blade, board.kerfArea)
  close(
    [...board.cuts, ...board.offcuts].reduce((sum, r) => sum + area(r), blade),
    stockLength * stockWidth,
  )
}

function check(parts, plan = stock) {
  const original = structuredClone({ parts, plan })
  const result = packBoards(parts, plan)
  assert.deepEqual({ parts, plan }, original)
  assert.deepEqual(packBoards(parts, plan), result)
  assert.ok(result.boards.length <= plan.quantity)
  const pending = new Map(parts.map((p) => [p.id, p]))
  for (const board of result.boards) {
    assert.ok(board.cuts.length > 0)
    replay(board, plan)
    for (const cut of board.cuts) {
      const requested = pending.get(cut.id)
      assert.ok(requested)
      close(cut.length, requested.length)
      close(cut.width, requested.width)
      pending.delete(cut.id)
    }
  }
  assert.deepEqual(result.unplaced.toSorted(), [...pending.keys()].sort())
  return result
}

test('one board with mixed-width parts yields a complete executable cut sequence', () => {
  const parts = pieces([
    [36, 12],
    [10, 12],
    [10, 12],
    [34.5, 4],
  ])
  const {
    boards: [board],
    unplaced,
  } = check(parts)
  assert.deepEqual(unplaced, [])
  assert.equal(board.steps.length, 5)
  assert.equal(board.steps[0].axis, 'crosscut')
  assert.equal(board.steps[0].at, inch(36))
  assert.equal(board.offcuts.length, 2)
  close(board.offcuts[0].length, inch(39.625))
  close(board.offcuts[0].width, inch(7.875))
})

test('mixed rip and crosscut placements can use the space beside a shorter piece', () => {
  const parts = pieces([
    [48, 12],
    [47.875, 6],
    [24, 5.875],
    [23.75, 5.875],
  ])
  const {
    boards: [board],
    unplaced,
  } = check(parts)
  assert.deepEqual(unplaced, [])
  assert.equal(board.steps.length, 3)
  assert.equal(board.offcuts.length, 0)
})

test('length follows grain, each separation and trim needs a full kerf', () => {
  assert.deepEqual(check([]), { boards: [], unplaced: [] })
  assert.deepEqual(
    check(
      pieces([
        [8, 20],
        [97, 1],
        [95.9375, 12],
        [96, 11.9375],
      ]),
    ),
    { boards: [], unplaced: ['P1', 'P2', 'P3', 'P4'] },
  )
  const whole = check(pieces([[96, 12]])).boards[0]
  assert.deepEqual(whole.steps, [])
  assert.deepEqual(whole.offcuts, [])
  const trim = check(pieces([[95.875, 11.875]])).boards[0]
  assert.deepEqual(
    trim.steps.map((s) => s.rest),
    [null, null],
  )
  assert.deepEqual(trim.offcuts, [])
  const halves = pieces([
    [48, 12],
    [48, 12],
  ])
  assert.equal(check(halves).unplaced.length, 1)
  assert.equal(check(halves, { ...stock, kerf: 0 }).boards[0].cuts.length, 2)
  assert.equal(check(halves, { ...stock, quantity: 2 }).boards.length, 2)
  assert.deepEqual(
    check(
      pieces([
        [48, 12],
        [47.875, 12],
      ]),
    ).unplaced,
    [],
  )
  assert.deepEqual(
    check(
      pieces([
        [96, 6],
        [96, 5.875],
      ]),
    ).unplaced,
    [],
  )
})

test('partial layouts never borrow extra stock or double-use material', () => {
  const parts = pieces([
    [97, 12],
    [48, 12],
    [47.875, 12],
    [96, 12],
    [96, 12],
  ])
  const { boards, unplaced } = check(parts, { ...stock, quantity: 2 })
  assert.equal(boards.length, 2)
  assert.equal(unplaced.length, 2)
  assert.ok(unplaced.includes('P1'))
})

test('replay mixed cuts across kerfs and board budgets up to 64 parts', () => {
  let seed = 117
  const next = (n) => (seed = (seed * 16807) % 2147483647) % n
  for (const kerf of [0, 3.175, 3.2, 6]) {
    for (const quantity of [1, 2, 4, 20]) {
      const parts = Array.from({ length: 64 }, (_, i) => ({
        id: 'P' + (i + 1),
        length: 20 + next(22000) / 10,
        width: 10 + next(3000) / 10,
      }))
      check(parts, { ...stock, quantity, kerf })
    }
  }
})
