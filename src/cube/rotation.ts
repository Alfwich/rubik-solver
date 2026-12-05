import type { Vec3 } from './geometry'

export type Quaternion = readonly [number, number, number, number]

export function cross([ax, ay, az]: Vec3, [bx, by, bz]: Vec3): Vec3 {
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]
}

export function dot([ax, ay, az]: Vec3, [bx, by, bz]: Vec3) {
  return ax * bx + ay * by + az * bz
}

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

export function rotateVector([x, y, z]: Vec3, rotation: Quaternion): Vec3 {
  const [rx, ry, rz, rw] = rotation
  const [cx, cy, cz] = multiply(multiply(rotation, [x, y, z, 0]), [-rx, -ry, -rz, rw])
  return [cx, cy, cz]
}

export function viewToCube(vector: Vec3, [x, y, z, w]: Quaternion): Vec3 {
  return rotateVector(vector, [-x, -y, -z, w])
}

function viewRotation(yaw: number, pitch: number) {
  return multiply(
    [Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)],
    [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)],
  )
}

export const initialRotation = viewRotation(-34 * Math.PI / 180, 25 * Math.PI / 180)

export function viewFromCorner([x, y, z]: Vec3) {
  return viewRotation(Math.atan2(-x, z), Math.atan2(y, Math.hypot(x, z)))
}

export function rotateInView(rotation: Quaternion, horizontal: number, vertical: number): Quaternion {
  const angle = Math.hypot(horizontal, vertical)
  if (angle === 0) return rotation

  const scale = Math.sin(angle / 2) / angle
  const [x, y, z, w] = multiply([vertical * scale, horizontal * scale, 0, Math.cos(angle / 2)], rotation)
  const length = Math.hypot(x, y, z, w)
  return [x / length, y / length, z / length, w / length]
}
