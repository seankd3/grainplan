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
  const { width: W, height: H, depth: D, units } = plan
  const { yaw, pitch, zoom, explode, selected } = view
  const sx = Math.sin(yaw),
    cx = Math.cos(yaw),
    sy = Math.sin(pitch),
    cy = Math.cos(pitch)
  const jump = explode ? Math.min(W, H) * 0.19 : 0
  const boundX = (W + 2 * jump) * Math.abs(cx) + D * Math.abs(sx)
  const boundY = (H + 2 * jump) * cy + ((W + 2 * jump) * Math.abs(sx) + D * Math.abs(cx)) * sy
  const scale = Math.max(0.0001, Math.min((w - 132) / boundX, (h - 100) / boundY)) * zoom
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
    ctx.fillRect((-W * scale) / 2, -D * scale * 0.48, W * scale, D * scale)
    ctx.restore()
  }

  const faces = [],
    tags = []
  // From above, the outer side closer to the eye always occludes the
  // horizontal pieces. The far side lies behind every horizontal piece.
  const [far, near] = sx >= 0 ? result.parts : [result.parts[1], result.parts[0]]
  const ordered = [far, ...result.parts.slice(2).sort((a, b) => a.y - b.y), near]
  for (const p of ordered) {
    const side = p.id.startsWith('A')
    const highlight = selected === p.id[0]
    const x = p.x + (side ? (p === result.parts[0] ? -jump : jump) : 0)
    const y = p.y + (p.id === 'B1' ? jump : p.id === 'B2' ? -jump : 0)
    const z = p.z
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

  function label(text, x, y, tag, highlight = false) {
    ctx.font = (tag ? '600 11px' : '500 13px') + ' monospace'
    const width = ctx.measureText(text).width + 12
    x = Math.max(width / 2 + 1, Math.min(w - width / 2 - 1, x))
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
  if (view.labels || selected) {
    for (const { id, xy, highlight } of tags) if (view.labels || highlight) label(id, ...xy, true, highlight)
  }
  function measure(from, to, length, dx, dy) {
    const [x, y] = from,
      [X, Y] = to
    if (Math.hypot(X - x, Y - y) < 12) return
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
  if (view.dims && !explode) {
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
  return faces.reverse()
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
