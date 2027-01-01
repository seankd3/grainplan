import { cedar, variant } from './cedar.mjs'
import { blank } from './boards.mjs'
import { defaults, solve, sheetSavings } from './model.mjs'
import { interpret } from './commands.mjs'

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
}

export function run(request) {
  if (!object(request)) throw new Error('Expected a JSON request object.')
  const { op, plan, patch, text } = request
  const keys = {
    create: ['patch'],
    nightstand: ['patch'],
    build: ['patch'],
    inspect: ['plan'],
    savings: ['plan'],
    validate: ['plan'],
    change: ['plan', 'patch'],
    command: ['plan', 'text'],
  }
  if (typeof op !== 'string' || !Object.hasOwn(keys, op)) throw new Error('Unknown operation.')
  if (Object.keys(request).some((k) => k !== 'op' && !keys[op].includes(k)))
    throw new Error('Unexpected request field.')
  if (op !== 'create' && op !== 'build' && op !== 'nightstand' && !object(plan))
    throw new Error('Supply a plan object.')
  if ((op === 'change' || patch !== undefined) && !object(patch)) throw new Error('Supply a patch object.')
  if (op === 'command' && typeof text !== 'string') throw new Error('Supply a command string.')
  const base =
    op === 'create'
      ? defaults
      : op === 'build'
        ? blank
        : op === 'nightstand'
          ? variant(cedar, patch?.design ?? cedar.design)
          : plan
  const edits = op === 'command' ? interpret(text, base) : patch
  const next = { ...base, ...edits }
  const result = solve(next)
  const ok = !result.errors.length
  if (op === 'savings') return { ok, errors: result.errors, options: sheetSavings(next, result) }
  return op === 'validate' ? { ok, errors: result.errors } : { ok, plan: next, ...result }
}

if (import.meta.main) {
  try {
    let input = ''
    for await (const chunk of process.stdin.setEncoding('utf8')) input += chunk
    const reply = run(JSON.parse(input))
    console.log(JSON.stringify(reply, null, 2))
    if (!reply.ok) process.exitCode = 1
  } catch (error) {
    console.log(JSON.stringify({ ok: false, errors: [error.message] }))
    process.exitCode = 2
  }
}
