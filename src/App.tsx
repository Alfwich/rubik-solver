import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Box, Keyboard, LoaderCircle, Mouse, RotateCcw } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { faces, solvedStickers } from './cube/geometry'
import { createCubeRenderer, WebGpuUnavailableError } from './cube/renderer'
import { initialRotation, rotateInView } from './cube/rotation'
import { useCubePlayback } from './cube/useCubePlayback'
import { SolvePanel } from './SolvePanel'

type Status = 'loading' | 'ready' | 'unavailable' | 'failed'

const statusLabels: Record<Status, string> = {
  loading: 'Starting WebGPU',
  ready: 'WebGPU active',
  unavailable: 'WebGPU unavailable',
  failed: 'WebGPU interrupted',
}

const keyboardRotation: Record<string, readonly [number, number]> = {
  ArrowLeft: [-0.12, 0],
  ArrowRight: [0.12, 0],
  ArrowUp: [0, -0.12],
  ArrowDown: [0, 0.12],
}

function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rotation = useRef(initialRotation)
  const stickers = useRef<Uint8Array>(solvedStickers)
  const requestDraw = useRef<(() => void) | null>(null)
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [dragging, setDragging] = useState(false)
  const playback = useCubePlayback(status === 'ready')

  useLayoutEffect(() => {
    stickers.current = playback.stickers
    requestDraw.current?.()
  }, [playback.stickers])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const lifetime = new AbortController()
    let stopDrawing: (() => void) | undefined

    function handleError(detail: unknown) {
      if (lifetime.signal.aborted) return
      console.error('Cube rendering failed:', detail)
      stopDrawing?.()
      pointer.current = null
      setDragging(false)
      setStatus('failed')
    }

    void createCubeRenderer(canvas, lifetime.signal, handleError).then((renderer) => {
      if (lifetime.signal.aborted) {
        renderer.destroy()
        return
      }

      let frame: number | null = null
      const schedule = () => {
        if (frame !== null) return
        frame = requestAnimationFrame(() => {
          frame = null
          try {
            renderer.draw(rotation.current, stickers.current)
          } catch (error) {
            handleError(error)
          }
        })
      }

      const observer = new ResizeObserver(schedule)
      stopDrawing = () => {
        stopDrawing = undefined
        if (frame !== null) cancelAnimationFrame(frame)
        observer.disconnect()
        window.removeEventListener('resize', schedule)
        requestDraw.current = null
        renderer.destroy()
      }
      requestDraw.current = schedule
      observer.observe(canvas)
      window.addEventListener('resize', schedule)
      renderer.draw(rotation.current, stickers.current)
      setStatus('ready')
    }).catch((error: unknown) => {
      if (lifetime.signal.aborted) return
      if (error instanceof WebGpuUnavailableError) setStatus('unavailable')
      else handleError(error)
    })

    return () => {
      lifetime.abort()
      stopDrawing?.()
    }
  }, [])

  function rotate(horizontal: number, vertical: number) {
    rotation.current = rotateInView(rotation.current, horizontal, vertical)
    requestDraw.current?.()
  }

  function resetView() {
    rotation.current = initialRotation
    requestDraw.current?.()
  }

  function startDrag(event: PointerEvent<HTMLCanvasElement>) {
    if (status !== 'ready' || event.button !== 0 || pointer.current) return

    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
    setDragging(true)
  }

  function drag(event: PointerEvent<HTMLCanvasElement>) {
    const active = pointer.current
    if (active?.id !== event.pointerId) return

    const sensitivity = 3.5 / Math.min(event.currentTarget.clientWidth, event.currentTarget.clientHeight)
    rotate((event.clientX - active.x) * sensitivity, (event.clientY - active.y) * sensitivity)
    active.x = event.clientX
    active.y = event.clientY
  }

  function endDrag(event: PointerEvent<HTMLCanvasElement>) {
    if (pointer.current?.id !== event.pointerId) return
    pointer.current = null
    setDragging(false)
  }

  function handleKey(event: KeyboardEvent<HTMLCanvasElement>) {
    const delta = keyboardRotation[event.key]
    if (status !== 'ready' || !delta) return
    event.preventDefault()
    rotate(...delta)
  }

  return (
    <>
      <header className="site-header">
        <div className="header-content">
          <div className="brand"><span className="brand-icon"><Box size={21} strokeWidth={2} /></span>Cube Lab</div>
          <div className="engine-status" data-status={status} role="status">
            <span className="status-dot" aria-hidden="true" />{statusLabels[status]}
          </div>
        </div>
      </header>

      <main className="workspace">
        <div className="page-heading">
          <h1>Rubik’s Cube</h1>
          <p>Scramble the 3 × 3 cube and follow the solution one move at a time.</p>
        </div>

        <div className="workspace-grid">
          <section className="viewport" aria-labelledby="viewport-title" data-status={status}>
            <div className="viewport-grid" aria-hidden="true" />
            {status === 'ready' && <div className="cube-shadow" aria-hidden="true" />}
            <canvas
              ref={canvasRef}
              className={dragging ? 'cube-canvas is-dragging' : 'cube-canvas'}
              tabIndex={status === 'ready' ? 0 : -1}
              aria-label="Interactive 3 × 3 Rubik’s Cube"
              aria-describedby="rotation-help keyboard-label keyboard-help"
              aria-keyshortcuts="ArrowLeft ArrowUp ArrowDown ArrowRight"
              aria-hidden={status !== 'ready'}
              onPointerDown={startDrag}
              onPointerMove={drag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onLostPointerCapture={endDrag}
              onKeyDown={handleKey}
            />
            <h2 className="viewport-label" id="viewport-title"><Box size={17} aria-hidden="true" />3D view</h2>

            {status !== 'ready' && (
              <div className="viewport-message">
                {status === 'loading' ? (
                  <><LoaderCircle className="spinner" size={26} aria-hidden="true" /><p>Loading 3D view…</p></>
                ) : (
                  <>
                    <span className="message-icon"><Box size={25} aria-hidden="true" /></span>
                    <h3>{status === 'unavailable' ? 'WebGPU is unavailable' : 'The 3D view stopped'}</h3>
                    <p>{status === 'unavailable'
                      ? 'Open this page in a browser and on a device that support WebGPU.'
                      : 'Reload the page to restart the renderer.'}</p>
                  </>
                )}
              </div>
            )}
          </section>

          <aside className="sidebar" aria-label="Solver, view controls, and face colors">
            <SolvePanel controls={playback} ready={status === 'ready'} />

            <section className="panel" aria-labelledby="controls-title">
              <h2 id="controls-title">Controls</h2>
              <div className="control-row">
                <span className="control-icon"><Mouse size={18} aria-hidden="true" /></span>
                <div>
                  <h3>Drag to rotate</h3>
                  <p id="rotation-help">Click and drag, or swipe.</p>
                </div>
              </div>
              <div className="control-row">
                <span className="control-icon"><Keyboard size={18} aria-hidden="true" /></span>
                <div>
                  <h3 id="keyboard-label">Arrow keys</h3>
                  <p id="keyboard-help">Focus the cube first. <span className="key-group" aria-hidden="true">
                    <kbd><ArrowLeft size={12} /></kbd>
                    <kbd><ArrowUp size={12} /></kbd>
                    <kbd><ArrowDown size={12} /></kbd>
                    <kbd><ArrowRight size={12} /></kbd>
                  </span></p>
                </div>
              </div>
              <button className="reset-button" type="button" onClick={resetView} disabled={status !== 'ready'}>
                <RotateCcw size={16} aria-hidden="true" />Reset view
              </button>
            </section>

            <section className="panel" aria-labelledby="colors-title">
              <h2 id="colors-title">Face colors</h2>
              <ul className="face-list">
                {faces.map(({ letter, name, color, colorName }) => (
                  <li key={letter}>
                    <span className="face-swatch" style={{ backgroundColor: color }} role="img" aria-label={colorName} />
                    <span className="face-name">{name}</span>
                    <span className="face-letter">{letter}</span>
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      </main>
    </>
  )
}

export default App
