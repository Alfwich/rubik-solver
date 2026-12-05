import type { KPattern, KPatternOrbitData } from 'cubing/kpuzzle'
import { faces, solvedStickers, stickerIndex, stickersPerFace } from './geometry'
import type { Vec3 } from './geometry'
import type { FaceTurn } from './turn'

// cubing.js uses Reid order for edges and corners and U, L, F, R, B, D for centers.
const pieceNames = {
  EDGES: ['UF', 'UR', 'UB', 'UL', 'DF', 'DR', 'DB', 'DL', 'FR', 'FL', 'BR', 'BL'],
  CORNERS: ['UFR', 'URB', 'UBL', 'ULF', 'DRF', 'DFL', 'DLB', 'DBR'],
  CENTERS: ['U', 'L', 'F', 'R', 'B', 'D'],
}

function createOrbitLayout(pieces: string[]) {
  return pieces.map((piece) => {
    const colors = [...piece].map((letter) => faces.findIndex((face) => face.letter === letter))
    const center: [number, number, number] = [0, 0, 0]
    for (const color of colors) {
      const [x, y, z] = faces[color].normal
      center[0] += x
      center[1] += y
      center[2] += z
    }
    return { center, colors, slots: colors.map((face) => stickerIndex(face, center)) }
  })
}

const orbitLayouts = {
  EDGES: createOrbitLayout(pieceNames.EDGES),
  CORNERS: createOrbitLayout(pieceNames.CORNERS),
  CENTERS: createOrbitLayout(pieceNames.CENTERS),
}

export function getStickerColors(pattern: KPattern, centerColors?: number[]) {
  const stickers = new Uint8Array(solvedStickers.length)
  for (const [name, pieces] of Object.entries(orbitLayouts)) {
    const orbit = pattern.patternData[name]
    pieces.forEach(({ slots }, position) => {
      const { colors } = pieces[orbit.pieces[position]]
      const orientation = orbit.orientation[position]
      slots.forEach((slot, index) => {
        const color = colors[(index + orientation) % colors.length]
        stickers[slot] = centerColors?.[color] ?? color
      })
    })
  }
  return stickers
}

interface SolvableCube {
  status: 'solvable'
  counts: number[]
  centerColors: number[]
  orbits: { EDGES: KPatternOrbitData; CORNERS: KPatternOrbitData }
}

type CubeValidation = SolvableCube
  | { status: 'solved'; counts: number[] }
  | { status: 'invalid'; counts: number[]; reason: string; cornerCorrection?: -1 | 1 }

function readOrbit(layout: ReturnType<typeof createOrbitLayout>, stickers: Uint8Array): KPatternOrbitData | null {
  const pieces: number[] = []
  const orientation: number[] = []
  for (const { slots } of layout) {
    const colors = slots.map((slot) => stickers[slot])
    const piece = layout.findIndex(({ colors: candidate }) => {
      const offset = candidate.indexOf(colors[0])
      return offset >= 0 && colors.every((color, index) => color === candidate[(index + offset) % colors.length])
    })
    if (piece < 0 || pieces.includes(piece)) return null
    pieces.push(piece)
    orientation.push(layout[piece].colors.indexOf(colors[0]))
  }
  return { pieces, orientation }
}

function permutationParity(pieces: number[]) {
  let parity = 0
  for (let i = 1; i < pieces.length; i++) {
    for (let j = 0; j < i; j++) {
      if (pieces[j] > pieces[i]) parity ^= 1
    }
  }
  return parity
}

export function validateStickers(stickers: Uint8Array): CubeValidation {
  const counts = faces.map(() => 0)
  for (const color of stickers) counts[color]++
  if (counts.some((count) => count !== stickersPerFace)) {
    return { status: 'invalid', counts, reason: 'Each color needs exactly 9 stickers.' }
  }

  // The center stickers define the color that belongs on each solved face.
  const centerColors = faces.map((face, index) => stickers[stickerIndex(index, face.normal)])
  if (new Set(centerColors).size !== faces.length) {
    return { status: 'invalid', counts, reason: 'Use a different color for each center sticker.' }
  }
  const normalized = stickers.map((color) => centerColors.indexOf(color))
  if (normalized.every((color, index) => color === solvedStickers[index])) {
    return { status: 'solved', counts }
  }

  const EDGES = readOrbit(orbitLayouts.EDGES, normalized)
  const CORNERS = readOrbit(orbitLayouts.CORNERS, normalized)
  if (!EDGES || !CORNERS) {
    return { status: 'invalid', counts, reason: 'Check the color combinations on the edge and corner pieces.' }
  }

  const edgeFlips = EDGES.orientation.reduce((sum, value) => sum + value, 0)
  if (edgeFlips % 2 || permutationParity(EDGES.pieces) !== permutationParity(CORNERS.pieces)) {
    return { status: 'invalid', counts, reason: 'This arrangement cannot be reached with legal cube turns.' }
  }
  const cornerTwist = CORNERS.orientation.reduce((sum, value) => sum + value, 0) % 3
  if (cornerTwist !== 0) {
    return {
      status: 'invalid', counts, reason: 'A corner twist can make this cube solvable.',
      cornerCorrection: cornerTwist === 1 ? -1 : 1,
    }
  }
  return { status: 'solvable', counts, centerColors, orbits: { EDGES, CORNERS } }
}

export interface SolutionFrame {
  move: FaceTurn | null
  stickers: Uint8Array
}

export interface CornerRepair {
  corner: string
  center: Vec3
  direction: 'clockwise' | 'counterclockwise'
  destinations: { color: number; from: string; to: string }[]
  frames: SolutionFrame[]
}

export const cornerCount = orbitLayouts.CORNERS.length

export async function findCornerTwist(
  stickers: Uint8Array, correction: -1 | 1, signal: AbortSignal, onProgress: (checked: number) => void,
): Promise<CornerRepair> {
  let best: CornerRepair | undefined

  for (const [index, { center, slots, colors }] of orbitLayouts.CORNERS.entries()) {
    signal.throwIfAborted()
    const corrected = stickers.slice()
    const destinations = slots.map((from, slotIndex) => {
      // The Reid corner slots run counterclockwise around the outward corner axis.
      const target = (slotIndex - correction + slots.length) % slots.length
      const color = stickers[from]
      corrected[slots[target]] = color
      return { color, from: faces[colors[slotIndex]].letter, to: faces[colors[target]].letter }
    })
    const validation = validateStickers(corrected)
    if (validation.status === 'invalid') throw new Error('A candidate corner correction was still invalid.')

    const frames = validation.status === 'solved'
      ? [{ move: null, stickers: corrected }]
      : await solveCube(corrected, validation)
    signal.throwIfAborted()

    if (!best || frames.length < best.frames.length) {
      best = {
        corner: pieceNames.CORNERS[index], center, frames, destinations,
        direction: correction === 1 ? 'clockwise' : 'counterclockwise',
      }
    }
    onProgress(index + 1)
  }

  if (!best) throw new Error('No corner correction found.')
  return best
}

export async function scrambleCube() {
  const { cube3x3x3 } = await import('cubing/puzzles')
  const solved = (await cube3x3x3.kpuzzle()).defaultPattern()
  const suffixes = ['', "'", '2']
  let pattern: KPattern

  do {
    let previousFace = ''
    const moves = Array.from({ length: 20 }, () => {
      const choices = faces.filter(({ letter }) => letter !== previousFace)
      const { letter } = choices[Math.floor(Math.random() * choices.length)]
      previousFace = letter
      return letter + suffixes[Math.floor(Math.random() * suffixes.length)]
    })
    pattern = solved.applyAlg(moves.join(' '))
  } while (pattern.isIdentical(solved))

  return getStickerColors(pattern)
}

export async function solveCube(stickers: Uint8Array, validation: SolvableCube) {
  const [{ KPattern }, { cube3x3x3 }, { experimentalSolve3x3x3IgnoringCenters }] = await Promise.all([
    import('cubing/kpuzzle'), import('cubing/puzzles'), import('cubing/search'),
  ])
  const kpuzzle = await cube3x3x3.kpuzzle()
  const solved = kpuzzle.defaultPattern()
  let pattern = new KPattern(kpuzzle, { ...solved.patternData, ...validation.orbits })
  const solution = await experimentalSolve3x3x3IgnoringCenters(pattern)
  const frames: SolutionFrame[] = [{ move: null, stickers }]

  for (const move of solution.experimentalLeafMoves()) {
    const faceName = move.quantum.toString()
    const face = faces.find(({ letter }) => letter === faceName)
    if (!face || ![1, 2].includes(Math.abs(move.amount))) {
      throw new Error(`Unsupported face turn: ${move}`)
    }

    pattern = pattern.applyMove(move)
    // Cube notation measures clockwise from outside the face, opposite to the right-hand rule.
    frames.push({
      move: { face: face.letter, axis: face.normal, angle: -move.amount * Math.PI / 2 },
      stickers: getStickerColors(pattern, validation.centerColors),
    })
  }

  if (frames.length === 1 || !pattern.isIdentical(solved)) {
    throw new Error('The solution did not reach the solved cube.')
  }
  return frames
}
