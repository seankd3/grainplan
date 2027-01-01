import { defaults, solve, sheetSavings } from './model.mjs'
import { parseLength, formatInput, formatLength, interpret } from './commands.mjs'
import { blank, boardProblem, editPiece, moved } from './boards.mjs'
import { workshop, escape, boardPreview } from './workshop.mjs'
import { draw, home, hit, dragDelta, assemblyBounds } from './drawing.mjs'

const $ = (id) => document.getElementById(id)
const icons = {
  undo: 'M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12h-3',
  redo: 'M16 4l5 5-5 5m5-5H10a6 6 0 0 0 0 12h3',
  folder: 'M3 19V5h7l2 3h9v11H3Z',
  save: 'M4 3h12l5 5v13H3V3h1Zm4 0v6h7V3M7 21v-8h10v8',
  print: 'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11.5h1',
  tune: 'M3 6h5m4 0h9M3 18h9m4 0h5M10 3v6m4 6v6M3 12h13m4 0h1m-3-3v6',
  box: 'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10',
  layout: 'M3 4h18v16H3zM3 12h18M11 4v8m4 0v8',
  ruler: 'M2 16 16 2l6 6L8 22zM6 12l3 3m1-7 2 2m2-6 3 3',
  tag: 'M3 3h9l10 10-9 9L3 12zM8 8h.1',
  layers: 'm2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  list: 'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
  fit: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  arrow: 'M12 20V4m-7 7 7-7 7 7',
  prompt: 'm5 5 7 7-7 7m9 0h6',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.01',
  orbit: 'M8 5c-9 2-8 11 4 11s13-9 4-11m-7 8 3 3-3 3M12 8v.1',
  check: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 12l3 3 5-6',
}
const icon = (id) =>
  `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[id]}"/></svg>`
for (const el of document.querySelectorAll('[data-icon]')) {
  el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon))
  if (el.title) el.setAttribute('aria-label', el.title)
}

// Keep the current job in this tab only. A saved design never carries cut marks.
const jobKey = 'grainplan.job.v1'
const draftKey = 'grainplan.free.v2'
const modeKey = 'grainplan.mode'
const custom = () => plan.version === 2
const boardHome = { ...home, pitch: 0.18 }
const startView = () => (custom() ? boardHome : home)
const bookExamples = $('examples').innerHTML
const bookPlaceholder = $('phrase').placeholder
const jobs = { 1: { plan: defaults, finished: new Set() }, 2: { plan: blank, finished: new Set() } }
let plan = blank
try {
  for (const [version, key] of [
    [1, jobKey],
    [2, draftKey],
  ]) {
    const saved = JSON.parse(sessionStorage.getItem(key))
    if (saved?.plan?.version !== version || !Array.isArray(saved.finished)) continue
    const restored = solve(saved.plan)
    if (version === 2 ? boardProblem(saved.plan) : restored.errors.length) continue
    const job = jobs[version]
    job.plan = saved.plan
    if (!restored.errors.length)
      for (const part of restored.parts) if (saved.finished.includes(part.id)) job.finished.add(part.id)
  }
  const mode = sessionStorage.getItem(modeKey)
  plan = jobs[mode === '1' || (!mode && jobs[1].finished.size) ? 1 : 2].plan
} catch {
  /* Storage can be disabled. The live checklist still works. */
}
let finished = jobs[plan.version].finished
function rememberJob() {
  jobs[plan.version].plan = plan
  try {
    sessionStorage.setItem(modeKey, String(plan.version))
    if (custom()) {
      sessionStorage.setItem(draftKey, JSON.stringify({ plan, finished: [...finished] }))
      return
    }
    if (finished.size) sessionStorage.setItem(jobKey, JSON.stringify({ plan, finished: [...finished] }))
    else sessionStorage.removeItem(jobKey)
  } catch {
    /* Keep working in memory. */
  }
}

function switchPlan(next) {
  const switching = next.version !== plan.version
  if (switching) {
    finished = jobs[next.version].finished
    view.selected = null
    view.explode = false
    Object.assign(view, next.version === 2 ? boardHome : home)
  }
  const previous = jobs[next.version].plan
  if (Object.keys(previous).some((key) => key !== 'units' && next[key] !== previous[key])) {
    finished.clear()
    $('sheets').scrollTop = 0
  }
  plan = next
  rememberJob()
  render()
  if (switching) showLayout(false)
}
let result = solve(plan)
const past = [],
  future = []
const view = { ...startView(), dims: true, labels: false, explode: false, selected: null }
const fmt = (n) => formatLength(n, plan.units)
const size = (...values) => values.map(fmt).join(' × ')
const waste = () => (100 * result.waste).toFixed(1) + '%'
const setPressed = (id, value) => $(id).setAttribute('aria-pressed', value)
let timer
function notify(message, error = false) {
  clearTimeout(timer)
  $('examples').hidden = true
  $('reply').hidden = !message
  $('reply').classList.toggle('error', error)
  $('reply').textContent = message
  timer = setTimeout(() => ($('reply').hidden = true), error ? 6500 : 3500)
}
function change(next) {
  if (next.version === 2) {
    const problem = boardProblem(next)
    if (problem) return notify(problem, true)
  }
  if (Object.keys(plan).every((key) => plan[key] === next[key])) return render()
  past.push(plan)
  if (past.length > 100) past.shift()
  future.length = 0
  switchPlan(next)
}
function travel(from, to) {
  if (!from.length) return
  to.push(plan)
  switchPlan(from.pop())
}
$('undo').onclick = () => travel(past, future)
$('redo').onclick = () => travel(future, past)
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') $('examples').hidden = true
  if (event.target.matches('input')) return
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault()
    $(event.shiftKey ? 'redo' : 'undo').click()
  }
})
for (const units of ['in', 'mm']) $(units).onclick = () => change({ ...plan, units })

const free = workshop({
  current: () => ({ plan, result, selected: view.selected }),
  change,
  choose: (id) => (view.selected = id),
  notify,
  layout: showLayout,
})
$('mode').onchange = () => change(jobs[$('mode').value].plan)
const fields = {
  width: 'Width',
  height: 'Height',
  depth: 'Depth',
  shelves: 'Interior shelves',
  thickness: 'Actual thickness',
  kerf: 'Saw kerf',
  stockLength: 'Length',
  stockWidth: 'Width',
  quantity: 'Sheets available',
}
const counts = { shelves: [0, 24], quantity: [1, 100] }
function field(container, key) {
  const count = counts[key]
  const step = (op, title) =>
    `<button id="${key}-${op}" aria-label="${title} ${fields[key]}">${icon(op)}</button>`
  $(container + '-fields').insertAdjacentHTML(
    'beforeend',
    `
    <div class="field"><label for="${key}">${fields[key]}</label>
      <div class="editor ${count ? 'step' : ''}">
        ${count ? step('minus', 'Decrease') : ''}
        <input id="${key}" aria-label="${container === 'stock' ? 'Sheet ' : ''}${fields[key]}" autocomplete="off" ${count ? 'inputmode="numeric"' : ''}>
        ${count ? step('plus', 'Increase') : '<span></span>'}
      </div>
    </div>`,
  )
  const input = $(key)
  if (count) {
    for (const [op, delta] of [
      ['minus', -1],
      ['plus', 1],
    ]) {
      $(key + '-' + op).onclick = () => change({ ...plan, [key]: plan[key] + delta })
    }
  }
  input.onfocus = () => {
    input.value = count ? plan[key] : formatInput(plan[key], plan.units)
    input.select()
  }
  input.onkeydown = (e) => {
    if (e.key === 'Escape') {
      input.value = count ? plan[key] : formatInput(plan[key], plan.units)
      input.blur()
    }
    if (e.key === 'Enter') input.blur()
  }
  input.onblur = () => {
    try {
      if (input.value === (count ? String(plan[key]) : formatInput(plan[key], plan.units)))
        return updateField(key)
      const text = input.value.trim()
      if (count && !/^\d+$/.test(text)) throw new Error('Enter a whole number.')
      const value = count ? Number(text) : parseLength(text, plan.units)
      if (!Number.isFinite(value)) throw new Error('Number too large.')
      if (custom()) {
        const problem = boardProblem({ ...plan, [key]: value })
        if (problem) throw new Error(problem)
      }
      change({ ...plan, [key]: value })
    } catch (error) {
      updateField(key)
      notify(error.message + ' Previous value kept.', true)
    }
  }
}
for (const key of ['width', 'height', 'depth', 'shelves']) field('case', key)
for (const key of ['thickness', 'kerf']) field('material', key)
for (const key of ['stockLength', 'stockWidth', 'quantity']) field('stock', key)
function updateField(key) {
  const input = $(key)
  if (counts[key]) {
    input.value = plan[key]
    $(key + '-minus').disabled = plan[key] <= counts[key][0]
    $(key + '-plus').disabled = plan[key] >= (custom() ? 20 : counts[key][1])
  } else {
    input.value = fmt(plan[key]).replace(/ mm|″/, '')
    input.nextElementSibling.textContent = plan.units
    input.title = plan[key] + ' mm'
  }
}

let faces = []
function paint() {
  if ($('scene').hidden) return
  if (custom() && !result.parts.length) {
    draw(canvas, plan, { parts: [boardPreview(plan)] }, { ...view, labels: false })
    faces = []
  } else faces = draw(canvas, plan, result, view)
}
const canvas = $('drawing')
new ResizeObserver(paint).observe(canvas)
function reset() {
  Object.assign(view, startView())
  paint()
}
function rotate(dx, dy) {
  view.yaw += dx * 0.009
  view.pitch = Math.max(0.01, Math.min(1.48, view.pitch + dy * 0.008))
  paint()
}
function zoom(factor) {
  view.zoom = Math.max(0.35, Math.min(3, view.zoom * factor))
  paint()
}
let drag
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId)
  const id = hit(faces, e.offsetX, e.offsetY)
  const part = custom() && result.parts.find((p) => p.id === id)
  drag = { x: e.clientX, y: e.clientY, moved: false, part, original: result }
  if (part) view.bounds = assemblyBounds(result.parts)
}
canvas.onpointermove = (e) => {
  if (!drag || !canvas.hasPointerCapture(e.pointerId)) return
  const x = e.clientX - drag.x,
    y = e.clientY - drag.y
  if (!drag.moved && Math.hypot(x, y) < 3) return
  if (drag.part) {
    const plane = $('plane').value
    const delta = dragDelta(canvas, plan, drag.original, view, x, y, plane)
    const patch = moved(drag.part, drag.original.parts, delta, plane, plan.units, !e.altKey)
    const next = { ...plan, pieces: editPiece(plan, drag.part.id, patch) }
    if (boardProblem(next)) return
    drag.moved = true
    drag.next = next
    result = solve(next)
    view.selected = drag.part.id
    paint()
    $('drag-hint').textContent = Object.entries(patch)
      .map(([k, v]) => k.toUpperCase() + ' ' + fmt(v))
      .join(' · ')
    return
  }
  drag = { x: e.clientX, y: e.clientY, moved: true }
  rotate(-x, y)
}
canvas.onpointerup = (e) => {
  view.bounds = null
  if (drag?.next) change(drag.next)
  else if (drag && !drag.moved) {
    const id = hit(faces, e.offsetX, e.offsetY)
    select(custom() ? id : id?.[0])
  }
  drag = null
  $('drag-hint').textContent = ''
}
canvas.onpointercancel = () => {
  drag = null
  view.bounds = null
  $('drag-hint').textContent = ''
  render()
}
canvas.ondblclick = reset
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    zoom(e.deltaY > 0 ? 0.91 : 1.1)
  },
  { passive: false },
)
canvas.onkeydown = (e) => {
  const delta = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[e.key]
  if (delta) {
    e.preventDefault()
    rotate(...delta)
  }
}
$('fit').onclick = reset
$('minus').onclick = () => zoom(0.85)
$('plus').onclick = () => zoom(1 / 0.85)
for (const key of ['dims', 'labels', 'explode'])
  $(key).onclick = () => {
    view[key] = !view[key]
    refreshView()
  }
function refreshView() {
  for (const key of ['dims', 'labels', 'explode']) setPressed(key, view[key])
  $('dims').disabled = view.explode
  paint()
}
function showLayout(layout) {
  notify('')
  $('scene').hidden = $('tools').hidden = layout
  $('sheets').hidden = !layout
  $('stockline').hidden = layout || !custom() || !result.sheets.length
  setPressed('layout', layout)
  setPressed('model', !layout)
  paint()
}
$('layout').onclick = () => showLayout(true)
$('model').onclick = () => showLayout(false)

const groups = { A: 'Side panels', B: 'Top & bottom', C: 'Shelves' }
function select(id) {
  view.selected = view.selected === id ? null : id
  output()
  paint()
  if (custom() && view.selected && innerWidth > 880) $('inspector').scrollIntoView({ block: 'nearest' })
}
function sheet({ cuts, offcuts }, i, mode) {
  const mini = mode === 'mini',
    print = mode === 'print'
  const L = plan.stockLength,
    W = plan.stockWidth
  const font = custom() ? Math.min(L / 35, W / 4) : Math.min(L / 32, W / 12)
  const line = L / (mini ? 120 : 720)
  const pattern = mode + i
  return `<svg class="sheet" viewBox="0 0 ${L} ${W}" role="img" aria-label="Sheet ${i + 1}, grain along length">
    <defs><pattern id="${pattern}" patternUnits="userSpaceOnUse" width="${line * 7}" height="${line * 7}">
      <path d="M0 ${line * 7}L${line * 7} 0" stroke="${print ? '#aaa' : '#474b50'}" stroke-width="${line}"/>
    </pattern></defs><rect width="100%" height="100%" fill="url(#${pattern})" stroke="#777" stroke-width="${2 * line}"/>
    ${
      mini
        ? ''
        : offcuts
            .map(({ x, y, length, width }, index) => {
              if (length < font * 1.6 || width < font) return ''
              return `<text x="${x + length / 2}" y="${y + width / 2}" font-family="monospace" font-size="${font * 0.8}" text-anchor="middle" dominant-baseline="central" stroke="${print ? 'white' : '#1b1d20'}" stroke-width="${font * 0.18}" paint-order="stroke" fill="${print ? '#333' : '#c8cdd3'}">R${index + 1}</text>`
            })
            .join('')
    }
    ${cuts
      .map(({ x, y, length, width, id }) => {
        const selected = !print && view.selected === (custom() ? id : id[0])
        const fill = print
          ? '#fff'
          : selected
            ? '#ffa252'
            : custom()
              ? ['#e0b485', '#ecce9d', '#cf9969', '#d5ac84'][Number(id.slice(1)) % 4]
              : { A: '#e0b485', B: '#f0cd9f', C: '#c79464' }[id[0]]
        const fs = Math.min(font, width * 0.55, length / (id.length * 0.9))
        return `<g data-cut="${id}"><rect x="${x}" y="${y}" width="${length}" height="${width}" fill="${fill}" stroke="#28241f" stroke-width="${line}"/>${mini ? '' : `<text x="${x + length / 2}" y="${y + width / 2}" fill="#302417" font-family="monospace" font-size="${fs}" text-anchor="middle" dominant-baseline="central">${id}</text>`}</g>`
      })
      .join('')}</svg>`
}
function savings() {
  if (finished.size) return ''
  const options = sheetSavings(plan, result)
  if (!options.length) return ''
  const display = (key, n) => (key === 'shelves' ? n : fmt(n))
  return `<details id="savings"><summary>Ways to use fewer sheets</summary>
  <p>Choose one change. Undo restores the original.</p>
  ${options
    .map(
      ({ field, value, sheets, waste }) => `<button data-setting="${field}" data-value="${value}">
    <span>${fields[field]}　${display(field, plan[field])} → ${display(field, value)}
    <small>${sheets} sheet${sheets === 1 ? '' : 's'} · ${(100 * waste).toFixed(1)}% waste</small></span>
    <span>Apply</span></button>`,
    )
    .join('')}</details>`
}

$('usage').onclick = (e) => {
  const btn = e.target.closest('[data-setting]')
  if (!btn) return
  const key = btn.dataset.setting
  change({ ...plan, [key]: Number(btn.dataset.value) })
  notify(fields[key] + ' updated. Undo to restore the previous plan.')
}

const measure = (n) => (plan.units === 'in' ? fmt(n) + ' (' + formatLength(n, 'mm') + ')' : fmt(n))
const ripNote = (s) =>
  `${s.strips} strip${s.strips === 1 ? '' : 's'} at ${measure(plan.depth)} · ${s.rips} rip${s.rips === 1 ? '' : 's'}${s.strips > s.rips ? ' · Last strip fits the edge' : ''}`
const remains = (s) => s.offcuts.map((r, i) => `R${i + 1}　${measure(r.length)} × ${measure(r.width)}`)
function materialUse(sheets) {
  const total = sheets.length * plan.stockWidth * plan.stockLength
  const loss = sheets.reduce((sum, s) => sum + s.kerfArea, 0) / total
  const offcuts = Math.max(0, result.waste - loss)
  const largest = sheets.flatMap((s) => s.offcuts).sort((a, b) => b.width * b.length - a.width * a.length)[0]
  return `<p>${(100 * offcuts).toFixed(2)}% offcuts · ${(100 * loss).toFixed(2)}% blade loss</p>
    ${largest ? `<p>Largest offcut　${size(largest.length, largest.width)}</p>` : ''}`
}
function guide(s, i, errors) {
  return `<section>
    <div class="between"><b>Sheet ${i + 1} / ${result.sheets.length}</b> ${size(plan.stockLength, plan.stockWidth)} <span>Grain →</span></div>
    ${sheet(s, i, 'full')}
    <h3>${ripNote(s)}</h3>
    ${s.cuts
      .map(
        (c) => `<label class="cut-step">
      <input type="checkbox" data-piece="${c.id}" ${finished.has(c.id) ? 'checked' : ''} ${errors.length ? 'disabled' : ''}>
      <span>Strip ${c.strip}</span><strong>${c.id}</strong>
      <span>${c.crosscut ? 'Crosscut' : 'Edge fit'}</span>
      <b>${measure(c.length)}</b>
    </label>`,
      )
      .join('')}
    ${
      s.offcuts.length
        ? `<details class="remnants"><summary>Offcuts after kerf · ${s.offcuts.length}</summary>
    ${remains(s)
      .map((line) => `<p>${line}</p>`)
      .join('')}</details>`
        : ''
    }
  </section>`
}

function progress() {
  const meter = $('progress')
  if (!meter) return
  for (const button of document.querySelectorAll('[data-offcut]'))
    button.disabled = finished.size > 0 || result.errors.length > 0
  for (const button of document.querySelectorAll('[data-group]')) {
    if (custom() && !result.unplaced.includes(button.dataset.group))
      button.querySelector('.count').textContent = finished.has(button.dataset.group) ? '✓' : ''
  }
  meter.textContent = finished.size + ' / ' + result.parts.length + ' parts ready'
  $('clear-cuts').disabled = !finished.size
  for (const element of document.querySelectorAll('main [data-cut]'))
    element.classList.toggle('done', finished.has(element.dataset.cut))
}

$('sheets').onchange = (e) => {
  const id = e.target.dataset.piece
  if (!id || result.errors.length) return
  if (e.target.checked) finished.add(id)
  else finished.delete(id)
  rememberJob()
  progress()
  updateSavings()
}
function updateSavings() {
  if ($('alternatives')) $('alternatives').innerHTML = savings()
}
function output() {
  const { parts, sheets, errors } = result
  $('total').textContent = parts.length + ' pcs'
  if (custom()) {
    free.update(plan, result, view.selected, fmt, sheet, materialUse)
    showGuide(sheets, errors)
    return
  }
  $('parts').innerHTML = parts.length
    ? '<h3 class="between">Part <span>Qty</span></h3>'
    : 'Check the case dimensions.'
  for (const [id, name] of Object.entries(groups)) {
    const members = parts.filter((p) => p.id[0] === id)
    if (!members.length) continue
    const active = view.selected === id
    const first = members[0]
    $('parts').insertAdjacentHTML(
      'beforeend',
      `<button class="row" data-group="${id}" aria-pressed="${active}">
      <span class="id">${id}</span><span><strong>${name}</strong><em>${size(first.length, first.width)}</em></span>
      <span class="count">${members.length}</span></button>
      ${active ? '<div class="details">' + members.map((p) => p.id + ' · ' + p.name + (id === 'A' ? '' : ' · ' + fmt(p.y) + ' up')).join('<br>') + '</div>' : ''}`,
    )
  }
  if (parts.length)
    $('parts').insertAdjacentHTML('beforeend', `<p>Grain along length · ${fmt(plan.thickness)} thick</p>`)
  const title = '<h2>Sheet usage</h2>'
  $('usage').innerHTML = sheets.length
    ? `
    <div class="between">${title}<button id="see" class="link">View layout ↗</button></div>
    <button id="mini" title="View sheet layout">${sheets
      .slice(0, 2)
      .map((s, i) => sheet(s, i, 'mini'))
      .join('')}${sheets.length > 2 ? '+' + (sheets.length - 2) : ''}</button>
    <div class="between">Sheets needed <b>${sheets.length} / ${plan.quantity}</b></div>
    <div class="between">Waste <b>${waste()}</b></div>
    ${materialUse(sheets)}
    <div id="alternatives">${savings()}</div>`
    : title + '<p>Layout unavailable</p>'
  if (sheets.length) $('see').onclick = $('mini').onclick = () => showLayout(true)
  showGuide(sheets, errors)
  $('valid').innerHTML = errors.length
    ? icon('help') + 'Review plan'
    : icon('check') + 'All parts fit available stock'
  $('valid').classList.toggle('error', !!errors.length)
}
function showGuide(sheets, errors) {
  $('sheets').innerHTML = sheets.length
    ? `
    ${errors.length ? '<p class="error">Preview only. Resolve all errors before cutting.</p>' : ''}
    <div class="between job-head"><b id="progress" role="status"></b><button id="clear-cuts">Reset marks</button>
    <button id="print-labels" ${errors.length ? 'disabled' : ''}>${icon('print')} Print labels</button></div>
    ${custom() ? '<p>Measure each crosscut from the left end of the named blank and each rip from its top edge. Kerf falls to the right or below. B = next blank, P = part, R = remainder.</p>' : `<p>Rip along the grain, then work left to right. Use finished lengths with ${measure(plan.kerf)} kerf on the waste side. Edge fits need no final cut.</p>`}
    <p>Check off each labeled part. Plan edits reset marks. Switching units keeps them.</p>
    ${sheets.map((s, i) => (custom() ? boardGuide(s, i, false) : guide(s, i, errors))).join('')}`
    : '<p>Add parts that fit the board to see the cut guide.</p>'
  progress()
}
$('stockline').onclick = (e) => {
  const cut = e.target.closest('[data-cut]')
  if (cut) select(cut.dataset.cut)
}
$('parts').onclick = (e) => {
  const btn = e.target.closest('button')
  if (btn) select(btn.dataset.group)
}
$('sheets').onclick = (e) => {
  if (e.target.closest('#print-labels')) {
    labelsOnly = true
    try {
      window.print()
    } finally {
      labelsOnly = false
    }
    return
  }
  if (e.target.id === 'clear-cuts') {
    finished.clear()
    rememberJob()
    for (const checkbox of document.querySelectorAll('[data-piece]')) checkbox.checked = false
    progress()
    updateSavings()
    return
  }
  const cut = e.target.closest('[data-cut]')
  if (cut) select(custom() ? cut.dataset.cut : cut.dataset.cut[0])
  const pick = e.target.closest('[data-offcut]')
  if (pick && !finished.size && !result.errors.length) {
    const [board, index] = pick.dataset.offcut.split('-')
    const { length, width } = result.sheets[board].offcuts[index]
    try {
      free.add({ name: 'Offcut', length, width }, 1)
    } catch (error) {
      notify(error.message, true)
    }
  }
}
function render() {
  result = solve(plan)
  notify('')
  $('mode').value = String(plan.version)
  document.body.classList.toggle('free', custom())
  document.title = (custom() ? plan.title : 'Open bookcase') + ' · Grainplan'
  $('stock-label').textContent = custom() ? 'Your boards' : 'Sheet stock'
  $('layout').lastChild.textContent = custom() ? 'Cut guide' : 'Sheet layout'
  $('drawing').setAttribute(
    'aria-label',
    custom() ? 'Assembly. Drag parts to move or drag empty space to orbit.' : 'Bookcase. Drag to orbit.',
  )
  $('orbit').firstElementChild.lastChild.textContent = custom()
    ? 'Drag part to move · background to orbit'
    : 'Drag to orbit'
  if (!custom()) {
    for (const id of ['intro', 'quick', 'stockline', 'inspector']) $(id).hidden = true
    $('design').insertBefore($('material'), $('stock'))
  } else $('design').insertBefore($('stock'), $('material'))
  $('examples').innerHTML = custom()
    ? `<h3>Board commands · No AI chat</h3><p>Length follows grain. Use feet, inches or mm.</p><button>Split into 3 equal pieces</button><button>Use an 8ft x 1ft board</button><button>Add a top 36" x 12"</button><button>Add 2 sides 8" x 12"</button><button>Move P1 to 0, 8", 0</button><button>Set kerf to 1/8 inch</button>`
    : bookExamples
  $('phrase').placeholder = custom() ? 'Add 2 shelves 24" x 10"' : bookPlaceholder
  for (const key of ['stockLength', 'stockWidth', 'quantity']) {
    const label = key === 'quantity' && custom() ? 'Boards available' : fields[key]
    $(key).closest('.field').querySelector('label').textContent = label
    $(key).setAttribute('aria-label', (custom() ? 'Board ' : 'Sheet ') + label)
  }
  for (const key of Object.keys(fields)) if (key in plan) updateField(key)
  for (const units of ['mm', 'in']) setPressed(units, plan.units === units)
  $('undo').disabled = !past.length
  $('redo').disabled = !future.length
  $('gap').textContent = custom() || result.gap === null ? '' : fmt(result.gap) + ' clear per opening'
  $('alerts').hidden = !result.errors.length
  $('alerts').textContent = result.errors.join(' ')
  $('print').disabled = !!result.errors.length || !result.parts.length
  $('save').disabled = !custom() && !!result.errors.length
  if (!result.parts.some((p) => (custom() ? p.id : p.id[0]) === view.selected)) view.selected = null
  output()
  refreshView()
}
$('help').onclick = $('show-examples').onclick = () => {
  $('reply').hidden = true
  $('examples').hidden = !$('examples').hidden
}
$('examples').onclick = (e) => {
  if (e.target.matches('button')) {
    $('phrase').value = e.target.textContent
    $('examples').hidden = true
    $('phrase').focus()
  }
}
$('command').onsubmit = (e) => {
  e.preventDefault()
  try {
    const patch = interpret($('phrase').value, plan)
    if (custom()) {
      const problem = boardProblem({ ...plan, ...patch })
      if (problem) throw new Error(problem)
      if (patch.pieces)
        view.selected = patch.pieces.length > plan.pieces.length ? patch.pieces[plan.pieces.length].id : null
    }
    change({ ...plan, ...patch })
    $('phrase').value = ''
    if (custom()) return
    if (!result.errors.length)
      notify(
        Object.keys(patch)
          .map((k) => fields[k] + ' ' + (counts[k] ? plan[k] : fmt(plan[k])))
          .join(' · '),
      )
  } catch (error) {
    notify(error.message, true)
  }
}
$('save').onclick = () => {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(plan, null, 2) + '\n'], { type: 'application/json' }),
  )
  link.download = (custom() ? plan.title.replace(/[^a-z0-9_-]+/gi, '-') : 'open-bookcase') + '.grainplan.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
$('open').onclick = () => $('file').click()
$('file').onchange = async () => {
  const file = $('file').files[0]
  if (!file) return
  $('file').value = ''
  try {
    if (file.size > 64000) throw new Error('Plan exceeds 64 KB.')
    const next = JSON.parse(await file.text())
    const { errors } = solve(next)
    if (next?.version === 2) {
      const problem = boardProblem(next)
      if (problem) throw new Error(problem)
    } else if (errors.length) throw new Error(errors.join(' '))
    jobs[next.version].finished.clear()
    change(next)
    rememberJob()
    reset()
    notify('Opened ' + file.name)
  } catch (error) {
    notify('Could not open plan. ' + error.message, true)
  }
}
showLayout(finished.size > 0)
render()

// Labels follow sheet order, so a stack can be used in cutting order.
let labelsOnly = false
function partLabels(parts, sheets) {
  const byId = new Map(parts.map((p) => [p.id, p]))
  return `<div class="part-labels">${sheets
    .map((s, i) =>
      s.cuts
        .map((c) => {
          const p = byId.get(c.id)
          return `<div class="sticker"><div class="between"><strong>${p.id}</strong> ${escape(p.name)}<span>${custom() ? 'Board ' + (i + 1) : 'Sheet ' + (i + 1) + ' · Strip ' + c.strip}</span></div>
    <b>Grain → ${measure(c.length)}</b>
    <div>Width ${measure(c.width)} · Thickness ${measure(p.thickness)}</div>
    <div>${p.id.startsWith('C') ? 'Underside from case bottom　' + measure(p.y) : custom() ? escape(plan.title) : 'Open bookcase · Birch plywood'}</div>
    </div>`
        })
        .join(''),
    )
    .join('')}</div>`
}

// Rebuild on every print, including Ctrl+P, independent of orbit and selection.
function preparePrint() {
  const { parts, sheets, gap, errors } = result
  const paper = $('paper')
  if (errors.length) {
    paper.textContent = 'Plan unavailable. ' + errors.join(' ')
    return
  }
  if (labelsOnly) {
    paper.innerHTML = partLabels(parts, sheets)
    return
  }
  const subtitle = `Birch plywood · Actual thickness ${measure(plan.thickness)} · Saw kerf ${measure(plan.kerf)}`
  const header = `<h1>Grainplan / Open bookcase</h1><p>${subtitle}</p>`
  const table = (
    columns,
    rows,
  ) => `<table><thead><tr>${columns.map((c) => '<th>' + c + '</th>').join('')}</tr></thead>
    <tbody>${rows.map((row) => '<tr>' + row.map((v) => '<td>' + v + '</td>').join('') + '</tr>').join('')}</tbody></table>`
  if (custom()) {
    const dims = assemblyBounds(parts)
    if (!dims) {
      paper.textContent = 'No parts yet.'
      return
    }
    paper.innerHTML = `<h1>Grainplan / ${escape(plan.title)}</h1><p>Assembly W × H × D　${size(dims.dx, dims.dy, dims.dz)} · ${measure(plan.thickness)} thick</p>
    <canvas id="figure"></canvas>
    <p>Positions from project origin. X right, Y up, Z back. Axes list grain, width, thickness in order. Verify all joints, supports and loads separately. ≈ indicates rounding.</p>
    ${table(
      ['Part', 'Length → grain', 'Width', 'Axes', 'X', 'Y', 'Z'],
      parts.map((p) => [
        p.id + ' ' + escape(p.name),
        measure(p.length),
        measure(p.width),
        p.axes.toUpperCase(),
        ...[p.x, p.y, p.z].map(measure),
      ]),
    )}
    ${sheets.map((s, i) => boardGuide(s, i, true)).join('')}`
    draw($('figure'), plan, result, { ...boardHome, dims: true, labels: true }, true)
    return
  }
  paper.innerHTML = `${header}
    <p>W × H × D　${size(plan.width, plan.height, plan.depth)} · ${plan.shelves} interior shelves</p>
    <canvas id="figure"></canvas>
    <h2>Cut list · ${parts.length} pieces</h2>
    ${table(
      ['Part', 'Qty', 'Length → grain', 'Width'],
      Object.entries(groups).flatMap(([id, name]) => {
        const members = parts.filter((p) => p.id.startsWith(id))
        return members.length
          ? [[id + ' · ' + name, members.length, measure(members[0].length), measure(members[0].width)]]
          : []
      }),
    )}
    <p>Place B1 at the top and B2 at the bottom between full-height sides A1 and A2. Keep the front edges flush. Clear opening ${measure(gap)}. Measure to the underside of each shelf from the outside bottom edge.</p>
    ${
      plan.shelves
        ? '<p>' +
          parts
            .slice(4)
            .map((p) => p.id + '　' + measure(p.y))
            .join('　 •　 ') +
          '</p>'
        : ''
    }
    <p>≈ marks rounded values. Use the measured dimensions before rounding. Drawings are not to scale. Plan only. Verify joinery, shelf loads, racking resistance and anchoring before building.</p>
    ${sheets
      .map(
        (s, i) => `<section>${header}
      <h2>Sheet ${i + 1} of ${sheets.length} · Grain →</h2>
      <p>${size(plan.stockLength, plan.stockWidth)} · ${plan.quantity} available · ${waste()} overall waste including kerf and offcuts</p>
      ${sheet(s, i, 'print')}
      <p><b>${ripNote(s)}</b>. Work left to right along the grain. X and Y include kerf from the usable top left corner. Edge fits need no final cut.</p>
      ${table(
        ['Ready', 'Strip', 'Part', 'X from left', 'Y from top', 'Length → grain', 'Width'],
        s.cuts.map((c) => [
          finished.has(c.id) ? '[x]' : '[　]',
          c.strip,
          c.id + (c.crosscut ? '' : ' · Edge fit'),
          ...[c.x, c.y, c.length, c.width].map(measure),
        ]),
      )}
    ${
      s.offcuts.length
        ? `<p class="remnant-list"><b>Offcuts after kerf</b>　${remains(s)
            .map((line) => `<span>${line}</span>`)
            .join('　')}</p>`
        : ''
    }
    </section>`,
      )
      .join('')}`
  draw($('figure'), plan, result, { ...home, dims: true, labels: plan.shelves < 10 }, true)
}
window.addEventListener('beforeprint', preparePrint)
$('print').onclick = () => window.print()

function boardGuide(board, i, printing) {
  const steps = board.steps
    .map(
      ({ source, axis, at, first, rest }, n) => `
    <tr><td>${n + 1}</td><td>${source}</td><td>${axis === 'rip' ? 'Rip' : 'Crosscut'}</td>
    <td>${measure(at)}</td><td>${first}${rest ? ' + ' + rest : ''}</td></tr>`,
    )
    .join('')
  const parts = board.cuts
    .map((c) => {
      const name = escape(result.parts.find((p) => p.id === c.id).name)
      const check = finished.has(c.id)
      return `<label class="board-part">${printing ? (check ? '[x]' : '[　]') : `<input type="checkbox" data-piece="${c.id}" ${check ? 'checked' : ''} ${result.errors.length ? 'disabled' : ''}>`}
      <b>${c.id} · ${name}</b><span>${measure(c.length)} × ${measure(c.width)}</span></label>`
    })
    .join('')
  return `<section class="guide">
  <div class="between"><b>Board ${i + 1} / ${plan.quantity}</b><span>Grain → ${size(plan.stockLength, plan.stockWidth)} · Kerf ${measure(plan.kerf)}</span></div>
  ${sheet(board, i, printing ? 'print' : 'full')}
  ${printing ? '<p>Crosscut from the left, rip from the top. Kerf on the right or below. B = blank, P = part, R = remainder. Keep the grain running left to right.</p>' : ''}
  <h3>Cut sequence</h3>
  ${steps ? `<table><thead><tr><th>#</th><th>From</th><th>Cut</th><th>At</th><th>Gives</th></tr></thead><tbody>${steps}</tbody></table>` : 'Use the whole board.'}
  <h3>Finished parts</h3>${parts}
  ${board.offcuts.length ? '<h3>Offcuts after kerf</h3>' + (printing ? '' : '<p>Adding a part recalculates the entire layout.</p>') : ''}
  ${remains(board)
    .map(
      (line, j) =>
        `<div class="between">${line}${printing ? '' : `<button data-offcut="${i}-${j}" ${finished.size || result.errors.length ? 'disabled' : ''}>Add as part</button>`}</div>`,
    )
    .join('')}
  </section>`
}
