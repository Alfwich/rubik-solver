import type { Vec3 } from './geometry'

export interface LayerPose {
  axis: Vec3
  angle: number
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

export function turnElapsed(animation: TurnAnimation, now: number) {
  const runningTime = animation.startedAt === null ? 0 : Math.max(0, now - animation.startedAt)
  return Math.min(animation.elapsed + runningTime, animation.duration)
}

export function turnNotation({ face, angle }: FaceTurn) {
  if (Math.abs(angle) === Math.PI) return `${face}2`
  return angle > 0 ? `${face}′` : face
}
