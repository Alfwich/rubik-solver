import { useEffect, useState } from 'react'
import { solvedStickers } from './geometry'
import { scrambleCube, solveCube } from './puzzle'
import type { Scramble, SolutionFrame } from './puzzle'

interface Playback {
  frames: SolutionFrame[]
  index: number
  playing: boolean
}

interface Session {
  scramble: Scramble | null
  playback: Playback | null
  pending: 'scramble' | 'solve' | null
  error: string | null
}

const initialSession: Session = { scramble: null, playback: null, pending: null, error: null }
const moveDelayMs = 550

export function useCubePlayback(ready: boolean) {
  const [session, setSession] = useState(initialSession)
  const { scramble, playback, pending, error } = session
  const stickers = playback?.frames[playback.index].stickers ?? scramble?.stickers ?? solvedStickers

  useEffect(() => {
    if (!ready || !playback?.playing) return

    const timer = window.setTimeout(() => {
      setSession((current) => {
        if (current.playback !== playback) return current
        const index = playback.index + 1
        return { ...current, playback: { ...playback, index, playing: index < playback.frames.length - 1 } }
      })
    }, moveDelayMs)

    return () => window.clearTimeout(timer)
  }, [playback, ready])

  async function startScramble() {
    if (!ready || pending === 'scramble') return

    setSession((current) => ({
      ...current,
      error: null,
      pending: 'scramble',
      playback: current.playback && { ...current.playback, playing: false },
    }))
    try {
      const next = await scrambleCube()
      setSession({ ...initialSession, scramble: next })
    } catch (detail) {
      console.error('Cube scramble failed:', detail)
      setSession((current) => ({ ...current, pending: null, error: 'Could not scramble the cube. Try again.' }))
    }
  }

  async function startSolve() {
    if (!ready || !scramble || playback || pending) return

    setSession((current) => ({ ...current, error: null, pending: 'solve' }))
    try {
      const frames = await solveCube(scramble)
      setSession((current) => current.pending === 'solve' && current.scramble === scramble
        ? { ...current, playback: { frames, index: 0, playing: true }, pending: null }
        : current)
    } catch (detail) {
      setSession((current) => current.pending === 'solve' && current.scramble === scramble
        ? { ...current, pending: null, error: 'Could not solve the cube. Try again.' }
        : current)
      console.error('Cube solve failed:', detail)
    }
  }

  function step(direction: -1 | 1) {
    setSession((current) => {
      const active = current.playback
      if (!ready || !active || current.pending) return current
      const index = Math.min(active.frames.length - 1, Math.max(0, active.index + direction))
      return { ...current, playback: { ...active, index, playing: false } }
    })
  }

  function togglePlayback() {
    setSession((current) => {
      const active = current.playback
      if (!ready || !active || current.pending) return current
      const index = active.index === active.frames.length - 1 ? 0 : active.index
      return { ...current, playback: { ...active, index, playing: !active.playing } }
    })
  }

  return { stickers, scramble, playback, pending, error, startScramble, startSolve, step, togglePlayback }
}
