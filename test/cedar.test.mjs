import test from 'node:test'
import assert from 'node:assert/strict'
import { run } from '../cli.mjs'
import { cedar, profilePoint, template } from '../cedar.mjs'
import { solve } from '../model.mjs'
import { blank } from '../boards.mjs'
import { interpret } from '../commands.mjs'
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} vs ${b}`)
test('the nightstand has matching long points, inside corners and a rear cable path', () => {
  for (const patch of [{}, { width: 329, height: 620, thickness: 23, depth: 265, opening: 130, sweep: 45 }]) {
    const { ok, plan, parts, sheets, shelfY, gap, notch, radius } = run({ op: 'nightstand', patch })
    assert.ok(ok)
    const [left, top, right, shelf, rail] = parts
    assert.equal(sheets.length, 1)
    assert.equal(parts.length, 5)
    assert.deepEqual(
      sheets[0].cuts.map((p) => p.id).sort(),
      parts.map((p) => p.id),
    )
    near(shelfY + plan.thickness + plan.opening, top.y)
    near(rail.y + rail.dy, shelf.y)
    near(rail.z + rail.dz, plan.depth - gap)
    near(shelf.dz, plan.depth - gap)
    assert.ok(notch + radius < right.x && radius < gap)
    for (const inside of [false, true])
      for (const side of [left, right]) {
        const end = profilePoint(side, [side.length, 0], inside)
        const joint = profilePoint(top, [side === left ? 0 : top.length, 0], inside)
        for (const axis of 'xyz') near(end[axis] + side[axis], joint[axis] + top[axis])
      }
    for (const p of parts)
      for (const [u, v] of p.profile) {
        assert.ok(u >= 0 && u <= p.length && v >= 0 && v <= p.width)
      }
    const svg = template(plan, parts)
    for (const p of [left, top, shelf, rail])
      assert.ok(svg.includes(p.profile.map((v) => v.join(',')).join(' ')))
  }
})
test('cedar constraints, nominal size and 45 degree corner assumptions', () => {
  const result = solve(cedar)
  assert.deepEqual(result.errors, [])
  assert.equal(result.sheets[0].steps.length, 8)
  const narrow = solve({ ...cedar, stockWidth: 285.75 })
  assert.equal(narrow.sheets[0].steps.length, 7)
  assert.equal(solve({ ...cedar, stockLength: 1900 }).unplaced.length, 1)
  for (const patch of [
    { pieces: [] },
    { width: 10 },
    { height: null },
    { thickness: 90 },
    { opening: 500 },
    { depth: 100 },
    { sweep: 151 },
    { quantity: 0 },
  ])
    assert.ok(solve({ ...cedar, ...patch }).errors.length)
  assert.deepEqual(interpret('Set height to 25 in', cedar), { height: 635 })
  assert.throws(() => interpret('add two shelves', cedar))
})
test('plural stock rejects ambiguous fractions and free build uses all supported word counts', () => {
  for (const text of ['Use 8 1/2" x 12" boards', 'Use 2 1/2ft x 1ft boards', 'Add zero sides 5 x 8'])
    assert.throws(() => interpret(text, blank))
  assert.equal(interpret('Use five 8ft x 12" boards', blank).quantity, 5)
  assert.equal(interpret('Add five shelves 24" x 10".', blank).pieces.length, 5)
  assert.equal(interpret('Add an apron 24" x 4"', blank).pieces[0].name, 'apron')
})

test('each design keeps its shelf, profile and stock constraints', () => {
  for (const design of ['Still', 'Cove', 'Ribbon', 'Arch']) {
    const { plan, parts, sheets, ok } = run({ op: 'nightstand', patch: { design } })
    assert.ok(ok)
    assert.equal(sheets.length, 1)
    assert.equal(parts.length, 5)
    assert.equal(parts[4].axes, design === 'Ribbon' ? 'xzy' : 'xyz')
    assert.equal(plan.title, design + ' nightstand')
    assert.deepEqual(solve(plan).parts, parts)
  }
  for (const patch of [{ design: 'Still', opening: 50 }, { design: 'Arch', sweep: 100 }, { design: 'Other' }])
    assert.ok(solve({ ...cedar, ...patch }).errors.length)
})
