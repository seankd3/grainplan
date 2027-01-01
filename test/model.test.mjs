import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, solve, sheetSavings } from '../model.mjs'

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

test('offcuts start after the blade and account for all material on every used sheet', () => {
  for (const kerf of [0, 3.175, 3.2, 6])
    for (const shelves of [0, 2, 4, 24])
      for (const depth of [300, 400, 1220]) {
        const plan = { ...defaults, kerf, shelves, depth, quantity: 100 }
        const { sheets, errors } = solve(plan)
        assert.deepEqual(errors, [])
        for (const sheet of sheets) {
          const { cuts, offcuts, strips, rips, kerfArea } = sheet
          assert.equal(strips, new Set(cuts.map((c) => c.y)).size)
          const rectangles = [...cuts, ...offcuts]
          const expectedRips = strips * depth + (strips - 1) * kerf === plan.stockWidth ? strips - 1 : strips
          assert.equal(rips, expectedRips)
          close(kerfArea, kerf * (rips * plan.stockLength + cuts.filter((c) => c.crosscut).length * depth))
          for (const [i, rect] of rectangles.entries()) {
            assert.ok(rect.length > 0 && rect.width > 0)
            assert.ok(rect.x >= 0 && rect.y >= 0)
            assert.ok(
              rect.x + rect.length <= plan.stockLength + 1e-7 &&
                rect.y + rect.width <= plan.stockWidth + 1e-7,
            )
            for (const b of rectangles.slice(i + 1))
              assert.ok(
                rect.x + rect.length + kerf <= b.x + 1e-7 ||
                  b.x + b.length + kerf <= rect.x + 1e-7 ||
                  rect.y + rect.width + kerf <= b.y + 1e-7 ||
                  b.y + b.width + kerf <= rect.y + 1e-7,
              )
          }
          close(
            rectangles.reduce((sum, r) => sum + r.length * r.width, kerfArea),
            plan.stockLength * plan.stockWidth,
          )
        }
      }
  const last = solve(defaults).sheets[1].offcuts.at(-1)
  assert.deepEqual(last, { x: 0, y: 303.2, length: 2440, width: 916.8 })
})

test('a factory edge completes the final strip and part without a trim', () => {
  const plan = {
    ...defaults,
    width: 120,
    height: 100,
    depth: 50,
    shelves: 0,
    thickness: 10,
    kerf: 3,
    stockLength: 203,
    stockWidth: 103,
  }
  const [sheet] = solve(plan).sheets
  assert.deepEqual(
    sheet.cuts.map((c) => [c.strip, c.crosscut]),
    [
      [1, true],
      [1, false],
      [2, true],
      [2, false],
    ],
  )
  assert.equal(sheet.rips, 1)
  assert.equal(sheet.kerfArea, 909)
  assert.deepEqual(sheet.offcuts, [])
  const [trimmed] = solve({ ...plan, stockLength: 206, stockWidth: 106 }).sheets
  assert.equal(trimmed.rips, 2)
  assert.equal(trimmed.cuts.filter((c) => c.crosscut).length, 4)
  assert.deepEqual(trimmed.offcuts, [])
})

test('lower-stock alternatives preserve other dimensions and pass the actual rip plan', () => {
  const options = sheetSavings(defaults, solve(defaults))
  assert.deepEqual(
    options.map((o) => [o.field, o.value, o.sheets]),
    [
      ['width', 846, 1],
      ['depth', 240, 1],
      ['shelves', 2, 1],
    ],
  )
  assert.equal(solve({ ...defaults, width: 847 }).sheets.length, 2)
  for (const units of ['mm', 'in'])
    for (const kerf of [0, 3.2, 6])
      for (const quantity of [1, 2, 8]) {
        const plan = { ...defaults, units, kerf, quantity, shelves: 6 }
        const result = solve(plan)
        for (const { field, value, sheets, waste } of sheetSavings(plan, result)) {
          const next = solve({ ...plan, [field]: value })
          assert.ok(value < plan[field])
          assert.deepEqual(next.errors, [])
          assert.equal(next.waste, waste)
          assert.equal(sheets, next.sheets.length)
          assert.ok(sheets < result.sheets.length && sheets <= quantity)
          if (field !== 'shelves' && units === 'in')
            close((value * 16) / 25.4, Math.round((value * 16) / 25.4))
        }
      }
  for (const changes of [{ width: 0 }, { shelves: 2 }, { height: 3000 }]) {
    const plan = { ...defaults, ...changes }
    assert.deepEqual(sheetSavings(plan, solve(plan)), [])
  }
})
