// Long points are the original square blank dimensions. The two waterfall
// corners share a 45° plane, so their rectangular envelopes intersect.
import { blank, boardProblem, solid } from './boards.mjs'
import { packBoards } from './packing.mjs'
const inch = 25.4
export const designs = {
  Cove: { opening: 139.7, sweep: 76.2 },
  Arch: { opening: 114.3, sweep: 12.7 },
  Ribbon: { opening: 127, sweep: 101.6 },
  Still: { opening: 368.3, sweep: 0 },
}
export const cedar = Object.freeze({
  design: 'Cove',
  version: 3,
  title: 'Cove nightstand',
  units: 'in',
  stockLength: 2438.4,
  stockWidth: 304.8,
  quantity: 1,
  thickness: 19.05,
  kerf: 3.175,
  width: 355.6,
  height: 609.6,
  depth: 285.75,
  ...designs.Cove,
})
export function variant(base, design) {
  if (!Object.hasOwn(designs, design)) throw new Error('Unknown cedar design.')
  const title = base.title === base.design + ' nightstand' ? design + ' nightstand' : base.title
  return { ...base, title, design, ...designs[design] }
}
export function cedarProblem(plan) {
  if (
    Object.keys(plan).length !== Object.keys(cedar).length ||
    Object.keys(cedar).some((k) => !Object.hasOwn(plan, k))
  )
    return 'Expected a complete version 3 nightstand plan.'
  const { version, design, width, height, depth, opening, sweep, ...stock } = plan
  if (typeof design !== 'string' || !Object.hasOwn(designs, design)) return 'Unknown cedar design.'
  if (
    version !== 3 ||
    [width, height, depth, opening, sweep].some((n) => !Number.isFinite(n) || n < 0 || n > 100000)
  )
    return 'Check the five nightstand dimensions.'
  return boardProblem({ ...stock, version: 2, pieces: [] })
}
function curve(fn, n = 64) {
  return Array.from({ length: n + 1 }, (_, i) => fn(i / n))
}
export function solveCedar(plan) {
  const fail = (message) => ({ errors: [message], parts: [], sheets: [], unplaced: [], waste: null })
  const problem = cedarProblem(plan)
  if (problem) return fail(problem)
  const { height: H, width: W, depth: D, opening, sweep, thickness: t } = plan
  const span = W - 2 * t,
    shelfY = H - 2 * t - opening,
    gap = 1.25 * inch,
    rail = 3 * inch
  if (span < 6 * inch || D < 6 * inch || t > D / 4 || opening < inch || shelfY < rail + 4 * inch)
    return fail('Leave room for the shelf, back rail and feet. Check height, depth, width and opening.')
  if (sweep > D / 2) return fail('Keep the side sweep within half the depth.')
  const arch = plan.design === 'Arch',
    double = plan.design === 'Ribbon',
    low = plan.design === 'Still'
  if (arch && sweep > D * 0.16) return fail('Keep the sweep below 16% of depth to clear the arch.')
  if (low && opening < rail) return fail('The back rail needs at least 3 inches of clearance.')
  const lowerY = 3.5 * inch
  const start = double ? lowerY + t : 0
  if (double && start + inch > shelfY) return fail('Leave at least one inch between the two shelves.')
  const rise = (shelfY - start) * 0.94
  const feet = arch
    ? curve((u) => [(shelfY - rail - inch) * Math.sin(Math.PI * u), D * (0.5 + 0.33 * Math.cos(Math.PI * u))])
    : low
      ? []
      : curve((u) => [
          Math.min(D * 0.28, rise * 0.25, double ? lowerY * 0.68 : Infinity) * Math.sin(Math.PI * u) ** 2,
          D * (0.84 - 0.68 * u),
        ])
  // Local coordinates are always along grain, then across the blank.
  const side = [
    ...(double ? [[0, 0]] : []),
    ...curve((u) => [start + u * rise, sweep * Math.sin(Math.PI * (double ? u ** 1.5 : u)) ** 2]),
    [H, 0],
    [H, D],
    [0, D],
    ...feet,
  ]
  const radius = 0.625 * inch,
    notch = W - t - 2 * inch
  const top = [
    [0, 0],
    [W, 0],
    [W, D],
    ...curve((u) => [notch + radius * Math.cos(Math.PI * u), D - radius * Math.sin(Math.PI * u)]),
    [0, D],
  ]
  const shelf = [
    ...curve((u) => [
      span * u,
      Math.min(1.25 * inch, sweep * 0.45) * Math.sin(Math.PI * (double ? u ** 2 : u)) ** 2,
    ]),
    [span, D - gap],
    [0, D - gap],
  ]
  const part = (n, name, length, width, axes, x, y, z, profile, bevels = []) => ({
    ...solid({ id: 'P' + n, name, length, width, axes, x, y, z }, t),
    profile,
    bevels,
  })
  const parts = [
    part(1, 'Left side', H, D, 'yzx', 0, 0, 0, side, ['end']),
    part(2, 'Waterfall top', W, D, 'xzy', 0, H - t, 0, top, ['start', 'end']),
    part(3, 'Right side', H, D, 'yzx', W - t, 0, 0, side, ['end']),
    part(4, low ? 'Book shelf' : 'Charging shelf', span, D - gap, 'xzy', t, shelfY, 0, shelf),
    double
      ? part(
          5,
          'Lower shelf',
          span,
          D - gap,
          'xzy',
          t,
          lowerY,
          0,
          shelf.map(([u, v]) => [span - u, v]).reverse(),
        )
      : part(5, 'Back rail', span, rail, 'xyz', t, (low ? H - t : shelfY) - rail, D - gap - t, [
          [0, 0],
          [span, 0],
          [span, rail],
          [0, rail],
        ]),
  ]
  const { boards: sheets, unplaced } = packBoards(parts, plan)
  const used = sheets.flatMap((b) => b.cuts).reduce((a, c) => a + c.length * c.width, 0)
  return {
    parts,
    sheets,
    unplaced,
    errors: unplaced.length
      ? ['Not enough usable cedar for ' + unplaced.join(', ') + '. Check depth, stock size and kerf.']
      : [],
    waste: sheets.length
      ? Math.max(0, 1 - used / (sheets.length * plan.stockWidth * plan.stockLength))
      : null,
    shelfY,
    gap,
    notch,
    radius,
    rail,
  }
}

// Map an outside-face template into the assembly. A bevel only moves
// vertices at the long point on the opposite face.
export function profilePoint(part, [u, v], inner) {
  if (inner) {
    if (u === 0 && part.bevels.includes('start')) u += part.thickness
    if (u === part.length && part.bevels.includes('end')) u -= part.thickness
  }
  const reverse = part.id === 'P1'
  return {
    [part.axes[0]]: u,
    [part.axes[1]]: v,
    [part.axes[2]]: (reverse ? inner : !inner) ? part.thickness : 0,
  }
}

export function template(plan, parts) {
  const gap = 20
  const width = Math.max(...parts.map((p) => p.length)) + 2 * gap
  let y = gap
  const paths = parts
    .filter((p) => p.id !== 'P3')
    .map((p) => {
      const start = y
      y += p.width + gap
      return `<g transform="translate(${gap} ${start})">
    <polygon points="${p.profile.map((x) => x.join(',')).join(' ')}" fill="none" stroke="black" stroke-width=".2"/>
    <text x="${p.length / 2}" y="${p.width * 0.65}" font-size="5" text-anchor="middle">${p.id === 'P1' ? 'P1 + P3  |  Mirror pair' : p.id + '  ' + p.name}   |   Grain →   ${p.bevels.length ? ' | 45° at ' + p.bevels.join(' + ') : ''}</text>
    </g>`
    })
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${y}mm" viewBox="0 0 ${width} ${y}">
  <path d="M20 4v10m0-5h100m0-5v10" stroke="black" stroke-width=".25" fill="none"/>
  <text x="125" y="11" font-size="5">100 mm check · Outside faces · ${plan.thickness} mm thick · Print 100%</text>
  ${paths}</svg>`
}
