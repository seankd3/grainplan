// Length follows the grain. X runs from the left end, Y from the top edge.
// A part either uses an existing edge or leaves space for a full blade pass.
const epsilon = 1e-8
const area = (rect) => rect.length * rect.width
export function fits(size, span, kerf) {
  return Math.abs(size - span) <= epsilon || size + kerf <= span + epsilon
}

function bestBlank(boards, part, kerf) {
  let best
  for (const board of boards) {
    for (const blank of board.free) {
      if (!fits(part.length, blank.length, kerf) || !fits(part.width, blank.width, kerf)) continue
      // Favor a matching edge, then use the smallest available blank.
      const passes = Number(blank.length - part.length > epsilon) + Number(blank.width - part.width > epsilon)
      if (!best || passes < best.passes || (passes === best.passes && area(blank) < area(best.blank)))
        best = { board, blank, passes }
    }
  }
  return best
}

// Split all the way through a single loose blank. Keep the top or left piece
// and return the remainder to the pool, including narrow strips beside parts.
function split(board, blank, axis, at, kerf) {
  const rip = axis === 'rip'
  const span = rip ? 'width' : 'length'
  const start = rip ? 'y' : 'x'
  const delta = blank[span] - at
  if (delta <= epsilon) return blank
  const first = { ...blank, [span]: at }
  const remaining = delta - kerf
  const rest = remaining > epsilon ? { ...blank, [span]: remaining, [start]: blank[start] + at + kerf } : null
  if (rest) board.free.push(rest)
  board.kerfArea += kerf * (rip ? blank.length : blank.width)
  board.steps.push({ axis, at, source: blank, first, rest })
  return first
}

function place(parts, { stockLength, stockWidth, quantity, kerf }, strategy) {
  const boards = []
  const unplaced = []
  let missedArea = 0
  for (const part of parts) {
    let target = bestBlank(boards, part, kerf)
    if (!target) {
      if (
        boards.length >= quantity ||
        !fits(part.length, stockLength, kerf) ||
        !fits(part.width, stockWidth, kerf)
      ) {
        unplaced.push(part.id)
        missedArea += area(part)
        continue
      }
      const blank = { x: 0, y: 0, length: stockLength, width: stockWidth }
      const board = { cuts: [], free: [blank], steps: [], kerfArea: 0 }
      boards.push(board)
      target = { board, blank }
    }
    const { board, blank } = target
    board.free.splice(board.free.indexOf(blank), 1)
    // When both dimensions need trimming, the first split gets the full span.
    const ripFirst =
      strategy === 'rip' ||
      (strategy === 'large' &&
        (blank.width - part.width - kerf) * blank.length > (blank.length - part.length - kerf) * blank.width)
    const strip = ripFirst
      ? split(board, blank, 'rip', part.width, kerf)
      : split(board, blank, 'crosscut', part.length, kerf)
    const piece = ripFirst
      ? split(board, strip, 'crosscut', part.length, kerf)
      : split(board, strip, 'rip', part.width, kerf)
    // Keep the requested dimensions even when a factory edge differs by roundoff.
    Object.assign(piece, { id: part.id, length: part.length, width: part.width })
    board.cuts.push(piece)
  }
  const passes = boards.reduce((n, b) => n + b.steps.length, 0)
  const largest = Math.max(0, ...boards.flatMap((b) => b.free.map(area)))
  const score = [unplaced.length, missedArea, boards.length, passes, -largest]
  return { boards, unplaced, score }
}

// Steps reference the same rectangles throughout placement. Name blanks only
// after we know which are finished parts, which are offcuts and which get cut.
function finish({ cuts, free, steps, kerfArea }) {
  const ids = new Map(cuts.map((piece) => [piece, piece.id]))
  steps.forEach(({ source }, i) => ids.set(source, i === 0 ? 'Stock' : 'B' + i))
  free.forEach((rect, i) => ids.set(rect, 'R' + (i + 1)))
  return {
    cuts,
    offcuts: free,
    kerfArea,
    steps: steps.map(({ source, axis, at, first, rest }) => ({
      source: ids.get(source),
      axis,
      at,
      first: ids.get(first),
      rest: rest ? ids.get(rest) : null,
    })),
  }
}

function better(score, previous) {
  for (let i = 0; i < score.length; i++) {
    if (Math.abs(score[i] - previous[i]) > epsilon) return score[i] < previous[i]
  }
  return false
}

// A bounded search over common ordering and split heuristics. The caller
// validates dimensions, part IDs, limits, stock quantity and kerf.
export function packBoards(parts, plan) {
  const orders = [
    parts,
    parts.toSorted((a, b) => area(b) - area(a)),
    parts.toSorted((a, b) => b.width - a.width || b.length - a.length),
    parts.toSorted((a, b) => b.length - a.length || b.width - a.width),
    parts.toSorted((a, b) => area(a) - area(b)),
  ]
  let best
  for (const order of orders) {
    for (const strategy of ['large', 'rip', 'crosscut']) {
      const candidate = place(order, plan, strategy)
      if (!best || better(candidate.score, best.score)) best = candidate
    }
  }
  return { boards: best.boards.map(finish), unplaced: best.unplaced }
}
