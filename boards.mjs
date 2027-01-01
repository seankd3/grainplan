import { packBoards } from './packing.mjs'

export const blank = Object.freeze({
  version: 2,
  title: 'Untitled build',
  units: 'in',
  stockLength: 2438.4,
  stockWidth: 304.8,
  thickness: 19.05,
  kerf: 3.175,
  quantity: 1,
  pieces: Object.freeze([]),
})

// First letter = grain, second = board width, third = thickness.
export const orientations = {
  xzy: 'Flat · grain across',
  zxy: 'Flat · grain front to back',
  yzx: 'Side · grain up',
  zyx: 'Side · grain front to back',
  xyz: 'Upright · grain across',
  yxz: 'Upright · grain up',
}
const axes = ['x', 'y', 'z']
const keys = ['id', 'name', 'length', 'width', 'axes', ...axes]
const exact = (obj, fields) =>
  obj &&
  typeof obj === 'object' &&
  !Array.isArray(obj) &&
  Object.keys(obj).length === fields.length &&
  fields.every((k) => Object.hasOwn(obj, k))
const inRange = (n, min, max = 100000) => Number.isFinite(n) && n >= min && n <= max
const named = (text) =>
  typeof text === 'string' && text.trim() && text.length <= 48 && !/[\x00-\x1f]/.test(text)

export function boardProblem(plan) {
  if (!exact(plan, Object.keys(blank)) || plan.version !== 2 || !['mm', 'in'].includes(plan.units))
    return 'Expected a complete version 2 board plan with no extra fields.'
  if (!named(plan.title)) return 'Enter a project name of 1–48 characters.'
  if (!inRange(plan.stockLength, 0.01) || !inRange(plan.stockWidth, 0.01) || !inRange(plan.thickness, 0.01))
    return 'Board dimensions must be between 0.01 and 100000 mm.'
  if (!inRange(plan.kerf, 0, 100)) return 'Enter a kerf from 0 to 100 mm.'
  if (!Number.isInteger(plan.quantity) || !inRange(plan.quantity, 1, 20)) return 'Enter 1–20 boards.'
  if (!Array.isArray(plan.pieces) || plan.pieces.length > 64) return 'A build can have up to 64 parts.'
  const ids = new Set()
  for (const p of plan.pieces) {
    if (!exact(p, keys) || typeof p.id !== 'string' || !/^P[1-9]\d{0,3}$/.test(p.id) || ids.has(p.id))
      return 'Every part needs a unique P number and all part fields.'
    ids.add(p.id)
    if (!named(p.name)) return 'Give each part a name of 1–48 characters.'
    if (typeof p.axes !== 'string' || !Object.hasOwn(orientations, p.axes)) return 'Invalid part orientation.'
    if (!inRange(p.length, 0.01) || !inRange(p.width, 0.01))
      return 'Part dimensions must be between 0.01 and 100000 mm.'
    if (!axes.every((k) => inRange(p[k], -100000))) return 'Position must be within 100000 mm of the origin.'
  }
}

export function solid(p, thickness) {
  const sizes = [p.length, p.width, thickness]
  const dims = axes.map((axis) => sizes[p.axes.indexOf(axis)])
  return { ...p, thickness, dx: dims[0], dy: dims[1], dz: dims[2] }
}

export function solveBoard(plan) {
  const problem = boardProblem(plan)
  if (problem) return { errors: [problem], parts: [], sheets: [], unplaced: [], waste: null }
  const parts = plan.pieces.map((p) => solid(p, plan.thickness))
  const { boards, unplaced } = packBoards(parts, plan)
  const errors = []
  if (unplaced.length) {
    const tooBig = parts.filter((p) => p.length > plan.stockLength + 1e-8 || p.width > plan.stockWidth + 1e-8)
    errors.push(
      tooBig.length
        ? `${tooBig.map((p) => p.id).join(', ')} exceed the board along or across the grain. Shorten or narrow the part.`
        : `Could not fit ${unplaced.join(', ')} on the available stock. Check sizes and kerf.`,
    )
  }
  for (let i = 0; i < parts.length; i++) {
    const a = parts[i]
    for (const b of parts.slice(i + 1)) {
      if (axes.every((k) => Math.min(a[k] + a['d' + k], b[k] + b['d' + k]) - Math.max(a[k], b[k]) > 1e-8)) {
        errors.push(`${a.id} and ${b.id} overlap in 3D. Move a part until their faces meet.`)
        break
      }
    }
    if (errors.length >= 3) break
  }
  const used = boards.flatMap((b) => b.cuts).reduce((sum, c) => sum + c.length * c.width, 0)
  const waste = boards.length
    ? Math.max(0, 1 - used / (boards.length * plan.stockLength * plan.stockWidth))
    : null
  return { errors, parts, sheets: boards, unplaced, waste }
}

export function addPieces(plan, { name, length, width, axes = 'xzy' }, copies = 1) {
  if (!Number.isInteger(copies) || copies < 1 || copies + plan.pieces.length > 64)
    throw new Error('Add 1–64 parts, up to 64 per build.')
  const pieces = plan.pieces.slice()
  let n = 1
  let x = Math.max(0, ...pieces.map((p) => p.x + solid(p, plan.thickness).dx))
  for (let i = 0; i < copies; i++) {
    while (pieces.some((p) => p.id === 'P' + n)) n++
    const part = { id: 'P' + n, name, length, width, axes, x, y: 0, z: 0 }
    pieces.push(part)
    x += solid(part, plan.thickness).dx
  }
  const problem = boardProblem({ ...plan, pieces })
  if (problem) throw new Error(problem)
  return pieces
}

export function editPiece(plan, id, patch) {
  if (!plan.pieces.some((p) => p.id === id)) throw new Error('Select a part first.')
  return plan.pieces.map((p) => (p.id === id ? { ...p, ...patch } : p))
}

// Drag in a working plane, snapping the moving faces to nearby part faces.
// Hold Alt to use only the 1 mm or 1/16 inch grid.
export function moved(part, parts, delta, plane, units, snap) {
  const grid = units === 'mm' ? 1 : 25.4 / 16
  const changes = {}
  for (const k of plane) {
    const wanted = part[k] + delta[k]
    let value = Math.round(wanted / grid) * grid
    let distance = snap ? grid * 5 : 0
    for (const p of parts) {
      if (p.id === part.id) continue
      for (const face of [p[k], p[k] + p['d' + k]])
        for (const at of [face, face - part['d' + k]]) {
          if (Math.abs(at - wanted) < distance) {
            value = at
            distance = Math.abs(value - wanted)
          }
        }
    }
    changes[k] = Number(value.toFixed(8))
  }
  return changes
}

export function divideBoard(plan, count, direction = 'length') {
  if (plan.pieces.length) throw new Error('Start with an empty build to split the whole board.')
  if (!Number.isInteger(count) || count < 2 || count > 64) throw new Error('Split into 2–64 pieces.')
  if (!['length', 'width'].includes(direction)) throw new Error('Choose length or width.')
  const part = { name: 'Panel', length: plan.stockLength, width: plan.stockWidth }
  part[direction] = (part[direction] - (count - 1) * plan.kerf) / count
  if (part[direction] < 0.01) throw new Error('No usable material left after kerf.')
  const axis = direction === 'length' ? 'x' : 'z'
  return Array.from({ length: count }, (_, i) => ({
    ...part,
    id: 'P' + (i + 1),
    axes: 'xzy',
    x: 0,
    y: 0,
    z: 0,
    [axis]: i * part[direction],
  }))
}

// Offer a starting assembly sized from the actual board, maintaining grain.
// Keep enough length for the top, two sides, a rail and four crosscuts.
export function riser(plan) {
  const { stockLength: L, stockWidth: D, thickness: t, kerf } = plan
  const grid = plan.units === 'in' ? 25.4 / 16 : 1
  const roundDown = (n) => Math.floor(n / grid + 1e-8) * grid
  const height = roundDown(L / 12)
  const top = roundDown(Math.min(0.375 * L, (L - 2 * height - 4 * kerf) / 2 + t))
  const rail = roundDown(Math.min(height / 2, D / 3))
  if (top <= 2 * t || rail <= 0 || D < t) throw new Error('Board too small for this example.')
  const next = {
    ...plan,
    title: plan.title === blank.title ? 'Desk riser' : plan.title,
    pieces: [
      { id: 'P1', name: 'Top', length: top, width: D, axes: 'xzy', x: 0, y: height, z: 0 },
      { id: 'P2', name: 'Left side', length: height, width: D, axes: 'yzx', x: 0, y: 0, z: 0 },
      { id: 'P3', name: 'Right side', length: height, width: D, axes: 'yzx', x: top - t, y: 0, z: 0 },
      {
        id: 'P4',
        name: 'Back rail',
        length: top - 2 * t,
        width: rail,
        axes: 'xyz',
        x: t,
        y: height - rail,
        z: D - t,
      },
    ],
  }
  const result = solveBoard(next)
  if (result.errors.length || result.sheets.length !== 1)
    throw new Error('Cannot fit this example on one of your boards.')
  return next
}
