import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assemblyBounds, dragDelta, home } from '../drawing.mjs'

const canvas = { clientWidth: 800, clientHeight: 600 }
const plan = { version: 2 }
const parts = [
  { x: -330, y: 85, z: -75, dx: 540, dy: 15, dz: 150 },
  { x: -300, y: -30, z: -10, dx: 15, dy: 115, dz: 180 },
]
const bounds = assemblyBounds(parts)
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' vs ' + expected)

test('the complete frame spans both sides of the assembly origin', () => {
  assert.equal(assemblyBounds([]), null)
  assert.deepEqual(bounds, { x: -330, y: -30, z: -75, dx: 540, dy: 130, dz: 245 })
})

test('dragging holds the starting frame across zoom, orbit and changes in extents', () => {
  for (const yaw of [0, home.yaw, 2.3, -0.4]) {
    const view = { ...home, yaw, zoom: 1.4, bounds }
    const sx = Math.sin(yaw),
      cx = Math.cos(yaw),
      sy = Math.sin(view.pitch),
      cy = Math.cos(view.pitch)
    const span = bounds.dx * Math.abs(cx) + bounds.dz * Math.abs(sx)
    const height = bounds.dy * cy + sy * (bounds.dx * Math.abs(sx) + bounds.dz * Math.abs(cx))
    const scale =
      Math.min((canvas.clientWidth - 132) / span, (canvas.clientHeight - 100) / height) * view.zoom
    for (const plane of ['xy', 'xz']) {
      const delta = dragDelta(canvas, plan, { parts }, view, 75, -38, plane)
      close((cx * delta.x + sx * delta.z) * scale, 75)
      close((sy * (sx * delta.x - cx * delta.z) - cy * delta.y) * scale, -38)
      assert.equal(plane === 'xy' ? delta.z : delta.y, 0)
      assert.deepEqual(dragDelta(canvas, plan, { parts: parts.slice(0, 1) }, view, 75, -38, plane), delta)
    }
  }
})

test('edge-on drag ignores motion along hidden axes', () => {
  const floor = dragDelta(canvas, plan, { parts }, { ...home, pitch: 0 }, 0, 10, 'xz')
  close(floor.x, 0)
  close(floor.z, 0)
  const front = dragDelta(canvas, plan, { parts }, { ...home, yaw: Math.PI / 2 }, 25, -10, 'xy')
  assert.equal(front.x, 0)
  assert.ok(front.y > 0 && Number.isFinite(front.y))
  const top = dragDelta(canvas, plan, { parts }, { ...home, pitch: Math.PI / 2 }, 10, 0, 'xy')
  assert.equal(top.y, 0)
})
