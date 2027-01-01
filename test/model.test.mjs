import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, solve } from '../model.mjs'

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} vs ${b}`)

function verifyLayout(plan, { sheets, parts, waste }) {
  const pending = new Map(parts.map((p) => [p.id, p]))
  let area = 0
  for (const { cuts } of sheets) {
    assert.ok(cuts.length)
    for (const [index, cut] of cuts.entries()) {
      const { id, length, width, x, y } = cut
      assert.equal(length, pending.get(id).length)
      assert.equal(width, pending.get(id).width)
      pending.delete(id)
      assert.ok(x >= 0 && x + length <= plan.stockLength + 1e-7)
      assert.ok(y >= 0 && y + width <= plan.stockWidth + 1e-7)
      for (const other of cuts.slice(0, index)) {
        assert.ok(
          other.x + other.length + plan.kerf <= x + 1e-7 || other.y + other.width + plan.kerf <= y + 1e-7,
        )
      }
      area += length * width
    }
  }
  assert.equal(pending.size, 0)
  close(waste, 1 - area / (sheets.length * plan.stockLength * plan.stockWidth))
}

test('default case has full-height sides and evenly spaced shelves between sides', () => {
  const result = solve(defaults)
  assert.deepEqual(result.errors, [])
  assert.equal(result.gap, 338.4)
  const [left, right, top, bottom, ...shelves] = result.parts
  assert.deepEqual(
    result.parts.map((p) => p.id),
    ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'C3', 'C4'],
  )
  assert.deepEqual([left.x, right.x, right.dx, left.dy, right.dy], [0, 882, 18, 1800, 1800])
  let y = 0
  for (const part of [bottom, ...shelves, top]) {
    close(part.y, y)
    assert.deepEqual([part.x, part.z, part.dx, part.dy, part.dz], [18, 0, 864, 18, 300])
    y += part.dy + result.gap
  }
  assert.equal(top.y + top.dy, defaults.height)
  assert.equal(result.sheets.length, 2)
  verifyLayout(defaults, result)
  assert.deepEqual(solve({ ...defaults, units: 'in' }), result)
})

test('geometry and stock both follow edits and include measured thickness', () => {
  const plan = { ...defaults, shelves: 2, width: 800, thickness: 17.4625 }
  const result = solve(plan)
  assert.deepEqual(result.errors, [])
  assert.equal(result.sheets.length, 1)
  assert.equal(result.parts.length, 6)
  close(result.parts[2].length, 765.075)
  close(result.parts[5].y, 2 * (result.gap + plan.thickness))
  verifyLayout(plan, result)
})

test('kerf on both axes can force a second sheet, exact factory edges need no trim', () => {
  const plan = {
    ...defaults,
    height: 100,
    width: 120,
    depth: 50,
    thickness: 10,
    shelves: 0,
    stockLength: 203,
    stockWidth: 103,
    kerf: 3,
    quantity: 1,
  }
  const exact = solve(plan)
  assert.deepEqual(exact.errors, [])
  assert.equal(exact.sheets.length, 1)
  verifyLayout(plan, exact)
  for (const change of [{ stockLength: 204 }, { stockWidth: 104 }, { kerf: 3.01 }]) {
    const edited = { ...plan, ...change }
    const result = solve(edited)
    assert.match(result.errors.join(), /Need .* sheets/)
    assert.equal(result.sheets.length, change.kerf ? 4 : 2)
    verifyLayout(edited, result)
  }
  const noKerf = { ...plan, kerf: 0, stockLength: 200, stockWidth: 100 }
  assert.equal(solve(noKerf).waste, 0)
})

test('packing can pair short sides with longer horizontals instead of using an extra strip', () => {
  const plan = {
    ...defaults,
    height: 400,
    width: 636,
    shelves: 0,
    depth: 300,
    kerf: 3,
    stockLength: 1003,
    stockWidth: 603,
    quantity: 1,
  }
  const result = solve(plan)
  assert.deepEqual(result.errors, [])
  assert.equal(result.sheets.length, 1)
  verifyLayout(plan, result)
})

test('failed cuts preserve geometry but never show a partial layout or rotate across grain', () => {
  for (const change of [
    { stockLength: 1750, stockWidth: 1900 },
    { stockWidth: 299 },
    { stockLength: 1801 },
    { stockWidth: 301 },
    { width: 3000 },
  ]) {
    const result = solve({ ...defaults, ...change })
    assert.ok(result.errors.length)
    assert.equal(result.parts.length, 8)
    assert.deepEqual(result.sheets, [])
    assert.equal(result.waste, null)
  }
})

test('malformed input and impossible geometry cannot produce a cut list', () => {
  for (const plan of [
    null,
    [],
    {},
    1,
    ...[
      { width: 36 },
      { height: 108 },
      { height: 1 },
      { depth: '300' },
      { thickness: 0 },
      { shelves: 1.5 },
      { shelves: 25 },
      { width: Infinity },
      { units: 'cm' },
      { version: 2 },
      { unrecognized: 1 },
    ].map((change) => ({ ...defaults, ...change })),
  ]) {
    const result = solve(plan)
    assert.ok(result.errors.length)
    assert.deepEqual(result.parts, [])
    assert.deepEqual(result.sheets, [])
  }
  for (const change of [
    { quantity: 0 },
    { quantity: 1.1 },
    { kerf: -1 },
    { stockLength: null },
    { stockWidth: NaN },
  ]) {
    const result = solve({ ...defaults, ...change })
    assert.ok(result.errors.length)
    assert.deepEqual(result.sheets, [])
  }
})

test('layout invariants across counts, panel lengths and kerfs', () => {
  for (const shelves of [0, 1, 4, 24]) {
    for (const width of [150, 810, 1230, 2000]) {
      for (const kerf of [0, 3.175, 5, 6]) {
        const plan = { ...defaults, shelves, width, kerf, quantity: 100 }
        const result = solve(plan)
        assert.deepEqual(result.errors, [])
        verifyLayout(plan, result)
      }
    }
  }
})
