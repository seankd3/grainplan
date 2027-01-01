import { addPieces, editPiece, divideBoard, boardProblem } from './boards.mjs'
import { fieldError } from './model.mjs'

// Measurements in files and patches are always millimetres.
const number = String.raw`(?:\d+(?:[ -]\d+)?\/\d+|\d*\.\d+|\d+)`
const unit = String.raw`(?:feet|foot|ft|'|millimet(?:er|re)s?|centimet(?:er|re)s?|mm|cm|m|inches|inch|in|")`
const measurement = `${number}(?: *${unit})?`
const lengthPattern = new RegExp(`^(${number})(?: *(${unit}))?$`)
const normalize = (text) =>
  text
    .toLowerCase()
    .trim()
    .replace(/[′’]/g, "'")
    .replace(/[″“”]/g, '"')
    .replace(/\s+/g, ' ')
    .replace(/ *\/ */g, '/')

export function parseLength(text, units) {
  const normalized = normalize(String(text))
  const mixed = /^(\d+) *(?:ft|feet|foot|') *(.+?(?:inches|inch|in|"))$/.exec(normalized)
  if (mixed) {
    if (/ft|feet|foot|'/.test(mixed[2])) throw new Error('Specify feet only once.')
    const inches = parseLength(mixed[2], 'in')
    if (inches >= 304.8) throw new Error('Use less than 12 inches after feet.')
    return parseLength(mixed[1] + 'ft', 'in') + inches
  }
  const match = lengthPattern.exec(normalized)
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
  else if (suffix === "'" || suffix.startsWith('f')) value = (value * 3048) / 10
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
const count = `(\\d+|an|a|${words.join('|')})`
const asCount = (s) => (s === 'a' || s === 'an' ? 1 : words.includes(s) ? words.indexOf(s) : Number(s))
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
  if (plan.version === 2) return boardCommand(text, plan)
  if (plan.version === 3) {
    const match =
      /^(?:set |make it )?(width|height|depth|opening|sweep|kerf|thickness|stock width|stock length)(?: to)? (.+)$/.exec(
        normalize(text).replace(/[.!]$/, ''),
      )
    if (!match) throw new Error('Try “Set width to 14 inches” or “Set sweep to 2 inches”.')
    return { [fields[match[1]] || match[1]]: parseLength(match[2], plan.units) }
  }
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

function boardCommand(text, plan) {
  const invalid = boardProblem(plan)
  if (invalid) throw new Error(invalid)
  const input = normalize(text).replace(/[.!]$/, '')
  const divide = /^(split|rip) (?:the board )?into (\d+) (?:equal )?(?:pieces|strips)$/.exec(input)
  if (divide)
    return { pieces: divideBoard(plan, Number(divide[2]), divide[1] === 'rip' ? 'width' : 'length') }
  const len = (n) => parseLength(n, plan.units)
  const stock = /^(?:(?:use|start with) )?(.+?)\s*[x×]\s*(.+?)(?: (boards?))?$/.exec(input)
  if (stock && !/^(add|cut|move) /.test(input)) {
    let length = stock[1],
      quantity = 1
    if (stock[3] === 'boards') {
      const multiple = new RegExp('^' + count + ' (.+)$').exec(length)
      if (!multiple || lengthPattern.test(length)) throw new Error('Specify an unambiguous number of boards.')
      quantity = asCount(multiple[1])
      length = multiple[2]
    } else length = length.replace(/^(?:a|an|one) /, '')
    return { stockLength: len(length), stockWidth: len(stock[2]), quantity }
  }
  const add = new RegExp(
    '^(?:cut|add) (?:' + count + ' )?([a-z][a-z -]*?) (?:at )?([\\d.].*?)\\s*[x×]\\s*(.+)$',
  ).exec(input)
  if (add)
    return {
      pieces: addPieces(
        plan,
        { name: add[2], length: len(add[3]), width: len(add[4]) },
        add[1] ? asCount(add[1]) : 1,
      ),
    }
  const remove = /^(?:remove|delete) (p\d+)$/.exec(input)
  if (remove) {
    const pieces = plan.pieces.filter((p) => p.id !== remove[1].toUpperCase())
    if (pieces.length === plan.pieces.length) throw new Error('Unknown part number.')
    return { pieces }
  }
  const move = /^move (p\d+) to ([^,]+), *([^,]+), *([^,]+)$/.exec(input)
  if (move) {
    const [x, y, z] = move.slice(2).map((n) => (n.startsWith('-') ? -len(n.slice(1)) : len(n)))
    return { pieces: editPiece(plan, move[1].toUpperCase(), { x, y, z }) }
  }
  const setting = /^(?:set )?(kerf|thickness|stock width|stock length)(?: to)? (.+)$/.exec(input)
  if (setting) return { [fields[setting[1]]]: len(setting[2]) }
  throw new Error('Try “Use an 8ft x 1ft board” or “Add 2 sides 8 x 12”.')
}
