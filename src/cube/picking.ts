import { faces, firstStickerMaterial, floatsPerVertex, stickersPerFace } from './geometry'
import type { Face, Vec3 } from './geometry'
import { cross, dot } from './rotation'
import { rotateAroundAxis } from './turn'
import type { LayerPose } from './turn'

export interface CubeHit {
  sticker: number | null
  center: Vec3
  point: Vec3
  face: Face | undefined
}

function outwardFace(center: Vec3, normal: Vec3) {
  let closest: Face | undefined
  let alignment = -Infinity
  for (const face of faces) {
    if (dot(center, face.normal) !== 1) continue
    const score = dot(normal, face.normal)
    if (score > alignment) {
      closest = face
      alignment = score
    }
  }
  return closest
}

export function intersectCube(vertices: Float32Array, origin: Vec3, direction: Vec3, layer?: LayerPose) {
  let closest = Infinity
  let hit: CubeHit | null = null
  const cosine = Math.cos(layer?.angle ?? 0)
  const sine = -Math.sin(layer?.angle ?? 0)
  // Transform the ray once for the turning layer, keeping distances comparable.
  const layerOrigin = layer ? rotateAroundAxis(origin, layer.axis, cosine, sine) : origin
  const layerDirection = layer ? rotateAroundAxis(direction, layer.axis, cosine, sine) : direction

  for (let a = 0; a < vertices.length; a += 3 * floatsPerVertex) {
    const b = a + floatsPerVertex
    const c = b + floatsPerVertex
    const [ax, ay, az] = [vertices[a], vertices[a + 1], vertices[a + 2]]
    const center: Vec3 = [vertices[a + 7], vertices[a + 8], vertices[a + 9]]
    const turning = layer && dot(center, center) > 0 && dot(center, layer.axis) === (layer.layer ?? 1)
    const rayOrigin = turning ? layerOrigin : origin
    const rayDirection = turning ? layerDirection : direction
    const edge1: Vec3 = [vertices[b] - ax, vertices[b + 1] - ay, vertices[b + 2] - az]
    const edge2: Vec3 = [vertices[c] - ax, vertices[c + 1] - ay, vertices[c + 2] - az]
    const normalTest = cross(rayDirection, edge2)
    const determinant = dot(edge1, normalTest)
    if (determinant <= 1e-7) continue

    const offset: Vec3 = [rayOrigin[0] - ax, rayOrigin[1] - ay, rayOrigin[2] - az]
    const u = dot(offset, normalTest) / determinant
    if (u < 0 || u > 1) continue
    const edgeTest = cross(offset, edge1)
    const v = dot(rayDirection, edgeTest) / determinant
    if (v < 0 || u + v > 1) continue
    const distance = dot(edge2, edgeTest) / determinant
    if (distance >= 0 && distance < closest) {
      closest = distance
      const material = vertices[a + 6]
      const sticker = material >= firstStickerMaterial ? material - firstStickerMaterial : null
      hit = {
        sticker,
        center,
        point: [rayOrigin[0] + distance * rayDirection[0], rayOrigin[1] + distance * rayDirection[1],
          rayOrigin[2] + distance * rayDirection[2]],
        face: sticker === null ? outwardFace(center, cross(edge1, edge2)) : faces[Math.floor(sticker / stickersPerFace)],
      }
    }
  }

  return hit
}
