import { Box, LoaderCircle } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { solvedStickers } from './cube/geometry'
import type { Vec3 } from './cube/geometry'
import { chooseLayerDrag, dragLayer } from './cube/layerDrag'
import type { LayerDrag } from './cube/layerDrag'
import { createCubeRenderer, WebGpuUnavailableError } from './cube/renderer'
import type { CubePick, CubeRenderer } from './cube/renderer'
import { initialRotation, rotateInView, viewFromCorner } from './cube/rotation'
import type { Quaternion } from './cube/rotation'
import { easeTurn, turnElapsed } from './cube/turn'
import type { LayerPose, TurnAnimation, TurnSettlement } from './cube/turn'
import { useCubePlayback } from './cube/useCubePlayback'
import { SolverRail } from './SolverRail'

type Status = 'loading' | 'ready' | 'unavailable' | 'failed'

const statusLabels: Record<Status, string> = {
  loading: 'Starting WebGPU',
  ready: 'WebGPU active',
  unavailable: 'WebGPU unavailable',
  failed: 'WebGPU interrupted',
}

const dragThreshold = 6

interface CubePointer {
  id: number
  x: number
  y: number
  hit: CubePick | null
  layer?: LayerDrag
  dragging: boolean
}

function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rendererRef = useRef<CubeRenderer | null>(null)
  const rotation = useRef(initialRotation)
  const prePreviewView = useRef<Quaternion | null>(null)
  const renderState = useRef<{
    stickers: Uint8Array; animation: TurnAnimation | null; settlement: TurnSettlement | null
    highlight?: Vec3
  }>({
    stickers: solvedStickers,
    animation: null,
    settlement: null,
  })
  const dragPose = useRef<LayerPose | null>(null)
  const requestDraw = useRef<(() => void) | null>(null)
  const pointer = useRef<CubePointer | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [dragging, setDragging] = useState(false)
  const playback = useCubePlayback(status === 'ready')
  const { canEdit, finishTurn, finishSettlement, settlement, stickers, cornerRepair } = playback
  const animation = playback.playback?.animation ?? null

  useLayoutEffect(() => {
    const previewStickers = cornerRepair?.frames[0].stickers ?? stickers
    if (cornerRepair && !prePreviewView.current) {
      prePreviewView.current = rotation.current
      rotation.current = viewFromCorner(cornerRepair.center)
    } else if (!cornerRepair && prePreviewView.current) {
      if (renderState.current.stickers !== stickers) rotation.current = prePreviewView.current
      prePreviewView.current = null
    }

    if (!canEdit || renderState.current.stickers !== previewStickers) {
      dragPose.current = null
      if (pointer.current?.hit) {
        pointer.current = null
        setDragging(false)
      }
    }
    renderState.current = { stickers: previewStickers, animation, settlement, highlight: cornerRepair?.center }
    requestDraw.current?.()
  }, [canEdit, stickers, animation, settlement, cornerRepair])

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
      dragPose.current = null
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
            const { stickers, animation, settlement, highlight } = renderState.current
            if (settlement) {
              const progress = Math.min(1, Math.max(0, (now - settlement.startedAt) / settlement.duration))
              const { fromAngle, target } = settlement
              renderer.draw(rotation.current, stickers, {
                ...target,
                angle: fromAngle + (target.angle - fromAngle) * easeTurn(progress),
              })
              if (progress < 1) schedule()
              else finishSettlement(settlement)
              return
            }

            if (!animation) {
              renderer.draw(rotation.current, stickers, dragPose.current ?? undefined, highlight)
              return
            }

            const progress = turnElapsed(animation, now) / animation.duration
            renderer.draw(rotation.current, stickers, {
              axis: animation.turn.axis,
              angle: animation.turn.angle * easeTurn(progress),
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
  }, [finishSettlement, finishTurn])

  function startDrag(event: PointerEvent<HTMLCanvasElement>) {
    if (status !== 'ready' || event.pointerType !== 'mouse' || event.button !== 0 || pointer.current) return

    event.currentTarget.setPointerCapture(event.pointerId)
    pointer.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      hit: rendererRef.current?.pick(event.clientX, event.clientY) ?? null,
      dragging: false,
    }
  }

  function drag(event: PointerEvent<HTMLCanvasElement>) {
    const active = pointer.current
    if (active?.id !== event.pointerId) return

    const dx = event.clientX - active.x
    const dy = event.clientY - active.y
    if (!active.dragging) {
      if (Math.hypot(dx, dy) < dragThreshold) return
      active.dragging = true
      if (active.hit && canEdit) active.layer = chooseLayerDrag(active.hit.drags, dx, dy)
      setDragging(true)
    }

    if (active.hit) {
      if (canEdit && active.layer) {
        dragPose.current = dragLayer(active.layer, dx, dy)
        requestDraw.current?.()
      }
      return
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
    if (dragPose.current) {
      dragPose.current = null
      requestDraw.current?.()
    }
    setDragging(false)
  }

  function releasePointer(event: PointerEvent<HTMLCanvasElement>) {
    const active = pointer.current
    if (active?.id !== event.pointerId) return
    const pose = dragPose.current
    endDrag(event)
    if (!canEdit) return
    if (active.dragging) {
      if (pose) playback.settleLayer(pose)
      return
    }
    if (Math.hypot(event.clientX - active.x, event.clientY - active.y) >= dragThreshold) return

    const sticker = active.hit?.sticker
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
              aria-describedby={status === 'ready' ? 'cube-help' : undefined}
              aria-hidden={status !== 'ready'}
              onPointerDown={startDrag}
              onPointerMove={drag}
              onPointerUp={releasePointer}
              onPointerCancel={endDrag}
              onLostPointerCapture={endDrag}
            />
            <h2 className="viewport-label" id="viewport-title"><Box size={17} aria-hidden="true" />3D view</h2>
            {status === 'ready' && (
              <p className="viewport-hint" id="cube-help">
                {cornerRepair ? 'Preview only. The purple outline marks the corner to twist. '
                  : canEdit && 'Click a sticker to recolor. Drag a row or column to twist. '}
                Drag the background to rotate the view.
              </p>
            )}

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
