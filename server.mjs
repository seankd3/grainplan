import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'

const assets = new Set([
  'index.html',
  'app.mjs',
  'boards.mjs',
  'cedar.mjs',
  'packing.mjs',
  'workshop.mjs',
  'drawing.mjs',
  'commands.mjs',
  'model.mjs',
  'style.css',
  'assets/icon.svg',
])
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
export const server = createServer(async (req, res) => {
  const file = req.url.split('?')[0].slice(1) || 'index.html'
  if (!assets.has(file)) return res.writeHead(404).end()
  try {
    const content = await readFile(new URL(file, import.meta.url))
    res.writeHead(200, {
      'Content-Type': types[extname(file)],
      'Cache-Control': 'no-store',
      'Content-Security-Policy':
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
    })
    res.end(content)
  } catch {
    res.writeHead(500).end()
  }
})
if (import.meta.main) {
  server.listen(Number(process.env.PORT ?? 4173), '127.0.0.1', () => {
    console.log('Grainplan running at http://127.0.0.1:' + server.address().port)
  })
}
