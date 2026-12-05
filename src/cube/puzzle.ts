import type { KPattern } from 'cubing/kpuzzle'
import { faces, solvedStickers, stickerIndex } from './geometry'

// cubing.js uses Reid order for edges and corners and U, L, F, R, B, D for centers.
const orbitLayouts = Object.entries({
  EDGES: ['UF', 'UR', 'UB', 'UL', 'DF', 'DR', 'DB', 'DL', 'FR', 'FL', 'BR', 'BL'],
  CORNERS: ['UFR', 'URB', 'UBL', 'ULF', 'DRF', 'DFL', 'DLB', 'DBR'],
  CENTERS: ['U', 'L', 'F', 'R', 'B', 'D'],
}).map(([name, pieces]) => ({
  name,
  pieces: pieces.map((piece) => {
    const colors = [...piece].map((letter) => faces.findIndex((face) => face.letter === letter))
    const center: [number, number, number] = [0, 0, 0]
    for (const color of colors) {
      const [x, y, z] = faces[color].normal
      center[0] += x
      center[1] += y
      center[2] += z
    }
    return { colors, slots: colors.map((face) => stickerIndex(face, center)) }
  }),
}))

export function getStickerColors(pattern: KPattern) {
  const stickers = new Uint8Array(solvedStickers.length)
  for (const { name, pieces } of orbitLayouts) {
    const orbit = pattern.patternData[name]
    pieces.forEach(({ slots }, position) => {
      const { colors } = pieces[orbit.pieces[position]]
      const orientation = orbit.orientation[position]
      slots.forEach((slot, index) => {
        stickers[slot] = colors[(index + orientation) % colors.length]
      })
    })
  }
  return stickers
}

export interface Scramble {
  pattern: KPattern
  stickers: Uint8Array
}

export interface SolutionFrame {
  move: string | null
  stickers: Uint8Array
}

export async function scrambleCube(): Promise<Scramble> {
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

  return { pattern, stickers: getStickerColors(pattern) }
}

export async function solveCube(scramble: Scramble) {
  const { experimentalSolve3x3x3IgnoringCenters } = await import('cubing/search')
  const solution = await experimentalSolve3x3x3IgnoringCenters(scramble.pattern)
  const frames: SolutionFrame[] = [{ move: null, stickers: scramble.stickers }]
  let pattern = scramble.pattern

  for (const move of solution.experimentalLeafMoves()) {
    pattern = pattern.applyMove(move)
    frames.push({ move: move.toString(), stickers: getStickerColors(pattern) })
  }

  if (frames.length === 1 || !pattern.isIdentical(pattern.kpuzzle.defaultPattern())) {
    throw new Error('The solution did not reach the solved cube.')
  }
  return frames
}
