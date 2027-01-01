import { addPieces, blank, divideBoard, editPiece, orientations, riser, solid } from './boards.mjs'
import { formatInput, parseLength, formatLength } from './commands.mjs'

const $ = (id) => document.getElementById(id)
export const escape = (name) =>
  name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const options = Object.entries(orientations)
  .map(([key, text]) => `<option value="${key}">${text}</option>`)
  .join('')
const signed = (text, unit) =>
  text.trim().startsWith('-') ? -parseLength(text.trim().slice(1), unit) : parseLength(text, unit)

export function boardPreview(plan) {
  return solid(
    { id: 'Stock', length: plan.stockLength, width: plan.stockWidth, axes: 'xzy', x: 0, y: 0, z: 0 },
    plan.thickness,
  )
}

export function workshop({ current, change, choose, notify, layout }) {
  $('add-axes').innerHTML = options
  let lastUnit, lastWidth
  function add(part, copies) {
    const { plan } = current()
    const pieces = addPieces(plan, part, copies)
    choose(pieces[plan.pieces.length].id)
    change({ ...plan, pieces })
  }
  function tryEdit(callback) {
    return (event) => {
      event.preventDefault()
      try {
        callback(event)
      } catch (error) {
        notify(error.message, true)
      }
    }
  }
  $('project-name').onchange = () => {
    const { plan } = current()
    const title = $('project-name').value.trim()
    if (title) change({ ...plan, title })
    else $('project-name').value = plan.title
  }
  $('new-build').onclick = () => {
    const { plan } = current()
    choose(null)
    $('add-part').reset()
    lastUnit = lastWidth = undefined
    change({ ...plan, title: blank.title, pieces: [] })
    layout(false)
  }
  $('example-build').onclick = tryEdit(() => {
    choose(null)
    change(riser(current().plan))
    layout(false)
  })
  $('split').onsubmit = tryEdit(() => {
    const { plan } = current()
    const pieces = divideBoard(plan, Number($('divide-count').value), $('divide-axis').value)
    choose(null)
    change({ ...plan, pieces })
  })
  function edit(mode) {
    $('editor-panel').hidden = !mode
    $('add-part').hidden = mode !== 'add'
    $('inspector').hidden = mode !== 'edit'
    $('editor-title').textContent = mode === 'edit' ? 'Edit part' : 'New part'
  }
  $('close-edit').onclick = () => {
    choose(null)
    edit(null)
    change(current().plan)
  }
  function previewSplit() {
    const { plan } = current()
    if (plan.version !== 2 || plan.pieces.length) return
    try {
      const parts = divideBoard(plan, Number($('divide-count').value), $('divide-axis').value)
      const { length, width } = parts[0]
      $('split-preview').textContent =
        parts.length +
        ' × ' +
        formatLength(length, plan.units) +
        ' by ' +
        formatLength(width, plan.units) +
        ' after kerf'
      $('split').querySelector('button').disabled = false
    } catch (error) {
      $('split-preview').textContent = error.message
      $('split').querySelector('button').disabled = true
    }
  }
  $('split').oninput = previewSplit
  $('focus-add').onclick = () => {
    choose(null)
    edit('add')
    $('sidebar').scrollTop = 0
    $('add-name').focus()
    $('add-name').select()
  }
  $('add-part').onsubmit = tryEdit(() => {
    const { plan } = current()
    const name = $('add-name').value.trim() || 'Part'
    add(
      {
        name,
        axes: $('add-axes').value,
        length: parseLength($('add-length').value, plan.units),
        width: parseLength($('add-width').value, plan.units),
      },
      Number($('add-count').value),
    )
    $('add-count').value = '1'
  })

  $('inspector').onsubmit = tryEdit((e) => {
    const { plan, selected } = current()
    const input = new FormData(e.target)
    const patch = { name: input.get('name').trim(), axes: input.get('axes') }
    // Keep untouched millimetres exact even when the inch display cannot round-trip.
    for (const key of ['length', 'width', 'x', 'y', 'z']) {
      const field = e.target.elements.namedItem(key)
      if (field.value !== field.defaultValue) patch[key] = signed(field.value, plan.units)
    }
    change({ ...plan, pieces: editPiece(plan, selected, patch) })
  })
  const click = tryEdit((e) => {
    const action = e.target.dataset.action
    const { plan, selected, result } = current()
    const p = result.parts.find((p) => p.id === selected)
    if (action === 'duplicate') add(p, 1)
    if (action === 'delete') {
      choose(null)
      change({ ...plan, pieces: plan.pieces.filter((q) => q.id !== selected) })
    }
    if (action === 'join') {
      const target = result.parts.find((q) => q.id === $('mate').value)
      const [axis, side] = $('face').value
      const patch = { x: target.x, y: target.y, z: target.z }
      const align = Number($('align').value)
      for (const k of 'xyz') {
        const d = 'd' + k
        patch[k] += k === axis ? (side === '+' ? target[d] : -p[d]) : (target[d] - p[d]) * align
        patch[k] = Number(patch[k].toFixed(8))
      }
      change({ ...plan, pieces: editPiece(plan, selected, patch) })
    }
  })
  // Keep form submit and keyboard activation on the native button path.
  $('inspector').onclick = (e) => {
    if (e.target.dataset.action) click(e)
  }

  function panel(p, others, units) {
    const input = (key, label) =>
      `<label>${label}<input name="${key}" required value="${formatInput(p[key], units)}"></label>`
    return `<h3>Edit ${p.id} · ${units}</h3>
    <form id="edit-part">
      <label>Name<input name="name" required maxlength="48" value="${escape(p.name)}"></label>
      <div class="two">${input('length', 'Length → grain')}${input('width', 'Width')}</div>
      <label>Orientation<select name="axes">${options}</select></label>
      <div class="three">${input('x', 'X right')}${input('y', 'Y up')}${input('z', 'Z back')}</div>
      <div class="between"><button class="primary">Apply</button>
      <button type="button" data-action="duplicate">Copy</button>
      <button type="button" data-action="delete">Delete</button></div>
    </form>
    ${
      others.length
        ? `<div class="mate">
    <h3>Place ${p.id} against a part</h3>
    <select id="face" aria-label="Placement"><option value="y+">On top of</option><option value="y-">Under</option>
    <option value="x+">Right of</option><option value="x-">Left of</option><option value="z+">Behind</option><option value="z-">In front of</option></select>
    <select id="mate" aria-label="Reference part">${others.map((q) => `<option value="${q.id}">${q.id} · ${escape(q.name)}</option>`).join('')}</select>
    <div class="between"><select id="align" aria-label="Alignment"><option value="0">Align starts</option><option value="0.5">Center</option><option value="1">Align ends</option></select>
    <button data-action="join">Place</button></div></div>`
        : ''
    }`
  }
  function update(plan, result, selected, fmt, sheet, materialUse) {
    const units = plan.units
    if (lastUnit !== units) {
      for (const key of ['add-length', 'add-width']) {
        const input = $(key)
        try {
          input.value = formatInput(parseLength(input.value, lastUnit), units)
        } catch {
          input.value = formatInput(
            key === 'add-length' ? Math.min(plan.stockLength, 609.6) : plan.stockWidth,
            units,
          )
        }
      }
    }
    if (lastWidth !== plan.stockWidth) $('add-width').value = formatInput(plan.stockWidth, units)
    lastWidth = plan.stockWidth
    lastUnit = units
    $('project-name').value = plan.title
    const empty = !result.parts.length
    $('split').hidden = !empty
    previewSplit()
    $('intro').hidden = $('quick').hidden = !empty || plan.version !== 2
    $('raw-size').textContent = [plan.stockLength, plan.stockWidth, plan.thickness].map(fmt).join(' × ')
    $('parts').innerHTML = empty
      ? plan.version === 3
        ? '<p>Check your dimensions.</p>'
        : '<p>Add a part by finished size or divide the board into equal pieces.</p>'
      : result.parts
          .map(
            (p) => `
      <button class="row" data-group="${p.id}" aria-pressed="${selected === p.id}">
      <span class="id">${p.id}</span><span><strong>${escape(p.name)}</strong><em>${fmt(p.length)} × ${fmt(p.width)}</em></span>
      <span class="count">${result.unplaced.includes(p.id) ? '<span class="error">No fit</span>' : ''}</span></button>`,
          )
          .join('')
    const chosen = result.parts.find((p) => p.id === selected)
    edit(chosen && plan.version === 2 ? 'edit' : null)
    if (chosen && plan.version === 3)
      $('parts')
        .querySelector('[aria-pressed=true]')
        .insertAdjacentHTML(
          'afterend',
          `<div class="details">${chosen.bevels.length ? '45° bevel · ' + chosen.bevels.join(' + ') : 'Square ends'} · ${fmt(chosen.thickness)} thick</div>`,
        )
    if (chosen && plan.version === 2) {
      $('inspector').innerHTML = panel(
        chosen,
        result.parts.filter((p) => p !== chosen),
        units,
      )
      $('edit-part').elements.axes.value = chosen.axes
    }
    const boards = result.sheets
    const title = `${boards.length} / ${plan.quantity} board${plan.quantity === 1 ? '' : 's'} used`
    $('usage').innerHTML =
      `<h3>${title}</h3>${boards.length ? `<p>${result.unplaced.length ? 'Partial layout · ' : ''}${(100 * (1 - result.waste)).toFixed(1)}% in parts</p>${materialUse(boards)}` : '<p>Full board available</p>'}
    ${boards.length ? `<meter min="0" max="1" value="${1 - result.waste}"></meter>` : ''}`
    $('stockline').hidden = empty || $('scene').hidden || !boards.length
    if (boards.length) {
      const i = Math.max(
        0,
        boards.findIndex((s) => s.cuts.some((c) => c.id === selected)),
      )
      $('stockline').innerHTML =
        `<button id="to-guide"><span>Board ${i + 1} · Grain →</span><span>Cut guide ↗</span></button>${sheet(boards[i], i, 'line')}`
      $('to-guide').onclick = () => layout(true)
    }
    $('valid').textContent = result.errors.length
      ? 'Review plan'
      : empty
        ? 'Ready to design'
        : plan.version === 3
          ? 'All blanks fit available stock'
          : 'All parts fit available stock'
    $('valid').classList.toggle('error', !!result.errors.length)
  }
  return { update, add }
}
