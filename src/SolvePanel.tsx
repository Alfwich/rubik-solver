import { Check, LoaderCircle, Pause, Play, RotateCcw, Shuffle, SkipBack, SkipForward } from 'lucide-react'
import type { useCubePlayback } from './cube/useCubePlayback'

interface SolvePanelProps {
  controls: ReturnType<typeof useCubePlayback>
  ready: boolean
}

export function SolvePanel({ controls, ready }: SolvePanelProps) {
  const { scramble, playback, pending, error, startScramble, startSolve, step, togglePlayback } = controls
  const moveCount = playback ? playback.frames.length - 1 : 0
  const complete = playback?.index === moveCount
  const solved = !scramble || complete
  const canStep = ready && !pending
  const stateLabel = pending === 'scramble' ? 'Scrambling…'
    : pending === 'solve' ? 'Finding solution…'
    : solved ? 'Solved'
    : playback?.playing ? 'Playing'
    : playback ? 'Paused'
    : 'Scrambled'

  return (
    <section className="panel solver-panel" aria-labelledby="solver-title">
      <div className="solver-heading">
        <h2 id="solver-title">Solver</h2>
        <span className="puzzle-status" data-solved={solved && !pending} role="status">
          {pending ? <LoaderCircle className="spinner" size={13} aria-hidden="true" />
            : solved ? <Check size={13} aria-hidden="true" /> : null}
          {stateLabel}
        </span>
      </div>

      <div className="solver-actions">
        <button className="action-button" type="button" onClick={startScramble} disabled={!ready || pending === 'scramble'}>
          <Shuffle size={16} aria-hidden="true" />Scramble
        </button>
        <button className="action-button primary-button" type="button" onClick={startSolve} disabled={!ready || !scramble || !!playback || !!pending}>
          <Play size={15} aria-hidden="true" />Solve
        </button>
      </div>

      {playback && (
        <div className="solution-playback">
          <div className="solution-progress" aria-live={playback.playing ? 'off' : 'polite'}>
            <span>Move <strong>{playback.index}</strong> of {moveCount}</span>
            <span className="move-label">{playback.frames[playback.index].move?.replace("'", '′') ?? 'Start'}</span>
          </div>
          <progress value={playback.index} max={moveCount} aria-label="Solution progress" />
          <div className="playback-actions">
            <button className="action-button step-button" type="button" onClick={() => step(-1)} disabled={!canStep || playback.index === 0}>
              <SkipBack size={15} aria-hidden="true" />Previous
            </button>
            <button className="action-button toggle-button" type="button" onClick={togglePlayback} disabled={!canStep}>
              {playback.playing ? <><Pause size={15} aria-hidden="true" />Pause</>
                : complete ? <><RotateCcw size={14} aria-hidden="true" />Replay</>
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
