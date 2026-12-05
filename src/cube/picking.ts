import { firstStickerMaterial, floatsPerVertex } from './geometry'
import type { Vec3 } from './geometry'

function cross([ax, ay, az]: Vec3, [bx, by, bz]: Vec3): Vec3 {
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]
}

function dot([ax, ay, az]: Vec3, [bx, by, bz]: Vec3) {
  return ax * bx + ay * by + az * bz
}

export function intersectSticker(vertices: Float32Array, origin: Vec3, direction: Vec3) {
  let closest = Infinity
  let material = 0

  for (let a = 0; a < vertices.length; a += 3 * floatsPerVertex) {
    const b = a + floatsPerVertex
    const c = b + floatsPerVertex
    const [ax, ay, az] = [vertices[a], vertices[a + 1], vertices[a + 2]]
    const edge1: Vec3 = [vertices[b] - ax, vertices[b + 1] - ay, vertices[b + 2] - az]
    const edge2: Vec3 = [vertices[c] - ax, vertices[c + 1] - ay, vertices[c + 2] - az]
    const normalTest = cross(direction, edge2)
    const determinant = dot(edge1, normalTest)
    if (determinant <= 1e-7) continue

    const offset: Vec3 = [origin[0] - ax, origin[1] - ay, origin[2] - az]
    const u = dot(offset, normalTest) / determinant
    if (u < 0 || u > 1) continue
    const edgeTest = cross(offset, edge1)
    const v = dot(direction, edgeTest) / determinant
    if (v < 0 || u + v > 1) continue
    const distance = dot(edge2, edgeTest) / determinant
    if (distance >= 0 && distance < closest) {
      closest = distance
      // A nearer plastic triangle can occlude a sticker behind it.
      material = vertices[a + 6]
    }
  }

  return material >= firstStickerMaterial ? material - firstStickerMaterial : null
}
