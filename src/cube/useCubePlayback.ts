import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { colorCycle, solvedStickers } from './geometry'
import { findCornerTwist, scrambleCube, solveCube, validateStickers } from './puzzle'
import type { CornerRepair, SolutionFrame } from './puzzle'
import { turnElapsed, turnStickers } from './turn'
import type { LayerPose, TurnAnimation, TurnSettlement } from './turn'

interface Playback {
  frames: SolutionFrame[]
  index: number
  playing: boolean
  animation: TurnAnimation | null
}

interface Session {
  stickers: Uint8Array
  edited: boolean
  playback: Playback | null
  settlement: TurnSettlement | null
  pending: 'scramble' | 'solve' | 'corner' | null
  cornerRepair: CornerRepair | null
  checkedCorners: number
  error: string | null
}

const initialSession: Session = {
  stickers: solvedStickers, edited: false, playback: null, settlement: null, pending: null,
  cornerRepair: null, checkedCorners: 0, error: null,
}
const betweenTurnsMs = 140

function displayedStickers({ playback, stickers }: Session) {
  return playback?.frames[playback.index].stickers ?? stickers
}

function canManipulate({ pending, playback, settlement, cornerRepair }: Session) {
  return !pending && !settlement && !cornerRepair && !playback?.playing && !playback?.animation
}

function startTurn(playback: Playback, targetIndex: number, now: number): TurnAnimation | null {
  const forward = targetIndex > playback.index
  const move = playback.frames[Math.max(playback.index, targetIndex)].move
  if (!move) return null

  return {
    turn: forward ? move : { ...move, angle: -move.angle },
    targetIndex,
    duration: Math.abs(move.angle) === Math.PI ? 580 : 430,
    elapsed: 0,
    startedAt: now,
  }
}

export function useCubePlayback(ready: boolean) {
  const [session, setSession] = useState(initialSession)
  const cornerRequest = useRef<AbortController | null>(null)
  const { edited, playback, settlement, pending, cornerRepair, checkedCorners, error } = session
  const stickers = displayedStickers(session)
  const validation = useMemo(() => validateStickers(stickers), [stickers])
  const canEdit = ready && canManipulate(session)
  const canSolve = canEdit && !playback && validation.status === 'solvable'
  const cornerCorrection = validation.status === 'invalid' ? validation.cornerCorrection : undefined
  const canFindCorner = canEdit && !playback && cornerCorrection !== undefined

  useEffect(() => () => cornerRequest.current?.abort(), [])

  useEffect(() => {
    if (!ready || !playback?.playing || playback.animation) return

    const timer = window.setTimeout(() => {
      const animation = startTurn(playback, playback.index + 1, performance.now())
      setSession((current) => {
        if (current.playback !== playback) return current
        return { ...current, playback: { ...playback, animation, playing: animation !== null } }
      })
    }, betweenTurnsMs)

    return () => window.clearTimeout(timer)
  }, [playback, ready])

  const finishTurn = useCallback((animation: TurnAnimation) => {
    setSession((current) => {
      const active = current.playback
      if (active?.animation !== animation) return current

      const index = animation.targetIndex
      return {
        ...current,
        playback: { ...active, index, animation: null, playing: active.playing && index < active.frames.length - 1 },
      }
    })
  }, [])

  const finishSettlement = useCallback((settlement: TurnSettlement) => {
    setSession((current) => {
      if (current.settlement !== settlement) return current
      if (!settlement.stickers) return { ...current, settlement: null }
      return { ...initialSession, stickers: settlement.stickers, edited: current.edited }
    })
  }, [])

  function settleLayer(pose: LayerPose) {
    if (!ready || pose.angle === 0) return
    const startedAt = performance.now()
    const angle = Math.abs(pose.angle) >= Math.PI / 4 ? Math.sign(pose.angle) * Math.PI / 2 : 0
    setSession((current) => {
      if (!canManipulate(current)) return current
      const target = { ...pose, angle }
      const stickers = angle === 0 ? null : turnStickers(displayedStickers(current), target)
      return {
        ...current,
        settlement: {
          target, stickers, startedAt, fromAngle: pose.angle,
          duration: 100 + 120 * Math.abs(angle - pose.angle) / (Math.PI / 2),
        },
      }
    })
  }

  async function startScramble() {
    if (!ready || pending === 'scramble') return
    abandonCornerSearch()

    setSession((current) => ({
      ...current,
      error: null,
      pending: 'scramble',
      cornerRepair: null,
      checkedCorners: 0,
      settlement: null,
      playback: current.playback && { ...current.playback, animation: null, playing: false },
    }))
    try {
      const scrambledStickers = await scrambleCube()
      setSession({ ...initialSession, stickers: scrambledStickers })
    } catch (detail) {
      console.error('Cube scramble failed:', detail)
      setSession((current) => ({ ...current, pending: null, error: 'Could not scramble the cube. Try again.' }))
    }
  }

  function cycleSticker(index: number) {
    setSession((current) => {
      if (!ready || !canManipulate(current)) return current

      const nextStickers = displayedStickers(current).slice()
      const color = colorCycle.indexOf(nextStickers[index])
      nextStickers[index] = colorCycle[(color + 1) % colorCycle.length]
      return { ...initialSession, stickers: nextStickers, edited: true }
    })
  }

  async function startSolve() {
    if (!canSolve || validation.status !== 'solvable') return

    setSession((current) => ({ ...current, error: null, pending: 'solve' }))
    try {
      const frames = await solveCube(stickers, validation)
      setSession((current) => current.pending === 'solve' && current.stickers === stickers
        ? { ...current, playback: { frames, index: 0, playing: true, animation: null }, pending: null }
        : current)
    } catch (detail) {
      setSession((current) => current.pending === 'solve' && current.stickers === stickers
        ? { ...current, pending: null, error: 'Could not solve the cube. Try again.' }
        : current)
      console.error('Cube solve failed:', detail)
    }
  }

  function abandonCornerSearch() {
    cornerRequest.current?.abort()
    cornerRequest.current = null
  }

  async function startCornerSearch() {
    if (!canFindCorner || cornerCorrection === undefined || cornerRequest.current) return

    const controller = new AbortController()
    cornerRequest.current = controller
    setSession((current) => ({ ...current, pending: 'corner', checkedCorners: 0, error: null }))

    function isCurrent(current: Session) {
      return !controller.signal.aborted && current.pending === 'corner' && current.stickers === stickers
    }

    try {
      const repair = await findCornerTwist(stickers, cornerCorrection, controller.signal, (checked) => {
        setSession((current) => isCurrent(current) ? { ...current, checkedCorners: checked } : current)
      })
      setSession((current) => isCurrent(current) ? { ...current, pending: null, cornerRepair: repair } : current)
    } catch (detail) {
      if (controller.signal.aborted) return
      console.error('Corner twist search failed:', detail)
      setSession((current) => isCurrent(current)
        ? { ...current, pending: null, error: 'Could not compare the corner twists. Try again.' }
        : current)
    } finally {
      if (cornerRequest.current === controller) cornerRequest.current = null
    }
  }

  function cancelCornerTwist() {
    abandonCornerSearch()
    setSession((current) => current.pending === 'corner' || current.cornerRepair
      ? { ...current, pending: null, cornerRepair: null, checkedCorners: 0 }
      : current)
  }

  function applyCornerTwist() {
    setSession((current) => {
      if (!ready || !current.cornerRepair) return current
      const { frames } = current.cornerRepair
      return {
        ...initialSession,
        stickers: frames[0].stickers,
        edited: current.edited,
        playback: frames.length > 1 ? { frames, index: 0, playing: false, animation: null } : null,
      }
    })
  }

  function seek(index: number) {
    setSession((current) => {
      const active = current.playback
      if (!ready || !active || current.pending || current.settlement) return current
      if (index === active.index && !active.playing && !active.animation) return current
      return { ...current, playback: { ...active, index, animation: null, playing: false } }
    })
  }

  function step(direction: -1 | 1) {
    const now = performance.now()
    setSession((current) => {
      const active = current.playback
      if (!ready || !active || current.pending || current.settlement) return current
      const targetIndex = active.index + direction
      if (targetIndex < 0 || targetIndex >= active.frames.length) return current

      const existing = active.animation
      const animation = existing?.targetIndex === targetIndex
        ? { ...existing, startedAt: existing.startedAt ?? now }
        : startTurn(active, targetIndex, now)
      return { ...current, playback: { ...active, animation, playing: false } }
    })
  }

  function togglePlayback() {
    const now = performance.now()
    setSession((current) => {
      const active = current.playback
      if (!ready || !active || current.pending || current.settlement) return current
      const animation = active.animation
      if (animation) {
        const resume = animation.startedAt === null
        return {
          ...current,
          playback: {
            ...active,
            playing: resume,
            animation: { ...animation, startedAt: resume ? now : null, elapsed: turnElapsed(animation, now) },
          },
        }
      }
      const index = active.index === active.frames.length - 1 ? 0 : active.index
      return { ...current, playback: { ...active, index, playing: !active.playing } }
    })
  }

  return {
    stickers, edited, validation, canEdit, canSolve, playback, settlement, pending, error, cornerRepair, checkedCorners,
    canFindCorner, startCornerSearch, cancelCornerTwist, applyCornerTwist,
    startScramble, cycleSticker, startSolve, step, seek, togglePlayback, finishTurn, settleLayer, finishSettlement,
  }
}
