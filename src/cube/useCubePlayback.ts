import { useCallback, useEffect, useMemo, useState } from 'react'
import { colorCycle, solvedStickers } from './geometry'
import { scrambleCube, solveCube, validateStickers } from './puzzle'
import type { SolutionFrame } from './puzzle'
import { turnElapsed } from './turn'
import type { TurnAnimation } from './turn'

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
  pending: 'scramble' | 'solve' | null
  error: string | null
}

const initialSession: Session = { stickers: solvedStickers, edited: false, playback: null, pending: null, error: null }
const betweenTurnsMs = 140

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
  const { edited, playback, pending, error } = session
  const stickers = playback?.frames[playback.index].stickers ?? session.stickers
  const validation = useMemo(() => validateStickers(stickers), [stickers])
  const canEdit = ready && !pending && !playback?.playing && !playback?.animation
  const canSolve = ready && !pending && !playback && validation.status === 'solvable'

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

  async function startScramble() {
    if (!ready || pending === 'scramble') return

    setSession((current) => ({
      ...current,
      error: null,
      pending: 'scramble',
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
      const active = current.playback
      if (!ready || current.pending || active?.playing || active?.animation) return current

      const nextStickers = (active?.frames[active.index].stickers ?? current.stickers).slice()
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

  function seek(index: number) {
    setSession((current) => {
      const active = current.playback
      if (!ready || !active || current.pending) return current
      if (index === active.index && !active.playing && !active.animation) return current
      return { ...current, playback: { ...active, index, animation: null, playing: false } }
    })
  }

  function step(direction: -1 | 1) {
    const now = performance.now()
    setSession((current) => {
      const active = current.playback
      if (!ready || !active || current.pending) return current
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
      if (!ready || !active || current.pending) return current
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
    stickers, edited, validation, canEdit, canSolve, playback, pending, error,
    startScramble, cycleSticker, startSolve, step, seek, togglePlayback, finishTurn,
  }
}
