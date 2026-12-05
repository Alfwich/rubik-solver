export type Vec3 = readonly [number, number, number]

export interface Face {
  letter: string
  color: string
  colorName: string
  normal: Vec3
  right: Vec3
  up: Vec3
}

export const faces: readonly Face[] = [
  { letter: 'U', color: '#F6F6F2', colorName: 'White', normal: [0, 1, 0], right: [1, 0, 0], up: [0, 0, -1] },
  { letter: 'D', color: '#FFCB2E', colorName: 'Yellow', normal: [0, -1, 0], right: [1, 0, 0], up: [0, 0, 1] },
  { letter: 'F', color: '#19BA78', colorName: 'Green', normal: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0] },
  { letter: 'B', color: '#3987F8', colorName: 'Blue', normal: [0, 0, -1], right: [-1, 0, 0], up: [0, 1, 0] },
  { letter: 'L', color: '#FF8735', colorName: 'Orange', normal: [-1, 0, 0], right: [0, 0, 1], up: [0, 1, 0] },
  { letter: 'R', color: '#F24953', colorName: 'Red', normal: [1, 0, 0], right: [0, 0, -1], up: [0, 1, 0] },
]

export const colorCycle: readonly number[] = [0, 5, 4, 1, 2, 3]
export const stickersPerFace = 9

const half = 0.475
const radius = 0.065
const inner = half - radius
const samples = [-half, -half + radius / 2, -inner, inner, half - radius / 2, half]
const grid = [-1, 0, 1]
const plasticMaterial = 0
const coreMaterial = 1

export const firstStickerMaterial = 2
export const solvedStickers = Uint8Array.from(
  { length: faces.length * stickersPerFace }, (_, index) => Math.floor(index / stickersPerFace),
)

export function stickerIndex(faceIndex: number, center: Vec3) {
  const { right, up } = faces[faceIndex]
  const [x, y, z] = center
  const col = 1 + x * right[0] + y * right[1] + z * right[2]
  const row = 1 - (x * up[0] + y * up[1] + z * up[2])
  return faceIndex * stickersPerFace + row * 3 + col
}

function linearColor(hex: string): Vec3 {
  const rgb = Number.parseInt(hex.slice(1), 16)
  function linearize(byte: number) {
    const channel = byte / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  }
  return [linearize(rgb >> 16), linearize((rgb >> 8) & 255), linearize(rgb & 255)]
}

export const stickerPalette = faces.map(({ color }) => [...linearColor(color), 1])

export function buildCubeMaterials() {
  const materials = new Float32Array((firstStickerMaterial + solvedStickers.length) * 4)
  materials.set([...linearColor('#262638'), 0], plasticMaterial * 4)
  materials.set([...linearColor('#151521'), 0], coreMaterial * 4)
  return materials
}

function facePoint(face: Face, x: number, y: number, depth: number): Vec3 {
  const { right, up, normal } = face
  return [
    x * right[0] + y * up[0] + depth * normal[0],
    x * right[1] + y * up[1] + depth * normal[1],
    x * right[2] + y * up[2] + depth * normal[2],
  ]
}

export function stickerCenter(index: number): Vec3 {
  const face = faces[Math.floor(index / stickersPerFace)]
  return facePoint(face, index % 3 - 1, 1 - Math.floor((index % stickersPerFace) / 3), 1)
}

function unit([x, y, z]: Vec3): Vec3 {
  const length = Math.hypot(x, y, z)
  return [x / length, y / length, z / length]
}

interface Vertex {
  position: Vec3
  normal: Vec3
}

function plasticVertex(face: Face, x: number, y: number): Vertex {
  const [px, py, pz] = facePoint(face, x, y, half)
  const clamp = (value: number) => Math.min(inner, Math.max(-inner, value))
  const cx = clamp(px)
  const cy = clamp(py)
  const cz = clamp(pz)
  const normal = unit([px - cx, py - cy, pz - cz])
  return {
    position: [cx + normal[0] * radius, cy + normal[1] * radius, cz + normal[2] * radius],
    normal,
  }
}

function stickerRing(face: Face, size: number, depth: number, slope: number) {
  const cornerRadius = 0.062
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]]

  return corners.flatMap(([x, y], corner) =>
    Array.from({ length: 6 }, (_, step): Vertex => {
      const angle = (corner + step / 5) * Math.PI / 2
      const nx = Math.cos(angle)
      const ny = Math.sin(angle)
      return {
        position: facePoint(face, x * (size - cornerRadius) + nx * cornerRadius,
          y * (size - cornerRadius) + ny * cornerRadius, depth),
        normal: unit(facePoint(face, nx * slope, ny * slope, 1)),
      }
    }),
  )
}

export const floatsPerVertex = 10

export function buildCubeGeometry() {
  const data: number[] = []
  const panels = faces.map((face, faceIndex) => ({
    face,
    faceIndex,
    plastic: samples.map((y) => samples.map((x) => plasticVertex(face, x, y))),
    stickerBase: stickerRing(face, 0.411, 0.476, 1.9),
    stickerTop: stickerRing(face, 0.395, 0.49, 0),
    stickerCenter: { position: facePoint(face, 0, 0, 0.49), normal: face.normal },
  }))

  function addVertex(vertex: Vertex, center: Vec3, material: number) {
    const [x, y, z] = vertex.position
    data.push(x + center[0], y + center[1], z + center[2], ...vertex.normal, material, ...center)
  }

  for (const { face } of panels) {
    // Keep the stationary core inside the sweep of every turning layer.
    const extent = 1
    for (const [x, y] of [[-extent, -extent], [extent, -extent], [extent, extent],
      [-extent, -extent], [extent, extent], [-extent, extent]]) {
      addVertex({ position: facePoint(face, x, y, extent), normal: face.normal }, [0, 0, 0], coreMaterial)
    }
  }

  for (const x of grid) {
    for (const y of grid) {
      for (const z of grid) {
        if (x === 0 && y === 0 && z === 0) continue
        const center: Vec3 = [x, y, z]
        for (const panel of panels) {
          for (let row = 0; row < samples.length - 1; row++) {
            for (let col = 0; col < samples.length - 1; col++) {
              const a = panel.plastic[row][col]
              const b = panel.plastic[row][col + 1]
              const c = panel.plastic[row + 1][col + 1]
              const d = panel.plastic[row + 1][col]
              for (const vertex of [a, b, c, a, c, d]) addVertex(vertex, center, plasticMaterial)
            }
          }

          const [nx, ny, nz] = panel.face.normal
          if (x * nx + y * ny + z * nz !== 1) continue

          const { faceIndex, stickerTop, stickerBase, stickerCenter } = panel
          const material = firstStickerMaterial + stickerIndex(faceIndex, center)
          for (let i = 0; i < stickerTop.length; i++) {
            const next = (i + 1) % stickerTop.length
            const a = stickerBase[i]
            const b = stickerBase[next]
            const c = stickerTop[next]
            const d = stickerTop[i]
            for (const vertex of [a, b, c, a, c, d, stickerCenter, d, c]) {
              addVertex(vertex, center, material)
            }
          }
        }
      }
    }
  }

  return new Float32Array(data)
}
