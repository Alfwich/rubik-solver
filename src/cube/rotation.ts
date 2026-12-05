import type { Vec3 } from './geometry'

export type Quaternion = readonly [number, number, number, number]

function multiply(a: Quaternion, b: Quaternion): Quaternion {
  const [ax, ay, az, aw] = a
  const [bx, by, bz, bw] = b
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ]
}

export function viewToCube([x, y, z]: Vec3, rotation: Quaternion): Vec3 {
  const [rx, ry, rz, rw] = rotation
  const [cx, cy, cz] = multiply(multiply([-rx, -ry, -rz, rw], [x, y, z, 0]), rotation)
  return [cx, cy, cz]
}

const yaw = -34 * Math.PI / 180
const pitch = 25 * Math.PI / 180
export const initialRotation = multiply(
  [Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)],
  [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)],
)

export function rotateInView(rotation: Quaternion, horizontal: number, vertical: number): Quaternion {
  const angle = Math.hypot(horizontal, vertical)
  if (angle === 0) return rotation

  const scale = Math.sin(angle / 2) / angle
  const [x, y, z, w] = multiply([vertical * scale, horizontal * scale, 0, Math.cos(angle / 2)], rotation)
  const length = Math.hypot(x, y, z, w)
  return [x / length, y / length, z / length, w / length]
}
