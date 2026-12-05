import shaderCode from './cube.wgsl?raw'
import { buildCubeGeometry, buildCubeMaterials, firstStickerMaterial, floatsPerVertex, stickerPalette } from './geometry'
import type { Vec3 } from './geometry'
import { getLayerDrags } from './layerDrag'
import type { LayerDrag } from './layerDrag'
import { intersectCube } from './picking'
import { rotateVector, viewToCube } from './rotation'
import type { Quaternion } from './rotation'
import type { LayerPose } from './turn'

export interface CubeRenderer {
  draw: (rotation: Quaternion, stickers: Uint8Array, layer?: LayerPose, highlight?: Vec3) => void
  pick: (clientX: number, clientY: number) => CubePick | null
  destroy: () => void
}

export interface CubePick {
  sticker: number | null
  drags: LayerDrag[]
}

export class WebGpuUnavailableError extends Error {}

const sampleCount = 4
const depthFormat = 'depth24plus'
const stationaryAxis = [0, 0, 0] as const
const cameraDistance = 10

export async function createCubeRenderer(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  onError: (message: string) => void,
): Promise<CubeRenderer> {
  if (!navigator.gpu) throw new WebGpuUnavailableError()

  const adapter = await navigator.gpu.requestAdapter()
  signal.throwIfAborted()
  if (!adapter) throw new WebGpuUnavailableError()

  const device = await adapter.requestDevice()
  try {
    signal.throwIfAborted()
    const format = navigator.gpu.getPreferredCanvasFormat()
    const shader = device.createShaderModule({ label: 'Cube shader', code: shaderCode })
    const pipeline = await device.createRenderPipelineAsync({
      label: 'Cube rendering pipeline',
      layout: 'auto',
      vertex: {
        module: shader,
        entryPoint: 'vertexMain',
        buffers: [{
          arrayStride: floatsPerVertex * Float32Array.BYTES_PER_ELEMENT,
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x3' },
            { shaderLocation: 1, offset: 12, format: 'float32x3' },
            { shaderLocation: 2, offset: 24, format: 'float32' },
            { shaderLocation: 3, offset: 28, format: 'float32x3' },
          ],
        }],
      },
      fragment: { module: shader, entryPoint: 'fragmentMain', targets: [{ format }] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: depthFormat, depthWriteEnabled: true, depthCompare: 'less' },
      multisample: { count: sampleCount },
    })
    signal.throwIfAborted()

    const geometry = buildCubeGeometry()
    const vertexCount = geometry.length / floatsPerVertex
    const vertices = device.createBuffer({
      label: 'Cube vertices',
      size: geometry.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    })
    device.queue.writeBuffer(vertices, 0, geometry)

    const uniforms = new Float32Array(20)
    uniforms[11] = cameraDistance
    const viewBuffer = device.createBuffer({
      label: 'Cube orientation and projection',
      size: uniforms.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    const materials = buildCubeMaterials()
    const materialBuffer = device.createBuffer({
      label: 'Cube materials and sticker colors',
      size: materials.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    const binding = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: viewBuffer } },
        { binding: 1, resource: { buffer: materialBuffer } },
      ],
    })

    const context = canvas.getContext('webgpu')
    if (!context) throw new WebGpuUnavailableError()
    context.configure({ device, format, alphaMode: 'premultiplied' })

    let targets: { color: GPUTexture; depth: GPUTexture } | undefined
    let drawnStickers: Uint8Array | undefined
    let drawnLayer: LayerPose | undefined
    let destroyed = false

    void device.lost.then((info) => {
      if (!destroyed) onError(info.message)
    })
    device.addEventListener('uncapturederror', (event) => {
      if (!destroyed) onError(event.error.message)
    })

    function destroyTargets() {
      targets?.color.destroy()
      targets?.depth.destroy()
    }

    return {
      draw(rotation, stickers, layer, highlight) {
        if (destroyed || !canvas.clientWidth || !canvas.clientHeight) return

        const maxSize = device.limits.maxTextureDimension2D
        const pixelRatio = Math.min(window.devicePixelRatio, 2,
          maxSize / Math.max(canvas.clientWidth, canvas.clientHeight))
        const width = Math.max(1, Math.round(canvas.clientWidth * pixelRatio))
        const height = Math.max(1, Math.round(canvas.clientHeight * pixelRatio))
        if (!targets || canvas.width !== width || canvas.height !== height) {
          destroyTargets()
          canvas.width = width
          canvas.height = height
          const target = { size: [width, height], usage: GPUTextureUsage.RENDER_ATTACHMENT, sampleCount }
          targets = {
            color: device.createTexture({ ...target, format }),
            depth: device.createTexture({ ...target, format: depthFormat }),
          }
        }

        const aspect = width / height
        const focalLength = 3.15 * Math.min(aspect, 1)
        uniforms.set(rotation)
        uniforms[4] = focalLength / aspect
        uniforms[5] = focalLength
        uniforms[6] = Math.cos(layer?.angle ?? 0)
        uniforms[7] = Math.sin(layer?.angle ?? 0)
        uniforms.set(layer?.axis ?? stationaryAxis, 8)
        uniforms[12] = layer?.layer ?? 1
        uniforms.set(highlight ?? stationaryAxis, 16)
        drawnLayer = layer
        device.queue.writeBuffer(viewBuffer, 0, uniforms)

        if (drawnStickers !== stickers) {
          stickers.forEach((color, index) => materials.set(stickerPalette[color], (firstStickerMaterial + index) * 4))
          device.queue.writeBuffer(materialBuffer, 0, materials)
          drawnStickers = stickers
        }

        const encoder = device.createCommandEncoder()
        const pass = encoder.beginRenderPass({
          colorAttachments: [{
            view: targets.color.createView(),
            resolveTarget: context.getCurrentTexture().createView(),
            loadOp: 'clear',
            storeOp: 'discard',
            clearValue: [0, 0, 0, 0],
          }],
          depthStencilAttachment: {
            view: targets.depth.createView(),
            depthLoadOp: 'clear',
            depthStoreOp: 'discard',
            depthClearValue: 1,
          },
        })
        pass.setPipeline(pipeline)
        pass.setBindGroup(0, binding)
        pass.setVertexBuffer(0, vertices)
        pass.draw(vertexCount)
        pass.end()
        device.queue.submit([encoder.finish()])
      },
      pick(clientX, clientY) {
        const { left, top, width, height } = canvas.getBoundingClientRect()
        const x = (clientX - left) / width
        const y = (clientY - top) / height
        if (destroyed || !width || !height || x < 0 || x > 1 || y < 0 || y > 1) return null

        const rotation: Quaternion = [uniforms[0], uniforms[1], uniforms[2], uniforms[3]]
        const origin = viewToCube([0, 0, cameraDistance], rotation)
        const direction = viewToCube([(2 * x - 1) / uniforms[4], (1 - 2 * y) / uniforms[5], -1], rotation)
        const hit = intersectCube(geometry, origin, direction, drawnLayer)
        if (!hit) return null
        if (drawnLayer) return { sticker: null, drags: [] }

        function project(point: Vec3): [number, number] {
          const [vx, vy, vz] = rotateVector(point, rotation)
          const depth = cameraDistance - vz
          return [vx * uniforms[4] * width / (2 * depth), -vy * uniforms[5] * height / (2 * depth)]
        }

        return { sticker: hit.sticker, drags: getLayerDrags(hit, project) }
      },
      destroy() {
        if (destroyed) return
        destroyed = true
        destroyTargets()
        context.unconfigure()
        device.destroy()
      },
    }
  } catch (error) {
    device.destroy()
    throw error
  }
}
