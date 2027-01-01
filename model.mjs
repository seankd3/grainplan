// Plans and results use millimetres throughout. Only the display uses units.
export const defaults = Object.freeze({
  version: 1,
  units: 'mm',
  width: 900,
  height: 1800,
  depth: 300,
  shelves: 4,
  thickness: 18,
  kerf: 3.2,
  stockLength: 2440,
  stockWidth: 1220,
  quantity: 2,
})

// Absorb arithmetic noise when two lengths meet at a factory edge.
const epsilon = 1e-8

const limits = {
  width: ['Width', 0.01, 100000],
  height: ['Height', 0.01, 100000],
  depth: ['Depth', 0.01, 100000],
  thickness: ['Measured thickness', 0.01, 100000],
  shelves: ['Shelf count', 0, 24, true],
  kerf: ['Kerf', 0, 100],
  stockLength: ['Sheet length', 0.01, 100000],
  stockWidth: ['Sheet width', 0.01, 100000],
  quantity: ['Sheet quantity', 1, 100, true],
}

export function fieldError(key, value) {
  const [label, min, max, count] = limits[key]
  if (!Number.isFinite(value) || value < min || value > max || (count && !Number.isInteger(value))) {
    return `${label} must be ${count ? 'a whole number ' : ''}from ${min} to ${max}${count ? '' : ' mm'}.`
  }
}

function validate(plan, errors, keys) {
  for (const key of keys) {
    const error = fieldError(key, plan[key])
    if (error) errors.push(error)
  }
}

function makeParts({ width, height, depth, shelves, thickness: t }, gap) {
  // Origin at the outside lower left front. X right, Y up, Z toward the back.
  const span = width - 2 * t
  const panel = (id, name, x, y, side = false) => ({
    id,
    name,
    x,
    y,
    z: 0,
    dx: side ? t : span,
    dy: side ? height : t,
    dz: depth,
    length: side ? height : span,
    width: depth,
    thickness: t,
  })
  return [
    panel('A1', 'Left side', 0, 0, true),
    panel('A2', 'Right side', width - t, 0, true),
    panel('B1', 'Top', t, height - t),
    panel('B2', 'Bottom', t, 0),
    ...Array.from({ length: shelves }, (_, i) =>
      panel(`C${i + 1}`, `Shelf ${i + 1}`, t, (i + 1) * (gap + t)),
    ),
  ]
}

// A finished piece can end at the factory edge. Otherwise reserve the full
// blade width for the final trim, even if the offcut would be very small.
function fits(span, stock, kerf) {
  return Math.abs(span - stock) <= epsilon || span + kerf <= stock + epsilon
}

// All parts have the same depth and only two possible grain lengths.
// Try each mix of sides and horizontals for a strip, caching the best packing
// of the remainder. Minimizing strips also minimizes sheets for this rip plan.
function packStrips(parts, { stockLength, kerf }) {
  const memo = new Map()
  function best(sides, horizontals) {
    if (!sides && !horizontals) return []
    const key = sides + ',' + horizontals
    if (memo.has(key)) return memo.get(key)
    let shortest = null
    for (let a = sides; a >= 0; a--) {
      for (let b = horizontals; b >= 0; b--) {
        if (!a && !b) continue
        const length = a * parts[0].length + b * parts[2].length + (a + b - 1) * kerf
        if (!fits(length, stockLength, kerf)) continue
        const rest = best(sides - a, horizontals - b)
        if (!shortest || rest.length + 1 < shortest.length) {
          shortest = [[a, b], ...rest]
        }
      }
    }
    memo.set(key, shortest)
    return shortest
  }

  // Each individual panel has already been checked for fit.
  const sides = parts.slice(0, 2)
  const horizontals = parts.slice(2)
  return best(sides.length, horizontals.length).map(([a, b]) => [
    ...sides.splice(0, a),
    ...horizontals.splice(0, b),
  ])
}

function layout(parts, plan, errors) {
  const { stockLength, stockWidth, kerf, depth, quantity } = plan
  if (!fits(depth, stockWidth, kerf)) {
    errors.push('Panel depth does not fit across the sheet. Check sheet width and trim kerf.')
  }
  for (const [part, label] of [
    [parts[0], 'Sides'],
    [parts[2], 'Horizontal panels'],
  ]) {
    if (!fits(part.length, stockLength, kerf)) {
      errors.push(`${label} do not fit along the grain. Check sheet length and trim kerf.`)
    }
  }
  if (errors.length) return []

  const sheets = []
  let y = 0
  for (const strip of packStrips(parts, plan)) {
    if (!sheets.length || !fits(y + depth, stockWidth, kerf)) {
      sheets.push({ cuts: [], strips: 0, rips: 0, offcuts: [], kerfArea: 0 })
      y = 0
    }
    const sheet = sheets.at(-1)
    sheet.strips++
    if (stockWidth - y - depth > epsilon) {
      sheet.rips++
      sheet.kerfArea += stockLength * kerf
    }
    let x = 0
    for (const { id, length, width } of strip) {
      const crosscut = stockLength - x - length > epsilon
      sheet.cuts.push({ id, x, y, length, width, strip: sheet.strips, crosscut })
      if (crosscut) sheet.kerfArea += width * kerf
      x += length + kerf
    }
    if (stockLength - x > epsilon) sheet.offcuts.push({ x, y, length: stockLength - x, width: depth })
    y += depth + kerf
  }
  // The uncut remainder below the last rip is one continuous rectangle.
  for (const sheet of sheets) {
    const y = sheet.strips * (depth + kerf)
    if (stockWidth - y > epsilon) sheet.offcuts.push({ x: 0, y, length: stockLength, width: stockWidth - y })
  }
  if (sheets.length > quantity) {
    errors.push(`Need ${sheets.length} sheets for this layout. Only ${quantity} available.`)
  }
  return sheets
}

// Candidate settings occur at strip capacity changes. Check both factory-edge
// fits and full trims: the space between them is too narrow for the blade.
export function sheetSavings(plan, result) {
  const target = Math.min(result.sheets.length - 1, plan.quantity)
  if (target < 1) return []
  const { stockLength, stockWidth, height, thickness, kerf, shelves } = plan
  const imperial = plan.units === 'in'
  const candidates = { width: new Set(), depth: new Set(), shelves: new Set() }
  function limit(field, available, count, extra = 0) {
    for (const edge of [0, kerf]) {
      const max = extra + (available + edge) / count - kerf
      const setting = imperial
        ? (Math.floor(((max + epsilon) * 160) / 254) * 254) / 160
        : Math.floor(max + epsilon)
      if (setting > extra && setting < plan[field] - epsilon) candidates[field].add(setting)
    }
  }
  for (let sides = 0; sides <= 2; sides++)
    for (let panels = 1; panels <= shelves + 2; panels++)
      limit('width', stockLength - sides * (height + kerf), panels, 2 * thickness)
  for (let strips = 1; strips <= result.parts.length; strips++) limit('depth', stockWidth, strips)
  for (let n = shelves - 1; n >= 0; n--) candidates.shelves.add(n)

  const options = []
  for (const [field, values] of Object.entries(candidates)) {
    for (const value of [...values].sort((a, b) => b - a)) {
      const next = solve({ ...plan, [field]: value })
      if (!next.errors.length && next.sheets.length <= target) {
        options.push({ field, value, sheets: next.sheets.length, waste: next.waste })
        break
      }
    }
  }
  return options
}

export function solve(plan) {
  const errors = []
  const result = { errors, parts: [], sheets: [], gap: null, waste: null }
  if (
    !plan ||
    typeof plan !== 'object' ||
    Array.isArray(plan) ||
    !Object.keys(defaults).every((key) => Object.hasOwn(plan, key)) ||
    Object.keys(plan).some((key) => !Object.hasOwn(defaults, key))
  ) {
    errors.push('Expected a complete Grainplan plan with no unknown fields.')
    return result
  }
  if (plan.version !== defaults.version) errors.push('Unsupported Grainplan version.')
  if (!['mm', 'in'].includes(plan.units)) errors.push('Units must be mm or in.')
  validate(plan, errors, ['width', 'height', 'depth', 'thickness', 'shelves'])
  if (errors.length) return result

  const gap = (plan.height - (plan.shelves + 2) * plan.thickness) / (plan.shelves + 1)
  if (plan.width - 2 * plan.thickness <= epsilon) {
    errors.push('Width must exceed the combined thickness of both sides.')
  }
  if (gap <= epsilon) {
    errors.push('No clear opening left. Increase height or reduce shelf count or thickness.')
  }
  if (errors.length) return result
  result.gap = gap
  result.parts = makeParts(plan, gap)

  validate(plan, errors, ['kerf', 'stockLength', 'stockWidth', 'quantity'])
  if (errors.length) return result
  result.sheets = layout(result.parts, plan, errors)
  if (result.sheets.length) {
    const used = result.parts.reduce((area, p) => area + p.length * p.width, 0)
    const total = result.sheets.length * plan.stockLength * plan.stockWidth
    result.waste = Math.max(0, 1 - used / total)
  }
  return result
}
