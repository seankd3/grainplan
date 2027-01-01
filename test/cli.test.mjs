import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { defaults, solve } from '../model.mjs'

function invoke(request, code = 0) {
  const { status, stdout, stderr } = spawnSync(process.execPath, ['cli.mjs'], {
    input: typeof request === 'string' ? request : JSON.stringify(request),
    encoding: 'utf8',
    cwd: new URL('../', import.meta.url),
  })
  assert.equal(status, code, stderr || stdout)
  return JSON.parse(stdout)
}

test('agent edits round trip from plan file to full model and validation', () => {
  const { plan } = invoke({ op: 'create', patch: { shelves: 2 } })
  assert.deepEqual(plan, { ...defaults, shelves: 2 })
  assert.deepEqual(invoke({ op: 'validate', plan }), { ok: true, errors: [] })
  const changed = invoke({ op: 'change', plan, patch: { width: 1000, thickness: 19.05 } })
  assert.equal(changed.parts[2].length, 961.9)
  const reply = invoke({ op: 'command', plan: changed.plan, text: 'add a shelf' })
  assert.equal(reply.plan.shelves, 3)
  assert.deepEqual(invoke({ op: 'inspect', plan: reply.plan }), {
    ok: true,
    plan: reply.plan,
    ...solve(reply.plan),
  })
})

test('agent receives machine-readable invalid and infeasible responses', () => {
  for (const op of ['change', 'validate']) {
    const req =
      op === 'change' ? { plan: defaults, patch: { quantity: 1 } } : { plan: { ...defaults, quantity: 1 } }
    const result = invoke({ op, ...req }, 1)
    assert.equal(result.ok, false)
    assert.match(result.errors[0], /Need 2 sheets/)
  }
  for (const req of [
    '{',
    null,
    { op: 'bogus' },
    { op: 'change', plan: defaults },
    { op: 'create', width: 1000 },
    { op: 'command', plan: defaults, text: 'turn it green' },
  ]) {
    assert.equal(invoke(req, 2).ok, false)
  }
})

test('relative commands cannot coerce malformed source dimensions or counts into valid plans', () => {
  for (const [change, text] of [
    [{ width: null }, 'make it 80 mm wider'],
    [{ shelves: true }, 'add one shelf'],
    [{ quantity: '3' }, 'remove a sheet'],
    [{ height: -20 }, 'make it 500 mm taller'],
  ]) {
    const reply = invoke({ op: 'command', plan: { ...defaults, ...change }, text }, 2)
    assert.match(reply.errors[0], /relative edit/)
    assert.equal(reply.parts, undefined)
  }
})

test('agent can ask for changes to meet a sheet shortage without applying them', () => {
  const plan = { ...defaults, quantity: 1 }
  const reply = invoke({ op: 'savings', plan }, 1)
  assert.equal(reply.ok, false)
  assert.equal(reply.options[0].field, 'width')
  assert.equal(reply.options[0].value, 846)
  assert.equal(invoke({ op: 'change', plan, patch: { width: 846 } }).sheets.length, 1)
})
