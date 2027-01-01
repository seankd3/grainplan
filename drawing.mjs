import { formatLength } from './commands.mjs'

export const home = { yaw: 0.57, pitch: 0.32, zoom: 1 }

// A seamless-looking veneered face with long, slightly wandering fibres.
// Each face uses the panel's long axis as the texture's U direction.
function veneer() {
  const canvas = document.createElement('canvas')
  canvas.width = 1400
  canvas.height = 400
  const ctx = canvas.getContext('2d')
  let seed = 71
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  ctx.fillStyle = '#edc18b'
  ctx.fillRect(0, 0, 1400, 400)
  for (let i = 0; i < 2000; i++) {
    const y = random() * 430 - 15
    const x = random() * 1800 - 900
    ctx.strokeStyle = random() > 0.46 ? '#773c0c0e' : '#fff8dc1d'
    ctx.lineWidth = random() ** 5 * 4 + 0.4
    ctx.beginPath()
    for (let j = x; j < x + 1400; j += 10) {
      const t = y + 4 * Math.cos(j / 170 + y / 75) + 3 * Math.sin(j / 130 + y / 45)
      ctx.lineTo(j, t + 0.4 * random() + 12 * Math.exp(-((j - 690) ** 2 / 48000 + (y - 230) ** 2 / 3100)))
    }
    ctx.stroke()
  }
  return canvas
}

export function assemblyBounds(parts) {
  if (!parts.length) return null
  const box = {}
  for (const axis of 'xyz') {
    const span = 'd' + axis
    box[axis] = Math.min(...parts.map((p) => p[axis]))
    box[span] = Math.max(...parts.map((p) => p[axis] + p[span])) - box[axis]
  }
  return box
}

// Pointer movement must use the same projection and scale as the drawing.
// During a drag the frame stays in place even if the part moves outside it.
function camera(w, h, plan, result, view) {
  const frame =
    plan.version === 2
      ? (view.bounds ?? assemblyBounds(result.parts))
      : { x: 0, y: 0, z: 0, dx: plan.width, dy: plan.height, dz: plan.depth }
  const { dx: W, dy: H, dz: D } = frame
  const { yaw, pitch, zoom } = view
  const sx = Math.sin(yaw),
    cx = Math.cos(yaw),
    sy = Math.sin(pitch),
    cy = Math.cos(pitch)
  const jump = view.explode && plan.version !== 2 ? Math.min(W, H) * 0.19 : 0
  const boundX = (W + 2 * jump) * Math.abs(cx) + D * Math.abs(sx)
  const boundY = (H + 2 * jump) * cy + ((W + 2 * jump) * Math.abs(sx) + D * Math.abs(cx)) * sy
  const scale = Math.max(0.0001, Math.min((w - 132) / boundX, (h - 100) / boundY)) * zoom
  return { frame, sx, cx, sy, cy, jump, boundX, scale }
}

export function dragDelta(canvas, plan, result, view, dxPixels, dyPixels, plane) {
  const delta = { x: 0, y: 0, z: 0 }
  if (!result.parts.length || !canvas.clientWidth || !canvas.clientHeight) return delta
  const { scale, sx, cx, sy, cy } = camera(canvas.clientWidth, canvas.clientHeight, plan, result, view)
  const u = dxPixels / scale,
    v = dyPixels / scale
  // Near edge-on, ignore motion along the hidden axis instead of amplifying
  // a few pixels of pointer noise into a large displacement.
  if (plane === 'xz') {
    const depth = Math.abs(sy) < 0.1 ? 0 : v / sy
    delta.x = cx * u + sx * depth
    delta.z = sx * u - cx * depth
  } else if (Math.abs(cy) < 0.1) {
    delta.x = cx * u + sx * v
  } else {
    delta.x = Math.abs(cx) < 0.1 ? 0 : u / cx
    delta.y = (sy * sx * delta.x - v) / cy
  }
  return delta
}

// Parallel rays can only hit two disjoint boards in the order established
// by their separating axes. Opposing orders mean their projections miss.
function boardOrder(parts, eye) {
  const behind = new Map(parts.map((p) => [p, new Set()]))
  for (let i = 0; i < parts.length; i++) {
    const a = parts[i]
    for (const b of parts.slice(i + 1)) {
      let aNear = false,
        bNear = false
      for (const axis of 'xyz') {
        const span = 'd' + axis
        const ahead = a[axis] >= b[axis] + b[span] - 1e-8
        const back = b[axis] >= a[axis] + a[span] - 1e-8
        aNear ||= eye[axis] > 0 ? ahead : back
        bNear ||= eye[axis] > 0 ? back : ahead
      }
      if (aNear !== bNear) behind.get(aNear ? a : b).add(aNear ? b : a)
    }
  }
  const order = []
  while (behind.size) {
    // A cycle has no single correct drawing order. Break it deterministically.
    const next = [...behind.keys()].find((p) => !behind.get(p).size) ?? behind.keys().next().value
    order.push(next)
    behind.delete(next)
    for (const earlier of behind.values()) earlier.delete(next)
  }
  return order
}

let grain
export function draw(canvas, plan, result, view, paper = false) {
  const ratio = paper ? 2 : Math.min(3, Math.max(2, window.devicePixelRatio || 1))
  const w = paper ? 620 : canvas.clientWidth
  const h = paper ? 390 : canvas.clientHeight
  if (!w || !h) return []
  canvas.width = w * ratio
  canvas.height = h * ratio
  const ctx = canvas.getContext('2d')
  ctx.scale(ratio, ratio)
  if (!result.parts.length) return []
  grain ??= veneer()
  const { units } = plan
  const { yaw, selected } = view
  const custom = plan.version === 2
  const { frame, sx, cx, sy, cy, jump, boundX, scale } = camera(w, h, plan, result, view)
  const { dx: W, dy: H, dz: D } = frame
  function project(x, y, z) {
    x -= W / 2
    y -= H / 2
    z -= D / 2
    return [w / 2 + scale * (cx * x + sx * z), h / 2 - 7 + scale * (sy * (sx * x - cx * z) - cy * y)]
  }
  function path(points) {
    ctx.beginPath()
    for (const p of points) ctx.lineTo(...p)
  }
  if (!paper) {
    // A faint work plane, fading to the dot grid at its perimeter.
    const [x, y] = project(W / 2, 0, D / 2)
    const radius = Math.max(120, Math.min(w * 0.64, scale * Math.max(W, D) * 1.45))
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(1, Math.max(0.07, sy))
    ctx.rotate(yaw)
    const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, radius)
    fade.addColorStop(0, '#a2b1c250')
    fade.addColorStop(1, '#a2b1c200')
    ctx.strokeStyle = fade
    const spacing = Math.max(23, scale * 100)
    for (let a = 0; a < 2; a++) {
      for (let i = -Math.floor(radius / spacing); i <= radius / spacing; i++) {
        path([
          [i * spacing, -radius],
          [i * spacing, radius],
        ])
        ctx.stroke()
      }
      ctx.rotate(Math.PI / 2)
    }
    ctx.shadowColor = '#000'
    ctx.shadowBlur = 18 * ratio
    ctx.fillStyle = '#0008'
    if (custom) {
      // The work plane has rotated by a further half turn while drawing its grid.
      // Only boards resting on it cast a contact shadow.
      for (const p of result.parts) {
        if (Math.abs(p.y - frame.y) > 1e-8) continue
        const x = W / 2 - (p.x - frame.x + p.dx)
        const z = p.z - frame.z - D / 2
        ctx.fillRect(x * scale, z * scale, p.dx * scale, p.dz * scale)
      }
    } else ctx.fillRect((-W * scale) / 2, -D * scale * 0.48, W * scale, D * scale)
    ctx.restore()
  }

  const faces = [],
    tags = []
  // From above, the outer side closer to the eye always occludes the
  // horizontal pieces. The far side lies behind every horizontal piece.
  const [far, near] = sx >= 0 ? result.parts : [result.parts[1], result.parts[0]]
  const eye = { x: sx * cy, y: sy, z: -cx * cy }
  const ordered = custom
    ? boardOrder(result.parts, eye)
    : [far, ...result.parts.slice(2).sort((a, b) => a.y - b.y), near]
  for (const p of ordered) {
    const side = p.id.startsWith('A')
    const highlight = selected === (custom ? p.id : p.id[0])
    const x = p.x - frame.x + (side ? (p === result.parts[0] ? -jump : jump) : 0)
    const y = p.y - frame.y + (p.id === 'B1' ? jump : p.id === 'B2' ? -jump : 0)
    const z = p.z - frame.z
    const v = (a, b, c) => project(x + p.dx * a, y + p.dy * b, z + p.dz * c)
    function face(origin, end, across, shade, edge = false, contact = false) {
      const u = [end[0] - origin[0], end[1] - origin[1]]
      const t = [across[0] - origin[0], across[1] - origin[1]]
      if (Math.abs(u[0] * t[1] - u[1] * t[0]) < 0.001) return
      const poly = [origin, end, [end[0] + t[0], end[1] + t[1]], across]
      faces.push({ id: p.id, poly })
      ctx.save()
      ctx.transform(u[0] / 1400, u[1] / 1400, t[0] / 400, t[1] / 400, ...origin)
      ctx.drawImage(grain, 0, 0)
      if (edge) {
        ctx.fillStyle = '#653d2166'
        for (let j = 40; j < 400; j += 80) ctx.fillRect(0, j, 1400, 14)
      }
      const light = ctx.createLinearGradient(0, 0, 0, 400)
      light.addColorStop(0, 'rgba(50,26,9,' + shade + ')')
      light.addColorStop(1, 'rgba(50,26,9,' + Math.min(0.86, shade + 0.11) + ')')
      ctx.fillStyle = light
      ctx.fillRect(0, 0, 1400, 400)
      if (contact && !jump) {
        const ao = ctx.createLinearGradient(0, 0, 1400, 0)
        ao.addColorStop(0, '#36190070')
        ao.addColorStop(0.09, '#36190000')
        ao.addColorStop(0.91, '#36190000')
        ao.addColorStop(1, '#36190070')
        ctx.fillStyle = ao
        ctx.fillRect(0, 0, 1400, 400)
      }
      if (highlight) {
        ctx.fillStyle = '#ff8b2577'
        ctx.fillRect(0, 0, 1400, 400)
      }
      ctx.restore()
      path(poly)
      ctx.closePath()
      ctx.strokeStyle = highlight ? '#ffbd71' : paper ? '#705736' : '#4b321bbc'
      ctx.lineWidth = highlight ? 1.4 : 0.7
      ctx.stroke()
    }
    if (custom) {
      for (const normal of 'xyz') {
        const point = { x: 0, y: 0, z: 0, [normal]: +(eye[normal] >= 0) }
        const vertex = (axis) =>
          v(axis === 'x' ? 1 : point.x, axis === 'y' ? 1 : point.y, axis === 'z' ? 1 : point.z)
        // The first axis is the grain. At the end grain use the width instead.
        const [u, t] = p.axes.replace(normal, '')
        const shade = normal === 'y' ? 0.03 : normal === 'x' ? 0.23 : 0.12
        face(vertex(), vertex(u), vertex(t), shade + (normal === p.axes[0] ? 0.13 : 0))
      }
      if (view.labels || highlight) tags.push({ id: p.id, v, highlight })
      continue
    }
    const a = +(sx >= 0),
      c = +(cx < 0)
    if (side) {
      face(v(a, 0, c), v(a, 1, c), v(a, 0, 1 - c), p === near ? 0.24 : 0.44)
      face(v(0, 1, 0), v(0, 1, 1), v(1, 1, 0), 0.04, true)
      face(v(0, 0, c), v(0, 1, c), v(1, 0, c), 0.04, true)
    } else {
      face(v(a, 0, 0), v(a, 0, 1), v(a, 1, 0), 0.33, true)
      face(v(0, 1, c), v(1, 1, c), v(0, 1, 1 - c), p.id === 'B1' ? 0 : 0.17, false, true)
      face(v(0, 1, c), v(1, 1, c), v(0, 0, c), 0.04, true)
    }
    tags.push({ id: p.id, xy: side ? v(0.5, 0.65, c) : v(0.5, 0.6, c), highlight })
  }

  const occupied = []
  function label(text, x, y, tag, highlight = false) {
    ctx.font = (tag ? '600 11px' : '500 13px') + ' monospace'
    const width = ctx.measureText(text).width + 12
    x = Math.max(width / 2 + 1, Math.min(w - width / 2 - 1, x))
    if (custom) occupied.push({ x, y, width })
    ctx.fillStyle = paper ? 'white' : highlight ? '#ffb471' : tag ? '#2c2520' : '#1b1e22'
    ctx.beginPath()
    ctx.roundRect(x - width / 2, y - 10, width, 20, 4)
    ctx.fill()
    ctx.strokeStyle = paper ? '#666' : tag ? '#ffcc91' : '#50545a'
    ctx.lineWidth = 0.8
    ctx.stroke()
    ctx.fillStyle = paper || highlight ? '#1c1c1c' : tag ? '#ffcc91' : '#e4e7ea'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, x, y + 0.5)
  }
  faces.reverse()
  if (!custom && (view.labels || selected)) {
    for (const { id, xy, highlight } of tags) if (view.labels || highlight) label(id, ...xy, true, highlight)
  }
  function measure(from, to, length, dx, dy) {
    const [x, y] = from,
      [X, Y] = to
    if (!custom && Math.hypot(X - x, Y - y) < 12) return
    ctx.lineWidth = 1
    ctx.strokeStyle = paper ? '#555' : '#969ca3'
    for (const [i, j] of [from, to]) {
      path([
        [i + dx * 0.14, j + dy * 0.14],
        [i + dx * 1.17, j + dy * 1.17],
      ])
      ctx.stroke()
      path([
        [i + dx - 4, j + dy + 4],
        [i + dx + 4, j + dy - 4],
      ])
      ctx.strokeStyle = paper ? '#444' : '#ffbb82'
      ctx.stroke()
      ctx.strokeStyle = paper ? '#555' : '#969ca3'
    }
    path([
      [x + dx, y + dy],
      [X + dx, Y + dy],
    ])
    ctx.stroke()
    label(formatLength(length, units), (x + X) / 2 + dx, (y + Y) / 2 + dy, false)
  }
  if (view.dims && !jump && !(custom && view.bounds)) {
    const leftX = cx >= 0 ? 0 : W,
      leftZ = sx >= 0 ? 0 : D
    const frontZ = cx >= 0 ? 0 : D,
      frontX = sx >= 0 ? W : 0
    measure(project(leftX, 0, leftZ), project(leftX, H, leftZ), H, -42, 0)
    measure(project(0, 0, frontZ), project(W, 0, frontZ), W, 0, 34)
    // Separate crowded fractional labels by moving depth to the top rear edge.
    const labelSpan =
      ctx.measureText(formatLength(W, units)).width + ctx.measureText(formatLength(D, units)).width + 32
    const crowded = boundX * scale < labelSpan
    if (crowded) measure(project(W - frontX, H, 0), project(W - frontX, H, D), D, 0, -28)
    else measure(project(frontX, 0, 0), project(frontX, 0, D), D, 0, 34)
  }
  if (custom) {
    // Prefer the center. If another part covers it, look along each axis for a
    // visible point, keeping the tag off dimensions and neighboring tags.
    for (const { id, v, highlight } of tags.sort((a, b) => b.highlight - a.highlight)) {
      ctx.font = '600 11px monospace'
      const half = ctx.measureText(id).width / 2 + 6
      const xy = [0.5, 0.25, 0.75, 0.06, 0.94]
        .flatMap((t) => [v(t, 0.5, 0.5), v(0.5, t, 0.5), v(0.5, 0.5, t)])
        .find(
          ([x, y]) =>
            x > half &&
            x < w - half &&
            y > 10 &&
            y < h - 10 &&
            occupied.every(
              (box) => Math.abs(x - box.x) > half + box.width / 2 + 2 || Math.abs(y - box.y) > 22,
            ) &&
            hit(faces, x, y) === id,
        )
      if (xy) label(id, ...xy, true, highlight)
    }
  }
  return faces
}

export function hit(faces, x, y) {
  return faces.find(({ poly }) => {
    const signs = poly.map(([a, b], i) => {
      const [c, d] = poly[(i + 1) % 4]
      return (x - a) * (d - b) - (y - b) * (c - a)
    })
    return signs.every((n) => n >= 0) || signs.every((n) => n <= 0)
  })?.id
}
