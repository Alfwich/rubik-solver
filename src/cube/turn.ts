import { faces, stickerCenter, stickerIndex, stickersPerFace } from './geometry'
import type { Vec3 } from './geometry'
import { cross, dot } from './rotation'

export interface LayerPose {
  axis: Vec3
  angle: number
  layer?: 0 | 1
}

export interface FaceTurn extends LayerPose {
  face: string
}

export interface TurnAnimation {
  turn: FaceTurn
  targetIndex: number
  duration: number
  elapsed: number
  startedAt: number | null
}

export interface TurnSettlement {
  target: LayerPose
  fromAngle: number
  startedAt: number
  duration: number
  stickers: Uint8Array | null
}

export function easeTurn(progress: number) {
  return progress * progress * (3 - 2 * progress)
}

export function turnElapsed(animation: TurnAnimation, now: number) {
  const runningTime = animation.startedAt === null ? 0 : Math.max(0, now - animation.startedAt)
  return Math.min(animation.elapsed + runningTime, animation.duration)
}

export function turnNotation({ face, angle }: FaceTurn) {
  if (Math.abs(angle) === Math.PI) return `${face}2`
  return angle > 0 ? `${face}′` : face
}

export function rotateAroundAxis(vector: Vec3, axis: Vec3, cosine: number, sine: number): Vec3 {
  const tangent = cross(axis, vector)
  const axial = dot(axis, vector) * (1 - cosine)
  return [
    vector[0] * cosine + tangent[0] * sine + axis[0] * axial,
    vector[1] * cosine + tangent[1] * sine + axis[1] * axial,
    vector[2] * cosine + tangent[2] * sine + axis[2] * axial,
  ]
}

export function turnStickers(stickers: Uint8Array, { axis, angle, layer = 1 }: LayerPose) {
  const next = stickers.slice()
  const sine = Math.sign(angle)

  stickers.forEach((color, index) => {
    const center = stickerCenter(index)
    if (dot(center, axis) !== layer) return

    const face = faces[Math.floor(index / stickersPerFace)]
    const normal = rotateAroundAxis(face.normal, axis, 0, sine)
    const nextFace = faces.findIndex((candidate) => dot(candidate.normal, normal) === 1)
    next[stickerIndex(nextFace, rotateAroundAxis(center, axis, 0, sine))] = color
  })

  return next
}
