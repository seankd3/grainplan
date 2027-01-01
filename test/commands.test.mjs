import test from 'node:test'
import assert from 'node:assert/strict'
import { parseLength, formatLength, formatInput, interpret } from '../commands.mjs'
import { defaults } from '../model.mjs'

test('explicit unit overrides the current display unit including on fractions', () => {
  for (const [input, expected] of [
    ['8ft', 2438.4],
    ['1 foot', 304.8],
    ['3 feet', 914.4],
    ['3′ 6″', 1066.8],
    ['3/4"', 19.05],
    ['1 / 8 inch', 3.175],
    ['12 1/2 inches', 317.5],
    ['12-1/2″', 317.5],
    ['.75 in', 19.05],
    ['0', 0],
    ['90cm', 900],
    [' 1.8 M ', 1800],
    ['18 millimetres', 18],
  ])
    assert.equal(parseLength(input, 'mm'), expected)
  assert.equal(parseLength('18.25 mm', 'in'), 18.25)
  assert.equal(parseLength('3/4', 'in'), 19.05)
  assert.equal(parseLength('3/4', 'mm'), 0.75)
})

test('malformed measurements are never parsed as the numeric prefix', () => {
  for (const input of [
    '',
    '1/0',
    '1/2/3',
    '1 3/2',
    '1 2',
    '2..3',
    '3mm more',
    '-1',
    '3 feet 12 inches',
    '2 inches mm',
    'NaN',
    'Infinity',
    '0x10',
    '1e2',
  ]) {
    assert.throws(() => parseLength(input, 'in'), Error, input)
  }
})

test('workshop labels reduce fractions and disclose approximations', () => {
  assert.equal(formatLength(25.4, 'in'), '1″')
  assert.equal(formatLength(19.05, 'in'), '3/4″')
  assert.equal(formatLength(31.75, 'in'), '1 1/4″')
  assert.equal(formatLength(3.2, 'in'), '≈1/8″')
  assert.equal(formatLength(0.01, 'in'), '≈0.00039″')
  assert.equal(formatLength(3.175, 'mm'), '3.175 mm')
  assert.equal(formatLength(100 / 3, 'mm'), '≈33.333 mm')
  assert.equal(formatInput(19.05, 'in'), '3/4')
  assert.equal(formatInput(31.75, 'in'), '1 1/4')
})

test('editing a displayed input preserves precision across units', () => {
  for (const mm of [0, 0.01, 3.2, 3.175, 19.05, 0.396875, 900, 2440, 100 / 3]) {
    for (const units of ['mm', 'in']) {
      const restored = parseLength(formatInput(mm, units), units)
      assert.ok(Math.abs(restored - mm) <= mm * 1e-14, String(mm))
    }
  }
})

test('the four suggested commands apply to the current plan', () => {
  assert.deepEqual(interpret('Make it 960 mm wide with 5 shelves', defaults), { width: 960, shelves: 5 })
  assert.deepEqual(interpret('Add one shelf', defaults), { shelves: 5 })
  assert.deepEqual(interpret('Use 3/4 inch plywood', defaults), { thickness: 19.05 })
  assert.deepEqual(interpret('Set kerf to 1/8 inch', defaults), { kerf: 3.175 })
})

test('a description or multi-edit returns only the requested settings in mm', () => {
  const imperial = { ...defaults, units: 'in' }
  assert.deepEqual(
    interpret('Build an open bookcase 36 wide, 1800 mm tall and 12 1/2 deep with four shelves.', imperial),
    { width: 914.4, height: 1800, depth: 317.5, shelves: 4 },
  )
  assert.deepEqual(interpret('Use 3 sheets; sheet length 2440mm and stock width 122 cm', defaults), {
    quantity: 3,
    stockLength: 2440,
    stockWidth: 1220,
  })
  assert.deepEqual(interpret('Remove two shelves, make it 2 inches wider and 10 mm shorter', defaults), {
    shelves: 2,
    width: 950.8,
    height: 1790,
  })
  assert.deepEqual(interpret('Set thickness to 18 and saw kerf to 0', defaults), { thickness: 18, kerf: 0 })
  assert.deepEqual(interpret('Use 3/4" thick plywood', defaults), { thickness: 19.05 })
})

test('reject unknown, conflicting or incomplete clauses atomically', () => {
  for (const command of [
    '',
    'paint it green',
    '2 shelves and add a door',
    '3 shelves and',
    '2 shelves,',
    '3 shelves, 4 shelves',
    '960 mm wide with 2.5 shelves',
    'add -2 shelves',
    'set width to 250 and kerf to 1/0 inch',
    '3/4 inch plywood, width 300 or 500',
    'set width to 1,200 mm deep',
    '9'.repeat(400) + ' shelves',
  ]) {
    const plan = { ...defaults }
    assert.throws(() => interpret(command, plan), Error, command)
    assert.deepEqual(plan, defaults)
  }
})
