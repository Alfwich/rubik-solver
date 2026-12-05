import { Box, LoaderCircle } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { solvedStickers } from './cube/geometry'
import { createCubeRenderer, WebGpuUnavailableError } from './cube/renderer'
import type { CubeRenderer } from './cube/renderer'
import { initialRotation, rotateInView } from './cube/rotation'
import { turnElapsed } from './cube/turn'
import type { TurnAnimation } from './cube/turn'
import { useCubePlayback } from './cube/useCubePlayback'
import { SolverRail } from './SolverRail'

type Status = 'loading' | 'ready' | 'unavailable' | 'failed'

const statusLabels: Record<Status, string> = {
  loading: 'Starting WebGPU',
  ready: 'WebGPU active',
  unavailable: 'WebGPU unavailable',
  failed: 'WebGPU interrupted',
}

const dragThreshold = 4

function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rendererRef = useRef<CubeRenderer | null>(null)
  const rotation = useRef(initialRotation)
  const renderState = useRef<{ stickers: Uint8Array; animation: TurnAnimation | null }>({
    stickers: solvedStickers,
    animation: null,
  })
  const requestDraw = useRef<(() => void) | null>(null)
  const pointer = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [dragging, setDragging] = useState(false)
  const playback = useCubePlayback(status === 'ready')
  const { finishTurn, stickers } = playback
  const animation = playback.playback?.animation ?? null

  useLayoutEffect(() => {
    renderState.current = { stickers, animation }
    requestDraw.current?.()
  }, [stickers, animation])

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
        frame = requestAnimationFrame((now) => {
          frame = null
          try {
            const { stickers, animation } = renderState.current
            if (!animation) {
              renderer.draw(rotation.current, stickers)
              return
            }

            const progress = turnElapsed(animation, now) / animation.duration
            const eased = progress * progress * (3 - 2 * progress)
            renderer.draw(rotation.current, stickers, {
              axis: animation.turn.axis,
              angle: animation.turn.angle * eased,
            })

            if (animation.startedAt !== null) {
              if (progress < 1) schedule()
              else finishTurn(animation)
            }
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
        rendererRef.current = null
        renderer.destroy()
      }
      rendererRef.current = renderer
      requestDraw.current = schedule
      observer.observe(canvas)
      window.addEventListener('resize', schedule)
      renderer.draw(rotation.current, renderState.current.stickers)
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
  }, [finishTurn])

  function startDrag(event: PointerEvent<HTMLCanvasElement>) {
    if (status !== 'ready' || event.pointerType !== 'mouse' || event.button !== 0 || pointer.current) return

    event.currentTarget.setPointerCapture(event.pointerId)
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false }
  }

  function drag(event: PointerEvent<HTMLCanvasElement>) {
    const active = pointer.current
    if (active?.id !== event.pointerId) return

    const dx = event.clientX - active.x
    const dy = event.clientY - active.y
    if (!active.dragging) {
      if (Math.hypot(dx, dy) < dragThreshold) return
      active.dragging = true
      setDragging(true)
    }
    const sensitivity = 3.5 / Math.min(event.currentTarget.clientWidth, event.currentTarget.clientHeight)
    rotation.current = rotateInView(rotation.current, dx * sensitivity, dy * sensitivity)
    active.x = event.clientX
    active.y = event.clientY
    requestDraw.current?.()
  }

  function endDrag(event: PointerEvent<HTMLCanvasElement>) {
    if (pointer.current?.id !== event.pointerId) return
    pointer.current = null
    setDragging(false)
  }

  function releasePointer(event: PointerEvent<HTMLCanvasElement>) {
    const active = pointer.current
    if (active?.id !== event.pointerId) return
    endDrag(event)
    if (active.dragging || !playback.canEdit
      || Math.hypot(event.clientX - active.x, event.clientY - active.y) >= dragThreshold) return

    const sticker = rendererRef.current?.pickSticker(event.clientX, event.clientY)
    if (sticker != null) playback.cycleSticker(sticker)
  }

  return (
    <>
      <header className="site-header">
        <div className="header-content">
          <div className="brand"><span className="brand-icon"><Box size={21} strokeWidth={2} aria-hidden="true" /></span>Rubik Solver</div>
          <div className="engine-status" data-status={status} role="status">
            <span className="status-dot" aria-hidden="true" />{statusLabels[status]}
          </div>
        </div>
      </header>

      <main className="workspace">
        <h1 className="page-heading">Rubik’s Cube</h1>

        <div className="workspace-stack">
          <SolverRail controls={playback} ready={status === 'ready'} />

          <section className="viewport" aria-labelledby="viewport-title" data-status={status}>
            <div className="viewport-grid" aria-hidden="true" />
            {status === 'ready' && <div className="cube-shadow" aria-hidden="true" />}
            <canvas
              ref={canvasRef}
              className={dragging ? 'cube-canvas is-dragging' : 'cube-canvas'}
              aria-label="Interactive 3 × 3 Rubik’s Cube"
              aria-describedby={playback.canEdit ? 'sticker-help' : undefined}
              aria-hidden={status !== 'ready'}
              onPointerDown={startDrag}
              onPointerMove={drag}
              onPointerUp={releasePointer}
              onPointerCancel={endDrag}
              onLostPointerCapture={endDrag}
            />
            <h2 className="viewport-label" id="viewport-title"><Box size={17} aria-hidden="true" />3D view</h2>
            {playback.canEdit && <p className="viewport-hint" id="sticker-help">Click a sticker to change its color.</p>}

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
        </div>
      </main>
    </>
  )
}

export default App
