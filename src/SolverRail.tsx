import { Check, LoaderCircle, Pause, Play, RotateCcw, Shuffle, SkipBack, SkipForward } from 'lucide-react'
import type { CSSProperties } from 'react'
import { colorCycle, faces, stickersPerFace } from './cube/geometry'
import type { useCubePlayback } from './cube/useCubePlayback'
import { turnNotation } from './cube/turn'

interface SolverRailProps {
  controls: ReturnType<typeof useCubePlayback>
  ready: boolean
}

export function SolverRail({ controls, ready }: SolverRailProps) {
  const { edited, validation, canSolve, playback, pending, error, startScramble, startSolve, step, seek, togglePlayback } = controls
  const moveCount = playback ? playback.frames.length - 1 : 0
  const complete = playback?.index === moveCount
  const move = playback?.frames[playback.index].move
  const animation = playback?.animation
  const turning = !!animation && animation.startedAt !== null
  const running = playback?.playing || turning
  const solved = validation.status === 'solved' && !animation
  const moveLabel = move ? turnNotation(move) : 'Start'
  const canStep = ready && !pending
  const stateLabel = pending === 'scramble' ? 'Scrambling…'
    : pending === 'solve' ? 'Finding solution…'
    : validation.status === 'invalid' ? 'Invalid cube'
    : solved ? 'Solved'
    : playback?.playing ? 'Playing'
    : turning ? 'Turning'
    : playback ? 'Paused'
    : edited ? 'Ready to solve' : 'Scrambled'

  return (
    <section className="solver-rail" aria-labelledby="solver-title">
      <div className="solver-toolbar">
        <div className="solver-heading">
          <h2 id="solver-title">Solver</h2>
          <span className="puzzle-status" data-solved={solved && !pending} data-invalid={validation.status === 'invalid' && !pending} role="status">
            {pending ? <LoaderCircle className="spinner" size={13} aria-hidden="true" />
              : solved ? <Check size={13} aria-hidden="true" /> : null}
            {stateLabel}
          </span>
        </div>

        {edited && (
          <div className="sticker-validation">
            <ul className="sticker-counts" aria-label="Sticker counts">
              {colorCycle.map((color) => {
                const { colorName, color: swatch } = faces[color]
                const count = validation.counts[color]
                return (
                  <li key={color} data-off-count={count !== stickersPerFace}>
                    <span className="sticker-swatch" role="img" aria-label={colorName} style={{ backgroundColor: swatch }} />
                    <span>{count}/{stickersPerFace}</span>
                  </li>
                )
              })}
            </ul>
            {validation.status === 'invalid' && <p className="validation-message">{validation.reason}</p>}
          </div>
        )}

        <div className="solver-actions">
          <button className="action-button" type="button" onClick={startScramble} disabled={!ready || pending === 'scramble'}>
            <Shuffle size={16} aria-hidden="true" />Scramble
          </button>
          <button className="action-button primary-button" type="button" onClick={startSolve} disabled={!canSolve}>
            <Play size={15} aria-hidden="true" />Solve
          </button>
        </div>
      </div>

      {playback && (
        <div className="solution-playback">
          <div>
            <div className="solution-progress" aria-live={running ? 'off' : 'polite'}>
              <span>Move <strong>{playback.index}</strong> of {moveCount}</span>
              <span className="move-label">{animation ? `Turn ${turnNotation(animation.turn)}` : moveLabel}</span>
            </div>
            <input
              className="solution-timeline"
              type="range"
              min={0}
              max={moveCount}
              step={1}
              value={playback.index}
              aria-label="Solution timeline"
              aria-valuetext={`Move ${playback.index} of ${moveCount}, ${complete ? 'solved' : move ? moveLabel : 'scrambled'}`}
              style={{ '--timeline-position': `${playback.index / moveCount * 100}%` } as CSSProperties}
              disabled={!canStep}
              onPointerDown={(event) => {
                if (event.button === 0) seek(playback.index)
              }}
              onChange={(event) => seek(event.currentTarget.valueAsNumber)}
            />
          </div>
          <div className="playback-actions">
            <button className="action-button step-button" type="button" onClick={() => step(-1)} disabled={!canStep || playback.index === 0}>
              <SkipBack size={15} aria-hidden="true" />Previous
            </button>
            <button className="action-button toggle-button" type="button" onClick={togglePlayback} disabled={!canStep}>
              {running ? <><Pause size={15} aria-hidden="true" />Pause</>
                : complete && !animation ? <><RotateCcw size={14} aria-hidden="true" />Replay</>
                : <><Play size={15} aria-hidden="true" />Play</>}
            </button>
            <button className="action-button step-button" type="button" onClick={() => step(1)} disabled={!canStep || complete}>
              Next<SkipForward size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {error && <p className="solver-error" role="alert">{error}</p>}
    </section>
  )
}
