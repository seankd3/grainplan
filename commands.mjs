import { fieldError } from './model.mjs'

// Measurements in files and patches are always millimetres.
const number = String.raw`(?:\d+(?:[ -]\d+)?\/\d+|\d*\.\d+|\d+)`
const unit = String.raw`(?:millimet(?:er|re)s?|centimet(?:er|re)s?|mm|cm|m|inches|inch|in|")`
const measurement = `${number}(?: *${unit})?`
const lengthPattern = new RegExp(`^(${number})(?: *(${unit}))?$`)
const normalize = (text) =>
  text
    .toLowerCase()
    .trim()
    .replace(/[″“”]/g, '"')
    .replace(/\s+/g, ' ')
    .replace(/ *\/ */g, '/')

export function parseLength(text, units) {
  const match = lengthPattern.exec(normalize(String(text)))
  if (!match) throw new Error('Enter a length such as 900 mm, 3/4" or 12 1/2".')
  const [, amount, suffix = units] = match
  let value = Number(amount)
  if (amount.includes('/')) {
    const [a, b, c] = amount.split(/[ /-]/).map(Number)
    const [whole, top, bottom] = c === undefined ? [0, a, b] : [a, b, c]
    if (![whole, top, bottom].every(Number.isSafeInteger) || !bottom || (c !== undefined && top >= bottom)) {
      throw new Error('Check the fraction. Try 3/4" or 12 1/2".')
    }
    value = whole + top / bottom
  }
  // Use 254/10 to avoid introducing a decimal tail for common fractions.
  if (suffix === '"' || suffix.startsWith('in')) value = (value * 254) / 10
  else if (suffix.startsWith('c')) value *= 10
  else if (suffix === 'm') value *= 1000
  if (!Number.isFinite(value)) throw new Error('Length is too large.')
  return value
}

function fraction(ticks) {
  if (ticks < 0) return '-' + fraction(-ticks)
  const whole = Math.floor(ticks / 64)
  let n = ticks % 64
  if (!n) return String(whole)
  let d = 64
  while (n % 2 === 0) {
    n /= 2
    d /= 2
  }
  return (whole ? whole + ' ' : '') + n + '/' + d
}

const near = (x, y) => Math.abs(x - y) <= Math.abs(x) * Number.EPSILON * 4

// Never populate an editable field with a rounded workshop dimension.
export function formatInput(mm, units) {
  if (units === 'mm') return String(mm)
  const inches = (mm * 10) / 254
  const ticks = Math.round(inches * 64)
  return near(inches, ticks / 64) ? fraction(ticks) : String(inches)
}

export function formatLength(mm, units) {
  if (units === 'mm') {
    const rounded = Math.round(mm * 1000) / 1000
    if (mm && !rounded) return mm + ' mm'
    return (near(mm, rounded) ? '' : '≈') + rounded + ' mm'
  }
  const inches = (mm * 10) / 254
  const ticks = Math.round(inches * 64)
  if (mm && !ticks) {
    const decimal = Math.round(inches * 1e5) / 1e5
    if (!decimal) return inches + '″'
    return (near(inches, decimal) ? '' : '≈') + decimal + '″'
  }
  return (near(inches, ticks / 64) ? '' : '≈') + fraction(ticks) + '″'
}

const fields = {
  width: 'width',
  height: 'height',
  depth: 'depth',
  thickness: 'thickness',
  'material thickness': 'thickness',
  'plywood thickness': 'thickness',
  'measured thickness': 'thickness',
  'actual thickness': 'thickness',
  kerf: 'kerf',
  'saw kerf': 'kerf',
  'stock width': 'stockWidth',
  'sheet width': 'stockWidth',
  'stock length': 'stockLength',
  'sheet length': 'stockLength',
}
const adjectives = {
  wide: 'width',
  tall: 'height',
  high: 'height',
  deep: 'depth',
  'thick plywood': 'thickness',
  thick: 'thickness',
  plywood: 'thickness',
  kerf: 'kerf',
}
const changes = {
  wider: 'width',
  narrower: 'width',
  taller: 'height',
  shorter: 'height',
  deeper: 'depth',
  shallower: 'depth',
  thicker: 'thickness',
  thinner: 'thickness',
}
const words = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ')
const count = `(\\d+|a|${words.join('|')})`
const asCount = (s) => (s === 'a' ? 1 : words.includes(s) ? words.indexOf(s) : Number(s))
const names = (map) => '(' + Object.keys(map).join('|') + ')'
const clause = (pattern) => new RegExp('^' + pattern + '(?=$|[ ,;])')
function relative(plan, key, delta) {
  const error = fieldError(key, plan[key])
  if (error) throw new Error('Cannot apply a relative edit. ' + error)
  return plan[key] + delta
}
const rules = [
  [clause(`${names(fields)}(?: to| of)? (${measurement})`), ([, field, n], len) => [fields[field], len(n)]],
  [
    clause(`(${measurement}) ${names(adjectives)}`),
    ([, n, adjective], len) => [adjectives[adjective], len(n)],
  ],
  [
    clause(`(${measurement}) ${names(changes)}`),
    ([, n, change], len, plan) => {
      const field = changes[change]
      const subtract = ['narrower', 'shorter', 'shallower', 'thinner'].includes(change)
      return [field, relative(plan, field, (subtract ? -1 : 1) * len(n))]
    },
  ],
  [
    clause(`(shelves|shelf count|quantity|sheet count)(?: to| of)? ${count}`),
    ([, field, n]) => [field === 'shelves' || field === 'shelf count' ? 'shelves' : 'quantity', asCount(n)],
  ],
  [
    clause(`(?:(add|remove) )?${count} (?:interior )?(shelf|shelves|sheets?)`),
    ([, op, n, noun], len, plan) => {
      const key = noun.startsWith('sheet') ? 'quantity' : 'shelves'
      return [key, op ? relative(plan, key, (op === 'add' ? 1 : -1) * asCount(n)) : asCount(n)]
    },
  ],
]

// Consume every clause before returning a patch. Unexpected or contradictory
// instructions must leave the plan unchanged.
export function interpret(text, plan) {
  if (/\d,\d/.test(text)) throw new Error('Use a decimal point and omit thousands separators.')
  let rest = normalize(text)
    .replace(/[.!]$/, '')
    .replace(
      /^(?:(?:build|create|make|design) )?(?:(?:a|an|the) )?(?:open )?(?:bookcase|bookshelf)\b(?: with)?[ ,]*/,
      '',
    )
  const patch = {}
  do {
    rest = rest.replace(/^(?:make|set|change|use) /, '').replace(/^(?:it|the) /, '')
    let parsed = false
    for (const [pattern, action] of rules) {
      const match = pattern.exec(rest)
      if (!match) continue
      const [key, value] = action(match, (n) => parseLength(n, plan.units), plan)
      if (!Number.isFinite(value)) throw new Error('Value is too large.')
      if (key in patch) throw new Error('Specify each setting only once.')
      patch[key] = value
      rest = rest.slice(match[0].length)
      if (rest) {
        rest = rest.replace(/^ *(?:[,;] *)?(?:(?:and|with)(?: |$))?/, '')
        if (!rest) throw new Error('Finish the last instruction.')
      }
      parsed = true
      break
    }
    if (!parsed) throw new Error('Unknown instruction. Try “Make it 960 mm wide with 5 shelves”.')
  } while (rest)
  return patch
}
