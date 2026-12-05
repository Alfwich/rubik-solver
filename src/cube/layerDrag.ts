import type { Vec3 } from './geometry'
import type { CubeHit } from './picking'
import { cross, dot } from './rotation'
import type { LayerPose } from './turn'

export interface LayerDrag {
  axis: Vec3
  layer: 0 | 1
  direction: [number, number]
  pixelsPerRadian: number
}

export function getLayerDrags({ point, center, face }: CubeHit, project: (point: Vec3) => [number, number]) {
  const drags: LayerDrag[] = []
  if (!face) return drags

  const [x, y] = project(point)
  for (const tangent of [face.right, face.up]) {
    const depth = dot(tangent, center)
    const axis: Vec3 = depth < 0 ? [-tangent[0], -tangent[1], -tangent[2]] : tangent
    // Project the tangent of a positive turn at the point under the mouse.
    const [vx, vy, vz] = cross(axis, point)
    const [nextX, nextY] = project([point[0] + vx * 0.01, point[1] + vy * 0.01, point[2] + vz * 0.01])
    const dx = nextX - x
    const dy = nextY - y
    const motion = Math.hypot(dx, dy)
    if (motion < 0.01) continue

    drags.push({
      axis,
      layer: depth === 0 ? 0 : 1,
      direction: [dx / motion, dy / motion],
      pixelsPerRadian: Math.max(36, motion * 70),
    })
  }
  return drags
}

function alongDrag({ direction: [x, y] }: LayerDrag, dx: number, dy: number) {
  return dx * x + dy * y
}

export function chooseLayerDrag(drags: LayerDrag[], dx: number, dy: number) {
  let chosen: LayerDrag | undefined
  let alignment = 0
  for (const drag of drags) {
    const score = Math.abs(alongDrag(drag, dx, dy))
    if (score > alignment) {
      chosen = drag
      alignment = score
    }
  }
  return chosen
}

export function dragLayer(drag: LayerDrag, dx: number, dy: number): LayerPose {
  const angle = alongDrag(drag, dx, dy) / drag.pixelsPerRadian
  return { axis: drag.axis, layer: drag.layer, angle: Math.min(Math.PI / 2, Math.max(-Math.PI / 2, angle)) }
}
