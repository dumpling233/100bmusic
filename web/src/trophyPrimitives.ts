/**
 * Zero-dependency procedural 3D sculpting geometry toolkit & shared museum pedestal.
 * Produces strictly outward-wound (right-handed CCW), watertight, multi-material
 * triangle meshes compatible with WebGL 1 Uint16Array indexed draws.
 */

export const MAT_METAL = 0
export const MAT_OBSIDIAN = 1
export const MAT_CHROME = 2
export const MAT_CRYSTAL = 3
export const MAT_VINYL = 4
export const MAT_ACCENT = 5

export type TrophyMatId =
  | typeof MAT_METAL
  | typeof MAT_OBSIDIAN
  | typeof MAT_CHROME
  | typeof MAT_CRYSTAL
  | typeof MAT_VINYL
  | typeof MAT_ACCENT

/** 0 = main static 3D trophy sculpture, 2 = Tier 3/4 primary orbital ring, 3 = Tier 4 secondary orbital ring */
export type TrophyPartId = 0 | 2 | 3

export type Vec3 = readonly [number, number, number]

export type TrophyMeshData = {
  positions: Float32Array<ArrayBuffer>
  normals: Float32Array<ArrayBuffer>
  uvs: Float32Array<ArrayBuffer>
  mats: Float32Array<ArrayBuffer>
  parts: Float32Array<ArrayBuffer>
  indices: Uint16Array<ArrayBuffer>
}

/**
 * Local-to-world affine transform applied in order:
 * `scale -> rotateX -> rotateZ -> rotateY -> translate`.
 * Negative scale parity (e.g. `scale: [-1, 1, 1]` mirroring) automatically flips
 * triangle winding and preserves outward normals.
 */
export type MatTransform = {
  translate?: Vec3
  rotateX?: number
  rotateY?: number
  rotateZ?: number
  scale?: number | Vec3
}

export type LatheOpts = {
  flat?: boolean
  rxScale?: number
  rzScale?: number
  angleOffset?: number
  scallopAmp?: number
  scallopFreq?: number
  capTop?: boolean
  capBottom?: boolean
  /** Reverse normals & winding explicitly (note: profiles going top-to-bottom naturally face inward). */
  invert?: boolean
  part?: TrophyPartId
  transform?: MatTransform
}

export type SweepTubeOpts = {
  capStart?: boolean
  capEnd?: boolean
  flat?: boolean
  twist?: number
  closed?: boolean
  rxScale?: number
  rzScale?: number
  scallopAmp?: number
  scallopFreq?: number
  upHint?: Vec3
  invert?: boolean
  part?: TrophyPartId
  transform?: MatTransform
}

export type BladeOpts = {
  /** Preferred initial direction for the blade's broad width axis. */
  widthAxis?: Vec3
  /** Total twist (radians) along the spine from start to tip. */
  twist?: number
  /** Defaults to true for crisp faceted diamond leaf/wing ridges. */
  flat?: boolean
  part?: TrophyPartId
  transform?: MatTransform
}

export type CylinderOpts = {
  flat?: boolean
  part?: TrophyPartId
  transform?: MatTransform
}

export type CrystalOpts = {
  angleOffset?: number
  part?: TrophyPartId
  /** Applied in crystal-local space around `center`, then translated by `center + transform.translate`. */
  transform?: MatTransform
}

export type BoxOpts = {
  part?: TrophyPartId
  transform?: MatTransform
}

export type SphereOpts = {
  flat?: boolean
  part?: TrophyPartId
  transform?: MatTransform
}

// --- Zero-Dependency 3D Vector & Curve Utilities ---

export function vAdd(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

export function vSub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

export function vScale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s]
}

export function vDot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

export function vCross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
}

export function vLen(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2])
}

export function vNorm(a: Vec3): Vec3 {
  const len = Math.hypot(a[0], a[1], a[2])
  if (len < 1e-12) return [0, 1, 0]
  return [a[0] / len, a[1] / len, a[2] / len]
}

export function vLerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ]
}

export function sampleCubicBezier(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, steps: number): Vec3[] {
  const count = Math.max(1, Math.floor(steps))
  const out: Vec3[] = []
  for (let i = 0; i <= count; i++) {
    const t = i / count
    const u = 1 - t
    const b0 = u * u * u
    const b1 = 3 * u * u * t
    const b2 = 3 * u * t * t
    const b3 = t * t * t
    out.push([
      b0 * p0[0] + b1 * p1[0] + b2 * p2[0] + b3 * p3[0],
      b0 * p0[1] + b1 * p1[1] + b2 * p2[1] + b3 * p3[1],
      b0 * p0[2] + b1 * p1[2] + b2 * p2[2] + b3 * p3[2],
    ])
  }
  return out
}

export function sampleCatmullRom(
  pts: ReadonlyArray<Vec3>,
  segsPerSpan: number,
  closed = false,
): Vec3[] {
  const n = pts.length
  if (n < 2) return pts.slice()
  const steps = Math.max(1, Math.floor(segsPerSpan))
  const out: Vec3[] = []
  const spans = closed ? n : n - 1
  const get = (idx: number): Vec3 => {
    if (closed) return pts[((idx % n) + n) % n]
    return pts[Math.max(0, Math.min(n - 1, idx))]
  }
  for (let s = 0; s < spans; s++) {
    const p0 = get(s - 1)
    const p1 = get(s)
    const p2 = get(s + 1)
    const p3 = get(s + 2)
    const endK = s === spans - 1 && !closed ? steps : steps - 1
    for (let k = 0; k <= endK; k++) {
      const t = k / steps
      const t2 = t * t
      const t3 = t2 * t
      const evalAxis = (c: 0 | 1 | 2) =>
        0.5 *
        (2 * p1[c] +
          (-p0[c] + p2[c]) * t +
          (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 +
          (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)
      out.push([evalAxis(0), evalAxis(1), evalAxis(2)])
    }
  }
  return out
}

// --- Internal Transform Matrix Compiler ---

type CompiledTransform = {
  // Row-major 3x3 linear matrix
  m00: number
  m01: number
  m02: number
  m10: number
  m11: number
  m12: number
  m20: number
  m21: number
  m22: number
  // Row-major 3x3 normal matrix = inv(M)^T
  n00: number
  n01: number
  n02: number
  n10: number
  n11: number
  n12: number
  n20: number
  n21: number
  n22: number
  tx: number
  ty: number
  tz: number
  flipWinding: boolean
}

const IDENTITY_XFORM: CompiledTransform = {
  m00: 1,
  m01: 0,
  m02: 0,
  m10: 0,
  m11: 1,
  m12: 0,
  m20: 0,
  m21: 0,
  m22: 1,
  n00: 1,
  n01: 0,
  n02: 0,
  n10: 0,
  n11: 1,
  n12: 0,
  n20: 0,
  n21: 0,
  n22: 1,
  tx: 0,
  ty: 0,
  tz: 0,
  flipWinding: false,
}

function compileTransform(t?: MatTransform, extraTranslate?: Vec3): CompiledTransform {
  if (!t && !extraTranslate) return IDENTITY_XFORM
  const scale = t?.scale
  const sx = typeof scale === 'number' ? scale : (scale?.[0] ?? 1)
  const sy = typeof scale === 'number' ? scale : (scale?.[1] ?? 1)
  const sz = typeof scale === 'number' ? scale : (scale?.[2] ?? 1)

  const rx = t?.rotateX ?? 0
  const ry = t?.rotateY ?? 0
  const rz = t?.rotateZ ?? 0
  const cx = Math.cos(rx)
  const sxr = Math.sin(rx)
  const cy = Math.cos(ry)
  const syr = Math.sin(ry)
  const cz = Math.cos(rz)
  const szr = Math.sin(rz)

  // R = Ry * Rz * Rx
  // First A = Rz * Rx
  const a00 = cz
  const a01 = -szr * cx
  const a02 = szr * sxr
  const a10 = szr
  const a11 = cz * cx
  const a12 = -cz * sxr
  const a20 = 0
  const a21 = sxr
  const a22 = cx

  // Then R = Ry * A
  const r00 = cy * a00 + syr * a20
  const r01 = cy * a01 + syr * a21
  const r02 = cy * a02 + syr * a22
  const r10 = a10
  const r11 = a11
  const r12 = a12
  const r20 = -syr * a00 + cy * a20
  const r21 = -syr * a01 + cy * a21
  const r22 = -syr * a02 + cy * a22

  // M = R * diag(sx, sy, sz)
  const m00 = r00 * sx
  const m01 = r01 * sy
  const m02 = r02 * sz
  const m10 = r10 * sx
  const m11 = r11 * sy
  const m12 = r12 * sz
  const m20 = r20 * sx
  const m21 = r21 * sy
  const m22 = r22 * sz

  // Cofactor matrix C = adj(M)^T; inv(M)^T = C / det
  const c00 = m11 * m22 - m12 * m21
  const c01 = -(m10 * m22 - m12 * m20)
  const c02 = m10 * m21 - m11 * m20
  const c10 = -(m01 * m22 - m02 * m21)
  const c11 = m00 * m22 - m02 * m20
  const c12 = -(m00 * m21 - m01 * m20)
  const c20 = m01 * m12 - m02 * m11
  const c21 = -(m00 * m12 - m02 * m10)
  const c22 = m00 * m11 - m01 * m10

  const det = m00 * c00 + m01 * c01 + m02 * c02
  const invDet = Math.abs(det) > 1e-12 ? 1 / det : 1

  const tx = (t?.translate?.[0] ?? 0) + (extraTranslate?.[0] ?? 0)
  const ty = (t?.translate?.[1] ?? 0) + (extraTranslate?.[1] ?? 0)
  const tz = (t?.translate?.[2] ?? 0) + (extraTranslate?.[2] ?? 0)

  return {
    m00,
    m01,
    m02,
    m10,
    m11,
    m12,
    m20,
    m21,
    m22,
    n00: c00 * invDet,
    n01: c01 * invDet,
    n02: c02 * invDet,
    n10: c10 * invDet,
    n11: c11 * invDet,
    n12: c12 * invDet,
    n20: c20 * invDet,
    n21: c21 * invDet,
    n22: c22 * invDet,
    tx,
    ty,
    tz,
    flipWinding: det < 0,
  }
}

function applyPoint(xf: CompiledTransform, p: Vec3): Vec3 {
  if (xf === IDENTITY_XFORM) return p
  return [
    xf.m00 * p[0] + xf.m01 * p[1] + xf.m02 * p[2] + xf.tx,
    xf.m10 * p[0] + xf.m11 * p[1] + xf.m12 * p[2] + xf.ty,
    xf.m20 * p[0] + xf.m21 * p[1] + xf.m22 * p[2] + xf.tz,
  ]
}

function applyNormal(xf: CompiledTransform, n: Vec3): Vec3 {
  if (xf === IDENTITY_XFORM) return vNorm(n)
  return vNorm([
    xf.n00 * n[0] + xf.n01 * n[1] + xf.n02 * n[2],
    xf.n10 * n[0] + xf.n11 * n[1] + xf.n12 * n[2],
    xf.n20 * n[0] + xf.n21 * n[1] + xf.n22 * n[2],
  ])
}

function triCross(a: Vec3, b: Vec3, c: Vec3): Vec3 {
  return vCross(vSub(b, a), vSub(c, a))
}

function buildParallelTransportFrames(
  pts: ReadonlyArray<Vec3>,
  closed: boolean,
  upHint?: Vec3,
  twist = 0,
): { T: Vec3[]; N: Vec3[]; B: Vec3[] } {
  const n = pts.length
  const T: Vec3[] = new Array(n)
  const N: Vec3[] = new Array(n)
  const B: Vec3[] = new Array(n)

  for (let k = 0; k < n; k++) {
    if (closed) {
      const prev = pts[(k - 1 + n) % n]
      const next = pts[(k + 1) % n]
      const t1 = vNorm(vSub(pts[k], prev))
      const t2 = vNorm(vSub(next, pts[k]))
      const sum = vAdd(t1, t2)
      T[k] = vLen(sum) > 1e-6 ? vNorm(sum) : vNorm(vSub(next, prev))
    } else if (k === 0) {
      T[k] = vNorm(vSub(pts[1], pts[0]))
    } else if (k === n - 1) {
      T[k] = vNorm(vSub(pts[n - 1], pts[n - 2]))
    } else {
      const t1 = vNorm(vSub(pts[k], pts[k - 1]))
      const t2 = vNorm(vSub(pts[k + 1], pts[k]))
      const sum = vAdd(t1, t2)
      T[k] = vLen(sum) > 1e-6 ? vNorm(sum) : vNorm(vSub(pts[k + 1], pts[k - 1]))
    }
  }

  // Initial orthonormal frame (N, B, T) with N x B = T
  let n0: Vec3
  if (upHint) {
    const proj = vSub(upHint, vScale(T[0], vDot(upHint, T[0])))
    if (vLen(proj) > 1e-5) {
      n0 = vNorm(proj)
    } else {
      const ref: Vec3 = Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
      n0 = vNorm(vCross(ref, T[0]))
    }
  } else {
    const ref: Vec3 = Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
    n0 = vNorm(vCross(ref, T[0]))
  }
  N[0] = n0
  B[0] = vNorm(vCross(T[0], N[0]))

  for (let k = 1; k < n; k++) {
    const tPrev = T[k - 1]
    const tCurr = T[k]
    const axis = vCross(tPrev, tCurr)
    const sinA = vLen(axis)
    let nk = N[k - 1]
    if (sinA > 1e-6) {
      const u = vScale(axis, 1 / sinA)
      const cosA = Math.max(-1, Math.min(1, vDot(tPrev, tCurr)))
      const angle = Math.acos(cosA)
      const ca = Math.cos(angle)
      const sa = Math.sin(angle)
      const uDotN = vDot(u, nk)
      const uCrossN = vCross(u, nk)
      nk = [
        nk[0] * ca + uCrossN[0] * sa + u[0] * uDotN * (1 - ca),
        nk[1] * ca + uCrossN[1] * sa + u[1] * uDotN * (1 - ca),
        nk[2] * ca + uCrossN[2] * sa + u[2] * uDotN * (1 - ca),
      ]
    }
    // Re-orthogonalize against T[k]
    const proj = vSub(nk, vScale(tCurr, vDot(nk, tCurr)))
    N[k] = vLen(proj) > 1e-6 ? vNorm(proj) : N[k - 1]
    B[k] = vNorm(vCross(tCurr, N[k]))
  }

  // If closed curve, distribute loop holonomy error evenly so seam matches smoothly
  if (closed && n > 2) {
    const tLast = T[n - 1]
    const tFirst = T[0]
    const axis = vCross(tLast, tFirst)
    const sinA = vLen(axis)
    let nLoop = N[n - 1]
    if (sinA > 1e-6) {
      const u = vScale(axis, 1 / sinA)
      const cosA = Math.max(-1, Math.min(1, vDot(tLast, tFirst)))
      const angle = Math.acos(cosA)
      const ca = Math.cos(angle)
      const sa = Math.sin(angle)
      const uDotN = vDot(u, nLoop)
      const uCrossN = vCross(u, nLoop)
      nLoop = [
        nLoop[0] * ca + uCrossN[0] * sa + u[0] * uDotN * (1 - ca),
        nLoop[1] * ca + uCrossN[1] * sa + u[1] * uDotN * (1 - ca),
        nLoop[2] * ca + uCrossN[2] * sa + u[2] * uDotN * (1 - ca),
      ]
    }
    const errAngle = Math.atan2(vDot(nLoop, B[0]), vDot(nLoop, N[0]))
    if (Math.abs(errAngle) > 1e-5) {
      for (let k = 0; k < n; k++) {
        const phi = (-errAngle * k) / n
        const cp = Math.cos(phi)
        const sp = Math.sin(phi)
        const nk = N[k]
        const bk = B[k]
        N[k] = vNorm(vAdd(vScale(nk, cp), vScale(bk, sp)))
        B[k] = vNorm(vCross(T[k], N[k]))
      }
    }
  }

  if (Math.abs(twist) > 1e-6) {
    const denom = Math.max(1, closed ? n : n - 1)
    for (let k = 0; k < n; k++) {
      const phi = (twist * k) / denom
      const cp = Math.cos(phi)
      const sp = Math.sin(phi)
      const nk = N[k]
      const bk = B[k]
      N[k] = vNorm(vAdd(vScale(nk, cp), vScale(bk, sp)))
      B[k] = vNorm(vCross(T[k], N[k]))
    }
  }

  return { T, N, B }
}

/**
 * Procedural 3D mesh accumulator with strict outward-wound solid builders.
 */
export class MeshBuilder {
  private readonly positions: number[] = []
  private readonly normals: number[] = []
  private readonly uvs: number[] = []
  private readonly mats: number[] = []
  private readonly parts: number[] = []
  private readonly indices: number[] = []

  get vertexCount(): number {
    return this.positions.length / 3
  }

  get triangleCount(): number {
    return this.indices.length / 3
  }

  private pushVert(
    p: Vec3,
    n: Vec3,
    u: number,
    v: number,
    mat: TrophyMatId,
    part: TrophyPartId,
  ): number {
    const idx = this.positions.length / 3
    const nn = vNorm(n)
    this.positions.push(p[0], p[1], p[2])
    this.normals.push(nn[0], nn[1], nn[2])
    this.uvs.push(u, v)
    this.mats.push(mat)
    this.parts.push(part)
    return idx
  }

  private pushTriIndices(a: number, b: number, c: number, flip: boolean): void {
    const i0 = a
    const i1 = flip ? c : b
    const i2 = flip ? b : c
    const ax = this.positions[i0 * 3]
    const ay = this.positions[i0 * 3 + 1]
    const az = this.positions[i0 * 3 + 2]
    const bx = this.positions[i1 * 3]
    const by = this.positions[i1 * 3 + 1]
    const bz = this.positions[i1 * 3 + 2]
    const cx = this.positions[i2 * 3]
    const cy = this.positions[i2 * 3 + 1]
    const cz = this.positions[i2 * 3 + 2]
    const ux = bx - ax
    const uy = by - ay
    const uz = bz - az
    const vx = cx - ax
    const vy = cy - ay
    const vz = cz - az
    const gx = uy * vz - uz * vy
    const gy = uz * vx - ux * vz
    const gz = ux * vy - uy * vx
    if (Math.hypot(gx, gy, gz) <= 1e-7) return
    this.indices.push(i0, i1, i2)
  }

  private pushFlatTri(
    a: Vec3,
    b: Vec3,
    c: Vec3,
    uvA: readonly [number, number],
    uvB: readonly [number, number],
    uvC: readonly [number, number],
    mat: TrophyMatId,
    part: TrophyPartId,
    xf: CompiledTransform,
    invert = false,
  ): void {
    const flip = xf.flipWinding !== invert
    const pA = applyPoint(xf, a)
    const pB = applyPoint(xf, flip ? c : b)
    const pC = applyPoint(xf, flip ? b : c)
    const g = triCross(pA, pB, pC)
    const area2 = vLen(g)
    if (area2 <= 1e-7) return
    const n = vScale(g, 1 / area2)
    const iA = this.pushVert(pA, n, uvA[0], uvA[1], mat, part)
    const iB = this.pushVert(pB, n, flip ? uvC[0] : uvB[0], flip ? uvC[1] : uvB[1], mat, part)
    const iC = this.pushVert(pC, n, flip ? uvB[0] : uvC[0], flip ? uvB[1] : uvC[1], mat, part)
    this.indices.push(iA, iB, iC)
  }

  private pushFlatQuad(
    p00: Vec3,
    p01: Vec3,
    p11: Vec3,
    p10: Vec3,
    uv00: readonly [number, number],
    uv01: readonly [number, number],
    uv11: readonly [number, number],
    uv10: readonly [number, number],
    mat: TrophyMatId,
    part: TrophyPartId,
    xf: CompiledTransform,
    invert = false,
  ): void {
    const flip = xf.flipWinding !== invert
    const w00 = applyPoint(xf, p00)
    const w01 = applyPoint(xf, p01)
    const w11 = applyPoint(xf, p11)
    const w10 = applyPoint(xf, p10)
    const g1 = flip ? triCross(w00, w11, w01) : triCross(w00, w01, w11)
    const g2 = flip ? triCross(w00, w10, w11) : triCross(w00, w11, w10)
    const a1 = vLen(g1)
    const a2 = vLen(g2)
    if (a1 <= 1e-7 && a2 <= 1e-7) return
    // If quad is non-planar enough that triangles diverge, split into separate flat triangles
    if (a1 > 1e-7 && a2 > 1e-7) {
      const n1 = vScale(g1, 1 / a1)
      const n2 = vScale(g2, 1 / a2)
      if (vDot(n1, n2) > 0.995) {
        const n = vNorm(vAdd(g1, g2))
        const i00 = this.pushVert(w00, n, uv00[0], uv00[1], mat, part)
        const i01 = this.pushVert(w01, n, uv01[0], uv01[1], mat, part)
        const i11 = this.pushVert(w11, n, uv11[0], uv11[1], mat, part)
        const i10 = this.pushVert(w10, n, uv10[0], uv10[1], mat, part)
        if (flip) {
          this.indices.push(i00, i11, i01, i00, i10, i11)
        } else {
          this.indices.push(i00, i01, i11, i00, i11, i10)
        }
        return
      }
    }
    if (a1 > 1e-7) {
      const n1 = vScale(g1, 1 / a1)
      const i0 = this.pushVert(w00, n1, uv00[0], uv00[1], mat, part)
      const i1 = this.pushVert(
        flip ? w11 : w01,
        n1,
        flip ? uv11[0] : uv01[0],
        flip ? uv11[1] : uv01[1],
        mat,
        part,
      )
      const i2 = this.pushVert(
        flip ? w01 : w11,
        n1,
        flip ? uv01[0] : uv11[0],
        flip ? uv01[1] : uv11[1],
        mat,
        part,
      )
      this.indices.push(i0, i1, i2)
    }
    if (a2 > 1e-7) {
      const n2 = vScale(g2, 1 / a2)
      const i0 = this.pushVert(w00, n2, uv00[0], uv00[1], mat, part)
      const i1 = this.pushVert(
        flip ? w10 : w11,
        n2,
        flip ? uv10[0] : uv11[0],
        flip ? uv10[1] : uv11[1],
        mat,
        part,
      )
      const i2 = this.pushVert(
        flip ? w11 : w10,
        n2,
        flip ? uv11[0] : uv10[0],
        flip ? uv11[1] : uv10[1],
        mat,
        part,
      )
      this.indices.push(i0, i1, i2)
    }
  }

  /**
   * Solid surface of revolution around local Y axis.
   * Profiles traversing bottom-to-top (`y` increasing) face outward (`+R`);
   * profiles traversing top-to-bottom (`y` decreasing) face inward (`-R`, e.g. hollow interiors).
   * Top & bottom caps receive centered radial disc UVs (`0.5 ± 0.5`) ideal for `MAT_VINYL`.
   */
  addLathe(
    profile: ReadonlyArray<readonly [number, number]>,
    segs: number,
    mat: TrophyMatId,
    opts: LatheOpts = {},
  ): this {
    const sCount = Math.max(3, Math.floor(segs))
    if (profile.length < 2) return this

    const flat = opts.flat ?? false
    const rxScale = opts.rxScale ?? 1
    const rzScale = opts.rzScale ?? 1
    const angleOffset = opts.angleOffset ?? 0
    const scallopAmp = opts.scallopAmp ?? 0
    const scallopFreq = opts.scallopFreq ?? 0
    const invert = opts.invert ?? false
    const part = opts.part ?? 0
    const xf = compileTransform(opts.transform)

    // Filter out consecutive identical profile samples while recording explicit crease breaks
    const cleanProfile: Array<readonly [number, number]> = [profile[0]]
    const hardBreakBefore: boolean[] = [false]
    for (let k = 1; k < profile.length; k++) {
      const prev = cleanProfile[cleanProfile.length - 1]
      const curr = profile[k]
      if (Math.hypot(curr[0] - prev[0], curr[1] - prev[1]) < 1e-6) {
        hardBreakBefore[hardBreakBefore.length - 1] = true
      } else {
        cleanProfile.push(curr)
        hardBreakBefore.push(false)
      }
    }
    const rows = cleanProfile.length
    if (rows < 2) return this

    const ringPoint = (r: number, y: number, segIdx: number): Vec3 => {
      const theta = angleOffset + ((segIdx % sCount) / sCount) * Math.PI * 2
      const mod = scallopAmp !== 0 && scallopFreq !== 0 ? 1 + scallopAmp * Math.cos(scallopFreq * (theta - angleOffset)) : 1
      const rr = Math.max(0, r * mod)
      return [rr * rxScale * Math.cos(theta), y, rr * rzScale * Math.sin(theta)]
    }

    // Precompute all ring positions
    const grid: Vec3[][] = new Array(rows)
    for (let k = 0; k < rows; k++) {
      const [r, y] = cleanProfile[k]
      const ring: Vec3[] = new Array(sCount)
      for (let i = 0; i < sCount; i++) {
        ring[i] = ringPoint(r, y, i)
      }
      grid[k] = ring
    }

    // Emit side bands
    if (flat) {
      for (let k = 0; k < rows - 1; k++) {
        const r0 = cleanProfile[k][0]
        const r1 = cleanProfile[k + 1][0]
        const v0 = k / (rows - 1)
        const v1 = (k + 1) / (rows - 1)
        if (r0 <= 1e-5 && r1 <= 1e-5) continue
        for (let i = 0; i < sCount; i++) {
          const ni = (i + 1) % sCount
          const u0 = i / sCount
          const u1 = (i + 1) / sCount
          if (r0 <= 1e-5) {
            const pole: Vec3 = [0, cleanProfile[k][1], 0]
            this.pushFlatTri(
              pole,
              grid[k + 1][i],
              grid[k + 1][ni],
              [(u0 + u1) * 0.5, v0],
              [u0, v1],
              [u1, v1],
              mat,
              part,
              xf,
              invert,
            )
          } else if (r1 <= 1e-5) {
            const pole: Vec3 = [0, cleanProfile[k + 1][1], 0]
            this.pushFlatTri(
              grid[k][i],
              pole,
              grid[k][ni],
              [u0, v0],
              [(u0 + u1) * 0.5, v1],
              [u1, v0],
              mat,
              part,
              xf,
              invert,
            )
          } else {
            this.pushFlatQuad(
              grid[k][i],
              grid[k + 1][i],
              grid[k + 1][ni],
              grid[k][ni],
              [u0, v0],
              [u0, v1],
              [u1, v1],
              [u1, v0],
              mat,
              part,
              xf,
              invert,
            )
          }
        }
      }
    } else {
      // Split into smooth profile runs at sharp corners (> ~48 deg) or pole transitions
      const segNorm2D: Array<readonly [number, number]> = []
      for (let k = 0; k < rows - 1; k++) {
        const dr = cleanProfile[k + 1][0] - cleanProfile[k][0]
        const dy = cleanProfile[k + 1][1] - cleanProfile[k][1]
        const l = Math.hypot(dr, dy) || 1
        segNorm2D.push([dy / l, -dr / l])
      }

      const runs: Array<[number, number]> = []
      let runStart = 0
      for (let k = 1; k < rows - 1; k++) {
        const rHere = cleanProfile[k][0]
        const nPrev = segNorm2D[k - 1]
        const nNext = segNorm2D[k]
        const dot = nPrev[0] * nNext[0] + nPrev[1] * nNext[1]
        if (hardBreakBefore[k] || rHere <= 1e-5 || dot < 0.65) {
          runs.push([runStart, k])
          runStart = k
        }
      }
      runs.push([runStart, rows - 1])

      const flip = xf.flipWinding !== invert
      for (const [rStart, rEnd] of runs) {
        // Handle single-segment pole fans with crisp normals
        if (rEnd === rStart + 1 && (cleanProfile[rStart][0] <= 1e-5 || cleanProfile[rEnd][0] <= 1e-5)) {
          const r0 = cleanProfile[rStart][0]
          const r1 = cleanProfile[rEnd][0]
          if (r0 <= 1e-5 && r1 <= 1e-5) continue
          const v0 = rStart / (rows - 1)
          const v1 = rEnd / (rows - 1)
          for (let i = 0; i < sCount; i++) {
            const ni = (i + 1) % sCount
            const u0 = i / sCount
            const u1 = (i + 1) / sCount
            if (r0 <= 1e-5) {
              const pole: Vec3 = [0, cleanProfile[rStart][1], 0]
              this.pushFlatTri(
                pole,
                grid[rEnd][i],
                grid[rEnd][ni],
                [(u0 + u1) * 0.5, v0],
                [u0, v1],
                [u1, v1],
                mat,
                part,
                xf,
                invert,
              )
            } else {
              const pole: Vec3 = [0, cleanProfile[rEnd][1], 0]
              this.pushFlatTri(
                grid[rStart][i],
                pole,
                grid[rStart][ni],
                [u0, v0],
                [(u0 + u1) * 0.5, v1],
                [u1, v0],
                mat,
                part,
                xf,
                invert,
              )
            }
          }
          continue
        }

        // Smooth multi-row run: accumulate area-weighted face normals in local space
        const runRows = rEnd - rStart + 1
        const accum: [number, number, number][][] = Array.from({ length: runRows }, () =>
          Array.from({ length: sCount }, () => [0, 0, 0]),
        )

        const addFaceAccum = (
          lr0: number,
          s0: number,
          lr1: number,
          s1: number,
          lr2: number,
          s2: number,
        ) => {
          const a = grid[rStart + lr0][s0]
          const b = grid[rStart + lr1][s1]
          const c = grid[rStart + lr2][s2]
          const g = invert ? triCross(a, c, b) : triCross(a, b, c)
          if (vLen(g) <= 1e-9) return
          for (const [lr, s] of [
            [lr0, s0],
            [lr1, s1],
            [lr2, s2],
          ] as const) {
            accum[lr][s][0] += g[0]
            accum[lr][s][1] += g[1]
            accum[lr][s][2] += g[2]
          }
        }

        for (let lr = 0; lr < runRows - 1; lr++) {
          const r0 = cleanProfile[rStart + lr][0]
          const r1 = cleanProfile[rStart + lr + 1][0]
          if (r0 <= 1e-5 && r1 <= 1e-5) continue
          for (let i = 0; i < sCount; i++) {
            const ni = (i + 1) % sCount
            if (r0 <= 1e-5) {
              addFaceAccum(lr, i, lr + 1, i, lr + 1, ni)
            } else if (r1 <= 1e-5) {
              addFaceAccum(lr, i, lr + 1, i, lr, ni)
            } else {
              addFaceAccum(lr, i, lr + 1, i, lr + 1, ni)
              addFaceAccum(lr, i, lr + 1, ni, lr, ni)
            }
          }
        }

        // Emit vertices (with duplicated seam column i = sCount sharing averaged seam normal)
        const stride = sCount + 1
        const baseIdx = this.vertexCount
        for (let lr = 0; lr < runRows; lr++) {
          const vCoord = (rStart + lr) / (rows - 1)
          for (let i = 0; i <= sCount; i++) {
            const si = i % sCount
            const wp = applyPoint(xf, grid[rStart + lr][si])
            const ln = accum[lr][si]
            const wn = applyNormal(xf, vLen(ln) > 1e-9 ? ln : [Math.cos((si / sCount) * Math.PI * 2), 0, Math.sin((si / sCount) * Math.PI * 2)])
            this.pushVert(wp, wn, i / sCount, vCoord, mat, part)
          }
        }

        for (let lr = 0; lr < runRows - 1; lr++) {
          const r0 = cleanProfile[rStart + lr][0]
          const r1 = cleanProfile[rStart + lr + 1][0]
          if (r0 <= 1e-5 && r1 <= 1e-5) continue
          for (let i = 0; i < sCount; i++) {
            const v00 = baseIdx + lr * stride + i
            const v10 = v00 + 1
            const v01 = v00 + stride
            const v11 = v01 + 1
            if (r0 <= 1e-5) {
              this.pushTriIndices(v00, v01, v11, flip)
            } else if (r1 <= 1e-5) {
              this.pushTriIndices(v00, v01, v10, flip)
            } else {
              this.pushTriIndices(v00, v01, v11, flip)
              this.pushTriIndices(v00, v11, v10, flip)
            }
          }
        }
      }
    }

    // Optional solid bottom & top caps with centered radial UVs (0.5 ± 0.5)
    const addRadialCap = (rowIdx: number, faceUp: boolean) => {
      const [r, y] = cleanProfile[rowIdx]
      if (r <= 1e-5) return
      const centerLocal: Vec3 = [0, y, 0]
      const capInvert = invert
      const flip = xf.flipWinding !== capInvert
      const wCenter = applyPoint(xf, centerLocal)
      const nLocal: Vec3 = faceUp ? [0, capInvert ? -1 : 1, 0] : [0, capInvert ? 1 : -1, 0]
      const wNorm = applyNormal(xf, nLocal)
      const cIdx = this.pushVert(wCenter, wNorm, 0.5, 0.5, mat, part)
      const rimStart = this.vertexCount
      const maxX = Math.max(1e-5, r * (1 + Math.abs(scallopAmp)) * Math.abs(rxScale))
      const maxZ = Math.max(1e-5, r * (1 + Math.abs(scallopAmp)) * Math.abs(rzScale))
      for (let i = 0; i < sCount; i++) {
        const lp = grid[rowIdx][i]
        const wp = applyPoint(xf, lp)
        const u = 0.5 + 0.5 * (lp[0] / maxX)
        const v = 0.5 + 0.5 * (lp[2] / maxZ)
        this.pushVert(wp, wNorm, u, v, mat, part)
      }
      for (let i = 0; i < sCount; i++) {
        const ni = (i + 1) % sCount
        if (faceUp) {
          this.pushTriIndices(cIdx, rimStart + ni, rimStart + i, flip)
        } else {
          this.pushTriIndices(cIdx, rimStart + i, rimStart + ni, flip)
        }
      }
    }

    if (opts.capBottom) addRadialCap(0, false)
    if (opts.capTop) addRadialCap(rows - 1, true)
    return this
  }

  /**
   * Twist-free parallel-transport swept 3D tube along an arbitrary 3D path.
   */
  addSweepTube(
    points: ReadonlyArray<Vec3>,
    radii: number | ReadonlyArray<number>,
    ringSegs: number,
    mat: TrophyMatId,
    opts: SweepTubeOpts = {},
  ): this {
    const sCount = Math.max(3, Math.floor(ringSegs))
    if (points.length < 2) return this

    const closed = opts.closed ?? false
    const flat = opts.flat ?? false
    const twist = opts.twist ?? 0
    const rxScale = opts.rxScale ?? 1
    const rzScale = opts.rzScale ?? 1
    const scallopAmp = opts.scallopAmp ?? 0
    const scallopFreq = opts.scallopFreq ?? 0
    const invert = opts.invert ?? false
    const part = opts.part ?? 0
    const xf = compileTransform(opts.transform)

    // Filter out consecutive duplicate points
    const cleanPts: Vec3[] = []
    const cleanRadii: number[] = []
    const getR = (idx: number) =>
      typeof radii === 'number' ? radii : (radii[Math.min(idx, radii.length - 1)] ?? 0.01)

    for (let i = 0; i < points.length; i++) {
      if (cleanPts.length === 0 || vLen(vSub(points[i], cleanPts[cleanPts.length - 1])) > 1e-6) {
        cleanPts.push(points[i])
        cleanRadii.push(Math.max(0, getR(i)))
      }
    }
    if (closed && cleanPts.length > 2 && vLen(vSub(cleanPts[0], cleanPts[cleanPts.length - 1])) < 1e-6) {
      cleanPts.pop()
      cleanRadii.pop()
    }
    const n = cleanPts.length
    if (n < 2) return this

    const { T, N, B } = buildParallelTransportFrames(cleanPts, closed, opts.upHint, twist)

    const rings: Vec3[][] = new Array(n)
    for (let k = 0; k < n; k++) {
      const rBase = cleanRadii[k]
      const ring: Vec3[] = new Array(sCount)
      for (let i = 0; i < sCount; i++) {
        const theta = (i / sCount) * Math.PI * 2
        const mod = scallopAmp !== 0 && scallopFreq !== 0 ? 1 + scallopAmp * Math.cos(scallopFreq * theta) : 1
        const rx = rBase * mod * rxScale * Math.cos(theta)
        const rb = rBase * mod * rzScale * Math.sin(theta)
        ring[i] = [
          cleanPts[k][0] + N[k][0] * rx + B[k][0] * rb,
          cleanPts[k][1] + N[k][1] * rx + B[k][1] * rb,
          cleanPts[k][2] + N[k][2] * rx + B[k][2] * rb,
        ]
      }
      rings[k] = ring
    }

    const spanCount = closed ? n : n - 1
    if (flat) {
      for (let k = 0; k < spanCount; k++) {
        const nk = (k + 1) % n
        const r0 = cleanRadii[k]
        const r1 = cleanRadii[nk]
        const v0 = k / Math.max(1, spanCount)
        const v1 = (k + 1) / Math.max(1, spanCount)
        if (r0 <= 1e-5 && r1 <= 1e-5) continue
        for (let i = 0; i < sCount; i++) {
          const ni = (i + 1) % sCount
          const u0 = i / sCount
          const u1 = (i + 1) / sCount
          if (r0 <= 1e-5) {
            this.pushFlatTri(
              cleanPts[k],
              rings[nk][ni],
              rings[nk][i],
              [(u0 + u1) * 0.5, v0],
              [u1, v1],
              [u0, v1],
              mat,
              part,
              xf,
              invert,
            )
          } else if (r1 <= 1e-5) {
            this.pushFlatTri(
              rings[k][i],
              rings[k][ni],
              cleanPts[nk],
              [u0, v0],
              [u1, v0],
              [(u0 + u1) * 0.5, v1],
              mat,
              part,
              xf,
              invert,
            )
          } else {
            // Winding: (v00, v10, v11) and (v00, v11, v01) -> pass (v00, v10, v11, v01) to pushFlatQuad
            this.pushFlatQuad(
              rings[k][i],
              rings[k][ni],
              rings[nk][ni],
              rings[nk][i],
              [u0, v0],
              [u1, v0],
              [u1, v1],
              [u0, v1],
              mat,
              part,
              xf,
              invert,
            )
          }
        }
      }
    } else {
      const accum: [number, number, number][][] = Array.from({ length: n }, () =>
        Array.from({ length: sCount }, () => [0, 0, 0]),
      )
      const accumTri = (k0: number, i0: number, k1: number, i1: number, k2: number, i2: number) => {
        const a = rings[k0][i0]
        const b = rings[k1][i1]
        const c = rings[k2][i2]
        const g = invert ? triCross(a, c, b) : triCross(a, b, c)
        if (vLen(g) <= 1e-9) return
        for (const [kk, ii] of [
          [k0, i0],
          [k1, i1],
          [k2, i2],
        ] as const) {
          accum[kk][ii][0] += g[0]
          accum[kk][ii][1] += g[1]
          accum[kk][ii][2] += g[2]
        }
      }

      for (let k = 0; k < spanCount; k++) {
        const nk = (k + 1) % n
        const r0 = cleanRadii[k]
        const r1 = cleanRadii[nk]
        if (r0 <= 1e-5 && r1 <= 1e-5) continue
        for (let i = 0; i < sCount; i++) {
          const ni = (i + 1) % sCount
          if (r0 <= 1e-5) {
            accumTri(k, i, nk, ni, nk, i)
          } else if (r1 <= 1e-5) {
            accumTri(k, i, k, ni, nk, i)
          } else {
            accumTri(k, i, k, ni, nk, ni)
            accumTri(k, i, nk, ni, nk, i)
          }
        }
      }

      const flip = xf.flipWinding !== invert
      const rowCount = closed ? n + 1 : n
      const stride = sCount + 1
      const baseIdx = this.vertexCount
      for (let kr = 0; kr < rowCount; kr++) {
        const k = kr % n
        const vCoord = kr / Math.max(1, spanCount)
        for (let i = 0; i <= sCount; i++) {
          const si = i % sCount
          const wp = applyPoint(xf, rings[k][si])
          const ln = accum[k][si]
          const fallbackN = vAdd(
            vScale(N[k], Math.cos((si / sCount) * Math.PI * 2)),
            vScale(B[k], Math.sin((si / sCount) * Math.PI * 2)),
          )
          const wn = applyNormal(xf, vLen(ln) > 1e-9 ? ln : fallbackN)
          this.pushVert(wp, wn, i / sCount, vCoord, mat, part)
        }
      }

      for (let k = 0; k < spanCount; k++) {
        const nk = (k + 1) % n
        const r0 = cleanRadii[k]
        const r1 = cleanRadii[nk]
        if (r0 <= 1e-5 && r1 <= 1e-5) continue
        for (let i = 0; i < sCount; i++) {
          const v00 = baseIdx + k * stride + i
          const v10 = v00 + 1
          const v01 = baseIdx + (k + 1) * stride + i
          const v11 = v01 + 1
          if (r0 <= 1e-5) {
            this.pushTriIndices(v00, v11, v01, flip)
          } else if (r1 <= 1e-5) {
            this.pushTriIndices(v00, v10, v01, flip)
          } else {
            this.pushTriIndices(v00, v10, v11, flip)
            this.pushTriIndices(v00, v11, v01, flip)
          }
        }
      }
    }

    // Optional solid start & end caps
    if (!closed) {
      const flip = xf.flipWinding !== invert
      if (opts.capStart && cleanRadii[0] > 1e-5) {
        const wCenter = applyPoint(xf, cleanPts[0])
        const wNorm = applyNormal(xf, invert ? T[0] : vScale(T[0], -1))
        const cIdx = this.pushVert(wCenter, wNorm, 0.5, 0.5, mat, part)
        const rimBase = this.vertexCount
        for (let i = 0; i < sCount; i++) {
          const theta = (i / sCount) * Math.PI * 2
          this.pushVert(
            applyPoint(xf, rings[0][i]),
            wNorm,
            0.5 + 0.5 * Math.cos(theta),
            0.5 + 0.5 * Math.sin(theta),
            mat,
            part,
          )
        }
        for (let i = 0; i < sCount; i++) {
          const ni = (i + 1) % sCount
          this.pushTriIndices(cIdx, rimBase + ni, rimBase + i, flip)
        }
      }
      if (opts.capEnd && cleanRadii[n - 1] > 1e-5) {
        const last = n - 1
        const wCenter = applyPoint(xf, cleanPts[last])
        const wNorm = applyNormal(xf, invert ? vScale(T[last], -1) : T[last])
        const cIdx = this.pushVert(wCenter, wNorm, 0.5, 0.5, mat, part)
        const rimBase = this.vertexCount
        for (let i = 0; i < sCount; i++) {
          const theta = (i / sCount) * Math.PI * 2
          this.pushVert(
            applyPoint(xf, rings[last][i]),
            wNorm,
            0.5 + 0.5 * Math.cos(theta),
            0.5 + 0.5 * Math.sin(theta),
            mat,
            part,
          )
        }
        for (let i = 0; i < sCount; i++) {
          const ni = (i + 1) % sCount
          this.pushTriIndices(cIdx, rimBase + i, rimBase + ni, flip)
        }
      }
    }

    return this
  }

  /**
   * True 3D curved tapered diamond-cross-section sculpted wing / laurel leaf blade.
   * Each cross-section has 4 vertices (Right edge, Front ridge, Left edge, Back ridge),
   * yielding crisp faceted ridges that catch studio softbox reflections from all 360°.
   */
  addBlade(
    spine: ReadonlyArray<Vec3>,
    widths: ReadonlyArray<number>,
    thicknesses: ReadonlyArray<number>,
    mat: TrophyMatId,
    opts: BladeOpts = {},
  ): this {
    if (spine.length < 2) return this
    const part = opts.part ?? 0
    const flat = opts.flat ?? true
    const xf = compileTransform(opts.transform)

    const cleanSpine: Vec3[] = []
    const cleanW: number[] = []
    const cleanH: number[] = []
    for (let i = 0; i < spine.length; i++) {
      if (cleanSpine.length === 0 || vLen(vSub(spine[i], cleanSpine[cleanSpine.length - 1])) > 1e-6) {
        cleanSpine.push(spine[i])
        cleanW.push(Math.max(0, widths[Math.min(i, widths.length - 1)] ?? 0))
        cleanH.push(Math.max(0, thicknesses[Math.min(i, thicknesses.length - 1)] ?? 0))
      }
    }
    const n = cleanSpine.length
    if (n < 2) return this

    const { T, N: W, B: H } = buildParallelTransportFrames(
      cleanSpine,
      false,
      opts.widthAxis,
      opts.twist ?? 0,
    )

    // 4 diamond corners per station: 0 = +W (right edge), 1 = +H (front ridge), 2 = -W (left edge), 3 = -H (back ridge)
    const rings: [Vec3, Vec3, Vec3, Vec3][] = new Array(n)
    for (let k = 0; k < n; k++) {
      const p = cleanSpine[k]
      const hw = cleanW[k] * 0.5
      const hh = cleanH[k] * 0.5
      rings[k] = [
        vAdd(p, vScale(W[k], hw)),
        vAdd(p, vScale(H[k], hh)),
        vSub(p, vScale(W[k], hw)),
        vSub(p, vScale(H[k], hh)),
      ]
    }

    const isTip = (k: number) => cleanW[k] <= 1e-5 && cleanH[k] <= 1e-5

    if (flat) {
      for (let k = 0; k < n - 1; k++) {
        const tip0 = isTip(k)
        const tip1 = isTip(k + 1)
        if (tip0 && tip1) continue
        const v0 = k / (n - 1)
        const v1 = (k + 1) / (n - 1)
        for (let j = 0; j < 4; j++) {
          const nj = (j + 1) % 4
          const u0 = j / 4
          const u1 = (j + 1) / 4
          if (tip0) {
            this.pushFlatTri(
              cleanSpine[k],
              rings[k + 1][nj],
              rings[k + 1][j],
              [(u0 + u1) * 0.5, v0],
              [u1, v1],
              [u0, v1],
              mat,
              part,
              xf,
            )
          } else if (tip1) {
            this.pushFlatTri(
              rings[k][j],
              rings[k][nj],
              cleanSpine[k + 1],
              [u0, v0],
              [u1, v0],
              [(u0 + u1) * 0.5, v1],
              mat,
              part,
              xf,
            )
          } else {
            this.pushFlatQuad(
              rings[k][j],
              rings[k][nj],
              rings[k + 1][nj],
              rings[k + 1][j],
              [u0, v0],
              [u1, v0],
              [u1, v1],
              [u0, v1],
              mat,
              part,
              xf,
            )
          }
        }
      }
    } else {
      // Smooth faceted option
      const accum: [number, number, number][][] = Array.from({ length: n }, () =>
        Array.from({ length: 4 }, () => [0, 0, 0]),
      )
      const accTri = (k0: number, j0: number, k1: number, j1: number, k2: number, j2: number) => {
        const g = triCross(rings[k0][j0], rings[k1][j1], rings[k2][j2])
        if (vLen(g) <= 1e-9) return
        for (const [kk, jj] of [
          [k0, j0],
          [k1, j1],
          [k2, j2],
        ] as const) {
          accum[kk][jj][0] += g[0]
          accum[kk][jj][1] += g[1]
          accum[kk][jj][2] += g[2]
        }
      }
      for (let k = 0; k < n - 1; k++) {
        const tip0 = isTip(k)
        const tip1 = isTip(k + 1)
        if (tip0 && tip1) continue
        for (let j = 0; j < 4; j++) {
          const nj = (j + 1) % 4
          if (tip0) accTri(k, j, k + 1, nj, k + 1, j)
          else if (tip1) accTri(k, j, k, nj, k + 1, j)
          else {
            accTri(k, j, k, nj, k + 1, nj)
            accTri(k, j, k + 1, nj, k + 1, j)
          }
        }
      }
      const baseIdx = this.vertexCount
      for (let k = 0; k < n; k++) {
        const vCoord = k / (n - 1)
        for (let j = 0; j < 4; j++) {
          const ln = accum[k][j]
          this.pushVert(
            applyPoint(xf, rings[k][j]),
            applyNormal(xf, vLen(ln) > 1e-9 ? ln : H[k]),
            j / 4,
            vCoord,
            mat,
            part,
          )
        }
      }
      for (let k = 0; k < n - 1; k++) {
        const tip0 = isTip(k)
        const tip1 = isTip(k + 1)
        if (tip0 && tip1) continue
        for (let j = 0; j < 4; j++) {
          const nj = (j + 1) % 4
          const v00 = baseIdx + k * 4 + j
          const v10 = baseIdx + k * 4 + nj
          const v01 = baseIdx + (k + 1) * 4 + j
          const v11 = baseIdx + (k + 1) * 4 + nj
          if (tip0) this.pushTriIndices(v00, v11, v01, xf.flipWinding)
          else if (tip1) this.pushTriIndices(v00, v10, v01, xf.flipWinding)
          else {
            this.pushTriIndices(v00, v10, v11, xf.flipWinding)
            this.pushTriIndices(v00, v11, v01, xf.flipWinding)
          }
        }
      }
    }

    // Automatically cap blunt ends so every blade is 100% watertight
    if (!isTip(0) && cleanW[0] > 1e-5 && cleanH[0] > 1e-5) {
      const [r, f, l, b] = rings[0]
      const n0 = applyNormal(xf, vScale(T[0], -1))
      const iR = this.pushVert(applyPoint(xf, r), n0, 1, 0.5, mat, part)
      const iB = this.pushVert(applyPoint(xf, b), n0, 0.5, 0, mat, part)
      const iL = this.pushVert(applyPoint(xf, l), n0, 0, 0.5, mat, part)
      const iF = this.pushVert(applyPoint(xf, f), n0, 0.5, 1, mat, part)
      this.pushTriIndices(iR, iB, iL, xf.flipWinding)
      this.pushTriIndices(iR, iL, iF, xf.flipWinding)
    }
    if (!isTip(n - 1) && cleanW[n - 1] > 1e-5 && cleanH[n - 1] > 1e-5) {
      const [r, f, l, b] = rings[n - 1]
      const n1 = applyNormal(xf, T[n - 1])
      const iR = this.pushVert(applyPoint(xf, r), n1, 1, 0.5, mat, part)
      const iF = this.pushVert(applyPoint(xf, f), n1, 0.5, 1, mat, part)
      const iL = this.pushVert(applyPoint(xf, l), n1, 0, 0.5, mat, part)
      const iB = this.pushVert(applyPoint(xf, b), n1, 0.5, 0, mat, part)
      this.pushTriIndices(iR, iF, iL, xf.flipWinding)
      this.pushTriIndices(iR, iL, iB, xf.flipWinding)
    }

    return this
  }

  /**
   * Closed watertight 3D torus lying in the local XZ plane around the Y axis.
   */
  addTorus(
    majorR: number,
    minorR: number,
    uSegs: number,
    vSegs: number,
    mat: TrophyMatId,
    part: TrophyPartId = 0,
    transform?: MatTransform,
  ): this {
    const uCount = Math.max(6, Math.floor(uSegs))
    const vCount = Math.max(4, Math.floor(vSegs))
    if (majorR <= 1e-5 || minorR <= 1e-5) return this
    const xf = compileTransform(transform)
    const base = this.vertexCount

    for (let i = 0; i < uCount; i++) {
      const u = (i / uCount) * Math.PI * 2
      const cu = Math.cos(u)
      const su = Math.sin(u)
      for (let j = 0; j < vCount; j++) {
        const v = (j / vCount) * Math.PI * 2
        const cv = Math.cos(v)
        const sv = Math.sin(v)
        const r = majorR + minorR * cv
        const p: Vec3 = [r * cu, minorR * sv, r * su]
        const n: Vec3 = [cv * cu, sv, cv * su]
        this.pushVert(applyPoint(xf, p), applyNormal(xf, n), i / uCount, j / vCount, mat, part)
      }
    }

    for (let i = 0; i < uCount; i++) {
      const ni = (i + 1) % uCount
      for (let j = 0; j < vCount; j++) {
        const nj = (j + 1) % vCount
        const v00 = base + i * vCount + j
        const v10 = base + ni * vCount + j
        const v11 = base + ni * vCount + nj
        const v01 = base + i * vCount + nj
        this.pushTriIndices(v00, v01, v11, xf.flipWinding)
        this.pushTriIndices(v00, v11, v10, xf.flipWinding)
      }
    }
    return this
  }

  /**
   * Solid cylinder / tapered frustum / cone from `p0` to `p1`.
   */
  addCylinder(
    p0: Vec3,
    p1: Vec3,
    r0: number,
    r1: number,
    segs: number,
    mat: TrophyMatId,
    caps: boolean | { start?: boolean; end?: boolean } = true,
    opts: CylinderOpts = {},
  ): this {
    const axis = vSub(p1, p0)
    const len = vLen(axis)
    if (len < 1e-6) return this
    const sCount = Math.max(3, Math.floor(segs))
    const rad0 = Math.max(0, r0)
    const rad1 = Math.max(0, r1)
    if (rad0 <= 1e-5 && rad1 <= 1e-5) return this

    const capStart = typeof caps === 'boolean' ? caps : (caps.start ?? true)
    const capEnd = typeof caps === 'boolean' ? caps : (caps.end ?? true)
    const flat = opts.flat ?? false
    const part = opts.part ?? 0
    const xf = compileTransform(opts.transform)

    const T = vScale(axis, 1 / len)
    const ref: Vec3 = Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
    const N = vNorm(vCross(ref, T))
    const B = vNorm(vCross(T, N))

    const ring0: Vec3[] = new Array(sCount)
    const ring1: Vec3[] = new Array(sCount)
    const radialDirs: Vec3[] = new Array(sCount)
    for (let i = 0; i < sCount; i++) {
      const theta = (i / sCount) * Math.PI * 2
      const dir = vAdd(vScale(N, Math.cos(theta)), vScale(B, Math.sin(theta)))
      radialDirs[i] = dir
      ring0[i] = vAdd(p0, vScale(dir, rad0))
      ring1[i] = vAdd(p1, vScale(dir, rad1))
    }

    if (flat) {
      for (let i = 0; i < sCount; i++) {
        const ni = (i + 1) % sCount
        const u0 = i / sCount
        const u1 = (i + 1) / sCount
        if (rad0 <= 1e-5) {
          this.pushFlatTri(p0, ring1[ni], ring1[i], [(u0 + u1) * 0.5, 0], [u1, 1], [u0, 1], mat, part, xf)
        } else if (rad1 <= 1e-5) {
          this.pushFlatTri(ring0[i], ring0[ni], p1, [u0, 0], [u1, 0], [(u0 + u1) * 0.5, 1], mat, part, xf)
        } else {
          this.pushFlatQuad(
            ring0[i],
            ring0[ni],
            ring1[ni],
            ring1[i],
            [u0, 0],
            [u1, 0],
            [u1, 1],
            [u0, 1],
            mat,
            part,
            xf,
          )
        }
      }
    } else {
      const slopeT = (rad0 - rad1) / len
      if (rad0 <= 1e-5 || rad1 <= 1e-5) {
        // Smooth cone with per-segment apex normal matching bisector
        for (let i = 0; i < sCount; i++) {
          const ni = (i + 1) % sCount
          const u0 = i / sCount
          const u1 = (i + 1) / sCount
          const n0 = applyNormal(xf, vAdd(radialDirs[i], vScale(T, slopeT)))
          const n1 = applyNormal(xf, vAdd(radialDirs[ni], vScale(T, slopeT)))
          const nMid = vNorm(vAdd(n0, n1))
          if (rad0 <= 1e-5) {
            const iApex = this.pushVert(applyPoint(xf, p0), nMid, (u0 + u1) * 0.5, 0, mat, part)
            const iA = this.pushVert(applyPoint(xf, ring1[ni]), n1, u1, 1, mat, part)
            const iB = this.pushVert(applyPoint(xf, ring1[i]), n0, u0, 1, mat, part)
            this.pushTriIndices(iApex, iA, iB, xf.flipWinding)
          } else {
            const iA = this.pushVert(applyPoint(xf, ring0[i]), n0, u0, 0, mat, part)
            const iB = this.pushVert(applyPoint(xf, ring0[ni]), n1, u1, 0, mat, part)
            const iApex = this.pushVert(applyPoint(xf, p1), nMid, (u0 + u1) * 0.5, 1, mat, part)
            this.pushTriIndices(iA, iB, iApex, xf.flipWinding)
          }
        }
      } else {
        const base = this.vertexCount
        const stride = sCount + 1
        for (let i = 0; i <= sCount; i++) {
          const si = i % sCount
          const wn = applyNormal(xf, vAdd(radialDirs[si], vScale(T, slopeT)))
          this.pushVert(applyPoint(xf, ring0[si]), wn, i / sCount, 0, mat, part)
        }
        for (let i = 0; i <= sCount; i++) {
          const si = i % sCount
          const wn = applyNormal(xf, vAdd(radialDirs[si], vScale(T, slopeT)))
          this.pushVert(applyPoint(xf, ring1[si]), wn, i / sCount, 1, mat, part)
        }
        for (let i = 0; i < sCount; i++) {
          const v00 = base + i
          const v10 = v00 + 1
          const v01 = base + stride + i
          const v11 = v01 + 1
          this.pushTriIndices(v00, v10, v11, xf.flipWinding)
          this.pushTriIndices(v00, v11, v01, xf.flipWinding)
        }
      }
    }

    if (capStart && rad0 > 1e-5) {
      const wn = applyNormal(xf, vScale(T, -1))
      const cIdx = this.pushVert(applyPoint(xf, p0), wn, 0.5, 0.5, mat, part)
      const rim = this.vertexCount
      for (let i = 0; i < sCount; i++) {
        const theta = (i / sCount) * Math.PI * 2
        this.pushVert(
          applyPoint(xf, ring0[i]),
          wn,
          0.5 + 0.5 * Math.cos(theta),
          0.5 + 0.5 * Math.sin(theta),
          mat,
          part,
        )
      }
      for (let i = 0; i < sCount; i++) {
        this.pushTriIndices(cIdx, rim + ((i + 1) % sCount), rim + i, xf.flipWinding)
      }
    }
    if (capEnd && rad1 > 1e-5) {
      const wn = applyNormal(xf, T)
      const cIdx = this.pushVert(applyPoint(xf, p1), wn, 0.5, 0.5, mat, part)
      const rim = this.vertexCount
      for (let i = 0; i < sCount; i++) {
        const theta = (i / sCount) * Math.PI * 2
        this.pushVert(
          applyPoint(xf, ring1[i]),
          wn,
          0.5 + 0.5 * Math.cos(theta),
          0.5 + 0.5 * Math.sin(theta),
          mat,
          part,
        )
      }
      for (let i = 0; i < sCount; i++) {
        this.pushTriIndices(cIdx, rim + i, rim + ((i + 1) % sCount), xf.flipWinding)
      }
    }
    return this
  }

  /**
   * Precision-cut flat-faceted crystal gem or cathedral obelisk centered at `center`.
   * - When `topPeakRatio + botPeakRatio >= 0.98`, creates a brilliant bipyramid diamond.
   * - Otherwise creates a faceted prism shaft between `botPeakRatio` and `1 - topPeakRatio`
   *   with pointed top/bottom crystal pyramids (or flat table cap if a ratio is `<= 0`).
   */
  addFacetedCrystal(
    center: Vec3,
    radiusX: number,
    radiusZ: number,
    height: number,
    sides: number,
    topPeakRatio: number,
    botPeakRatio: number,
    mat: TrophyMatId,
    opts: CrystalOpts = {},
  ): this {
    const sCount = Math.max(3, Math.floor(sides))
    if (radiusX <= 1e-5 || radiusZ <= 1e-5 || height <= 1e-5) return this

    const topR = Math.max(0, Math.min(1, topPeakRatio))
    const botR = Math.max(0, Math.min(1, botPeakRatio))
    const halfH = height * 0.5
    const profile: Array<[number, number]> = []

    const sumR = topR + botR
    if (sumR >= 0.98) {
      const girdleY = -halfH + height * (botR / Math.max(1e-5, sumR))
      if (botR > 1e-4) profile.push([0, -halfH])
      profile.push([1, girdleY])
      if (topR > 1e-4) profile.push([0, halfH])
    } else {
      const yLow = -halfH + height * botR
      const yHigh = halfH - height * topR
      if (botR > 1e-4) profile.push([0, -halfH])
      profile.push([1, yLow])
      profile.push([1, yHigh])
      if (topR > 1e-4) profile.push([0, halfH])
    }

    const baseT = opts.transform
    const mergedTransform: MatTransform = {
      scale: baseT?.scale,
      rotateX: baseT?.rotateX,
      rotateY: baseT?.rotateY,
      rotateZ: baseT?.rotateZ,
      translate: [
        center[0] + (baseT?.translate?.[0] ?? 0),
        center[1] + (baseT?.translate?.[1] ?? 0),
        center[2] + (baseT?.translate?.[2] ?? 0),
      ],
    }

    return this.addLathe(profile, sCount, mat, {
      flat: true,
      rxScale: radiusX,
      rzScale: radiusZ,
      angleOffset: opts.angleOffset ?? Math.PI / sCount,
      capBottom: botR <= 1e-4,
      capTop: topR <= 1e-4,
      part: opts.part ?? 0,
      transform: mergedTransform,
    })
  }

  /**
   * Solid flat-faceted rectangular box centered at `center` (useful for clasps, headshells, ribs).
   */
  addBox(center: Vec3, size: Vec3, mat: TrophyMatId, opts: BoxOpts = {}): this {
    const hx = size[0] * 0.5
    const hy = size[1] * 0.5
    const hz = size[2] * 0.5
    if (hx <= 1e-5 || hy <= 1e-5 || hz <= 1e-5) return this
    const part = opts.part ?? 0
    const xf = compileTransform(opts.transform, center)

    const faces: Array<[Vec3, Vec3, Vec3, Vec3]> = [
      // +Z front
      [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]],
      // -Z back
      [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]],
      // +X right
      [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]],
      // -X left
      [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]],
      // +Y top
      [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]],
      // -Y bottom
      [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]],
    ]
    for (const [a, b, c, d] of faces) {
      this.pushFlatQuad(a, b, c, d, [0, 0], [1, 0], [1, 1], [0, 1], mat, part, xf)
    }
    return this
  }

  /**
   * Solid UV sphere centered at `center` (ideal for pearl beads, finial knobs, hinge joints).
   */
  addSphere(
    center: Vec3,
    radius: number,
    latSegs: number,
    lonSegs: number,
    mat: TrophyMatId,
    opts: SphereOpts = {},
  ): this {
    if (radius <= 1e-5) return this
    const lat = Math.max(3, Math.floor(latSegs))
    const lon = Math.max(4, Math.floor(lonSegs))
    const part = opts.part ?? 0
    const xf = compileTransform(opts.transform, center)
    const flat = opts.flat ?? false

    const rings: Vec3[][] = []
    for (let j = 1; j < lat; j++) {
      const phi = (j / lat) * Math.PI
      const sp = Math.sin(phi)
      const cp = Math.cos(phi)
      const ring: Vec3[] = []
      for (let i = 0; i < lon; i++) {
        const theta = (i / lon) * Math.PI * 2
        ring.push([radius * sp * Math.cos(theta), radius * cp, radius * sp * Math.sin(theta)])
      }
      rings.push(ring)
    }

    const topPole: Vec3 = [0, radius, 0]
    const botPole: Vec3 = [0, -radius, 0]

    if (flat) {
      const firstRing = rings[0]
      const lastRing = rings[rings.length - 1]
      for (let i = 0; i < lon; i++) {
        const ni = (i + 1) % lon
        const u0 = i / lon
        const u1 = (i + 1) / lon
        this.pushFlatTri(
          topPole,
          firstRing[ni],
          firstRing[i],
          [(u0 + u1) * 0.5, 0],
          [u1, 1 / lat],
          [u0, 1 / lat],
          mat,
          part,
          xf,
        )
        this.pushFlatTri(
          botPole,
          lastRing[i],
          lastRing[ni],
          [(u0 + u1) * 0.5, 1],
          [u0, 1 - 1 / lat],
          [u1, 1 - 1 / lat],
          mat,
          part,
          xf,
        )
      }
      for (let r = 0; r < rings.length - 1; r++) {
        const v0 = (r + 1) / lat
        const v1 = (r + 2) / lat
        for (let i = 0; i < lon; i++) {
          const ni = (i + 1) % lon
          const u0 = i / lon
          const u1 = (i + 1) / lon
          // Moving down from r to r+1 decreases Y, so outward CCW is (r, i) -> (r, ni) -> (r+1, ni) -> (r+1, i)
          this.pushFlatQuad(
            rings[r][i],
            rings[r][ni],
            rings[r + 1][ni],
            rings[r + 1][i],
            [u0, v0],
            [u1, v0],
            [u1, v1],
            [u0, v1],
            mat,
            part,
            xf,
          )
        }
      }
      return this
    }

    // Smooth sphere
    const stride = lon + 1
    const ringBase = this.vertexCount
    for (let r = 0; r < rings.length; r++) {
      const vCoord = (r + 1) / lat
      for (let i = 0; i <= lon; i++) {
        const lp = rings[r][i % lon]
        this.pushVert(applyPoint(xf, lp), applyNormal(xf, lp), i / lon, vCoord, mat, part)
      }
    }
    const topIdx = this.pushVert(applyPoint(xf, topPole), applyNormal(xf, [0, 1, 0]), 0.5, 0, mat, part)
    const botIdx = this.pushVert(applyPoint(xf, botPole), applyNormal(xf, [0, -1, 0]), 0.5, 1, mat, part)

    for (let i = 0; i < lon; i++) {
      this.pushTriIndices(topIdx, ringBase + i + 1, ringBase + i, xf.flipWinding)
      const lastBase = ringBase + (rings.length - 1) * stride
      this.pushTriIndices(botIdx, lastBase + i, lastBase + i + 1, xf.flipWinding)
    }
    for (let r = 0; r < rings.length - 1; r++) {
      const rowA = ringBase + r * stride
      const rowB = ringBase + (r + 1) * stride
      for (let i = 0; i < lon; i++) {
        this.pushTriIndices(rowA + i, rowA + i + 1, rowB + i + 1, xf.flipWinding)
        this.pushTriIndices(rowA + i, rowB + i + 1, rowB + i, xf.flipWinding)
      }
    }
    return this
  }

  /**
   * Finalize compacted typed arrays ready for WebGL 1 Uint16Array indexed rendering.
   */
  build(): TrophyMeshData {
    const rawCount = this.vertexCount
    const remap = new Int32Array(rawCount)
    remap.fill(-1)

    const outPos: number[] = []
    const outNorm: number[] = []
    const outUv: number[] = []
    const outMat: number[] = []
    const outPart: number[] = []
    const outIdx: number[] = new Array(this.indices.length)

    let nextVert = 0
    for (let k = 0; k < this.indices.length; k++) {
      const oldI = this.indices[k]
      let newI = remap[oldI]
      if (newI === -1) {
        newI = nextVert++
        remap[oldI] = newI
        outPos.push(this.positions[oldI * 3], this.positions[oldI * 3 + 1], this.positions[oldI * 3 + 2])
        outNorm.push(this.normals[oldI * 3], this.normals[oldI * 3 + 1], this.normals[oldI * 3 + 2])
        outUv.push(this.uvs[oldI * 2], this.uvs[oldI * 2 + 1])
        outMat.push(this.mats[oldI])
        outPart.push(this.parts[oldI])
      }
      outIdx[k] = newI
    }

    if (nextVert > 65535) {
      throw new Error(`Trophy mesh exceeds WebGL 1 Uint16Array limit: ${nextVert} vertices`)
    }

    return {
      positions: new Float32Array(outPos),
      normals: new Float32Array(outNorm),
      uvs: new Float32Array(outUv),
      mats: new Float32Array(outMat),
      parts: new Float32Array(outPart),
      indices: new Uint16Array(outIdx),
    }
  }
}

/**
 * Unified museum-grade 3-tier chamfered 8-sided obsidian & polished metal pedestal.
 * Spans `y ∈ [-0.58, -0.32]`, outer radius `0.342`, top mounting collar `0.236`,
 * with an inlaid luminous `MAT_ACCENT` light channel at `y ≈ -0.382`.
 */
export function addOctagonalPedestal(b: MeshBuilder): void {
  const octOffset = Math.PI / 8

  // Tier 1: Heavy chamfered 8-sided polished metal base plinth (-0.580 .. -0.510)
  b.addLathe(
    [
      [0.328, -0.58],
      [0.342, -0.568],
      [0.342, -0.534],
      [0.32, -0.514],
      [0.296, -0.51],
    ],
    8,
    MAT_METAL,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )

  // Mirror chrome transition collar separating plinth & obsidian waist
  b.addLathe(
    [
      [0.304, -0.512],
      [0.304, -0.502],
      [0.29, -0.496],
    ],
    8,
    MAT_CHROME,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )

  // Tier 2: Machined dark brushed obsidian waist (-0.498 .. -0.391)
  b.addLathe(
    [
      [0.288, -0.498],
      [0.276, -0.468],
      [0.268, -0.422],
      [0.278, -0.398],
      [0.264, -0.391],
    ],
    8,
    MAT_OBSIDIAN,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )

  // Inlaid luminous per-trophy accent light channel (y ≈ -0.382)
  b.addLathe(
    [
      [0.256, -0.392],
      [0.267, -0.387],
      [0.267, -0.376],
      [0.256, -0.371],
    ],
    8,
    MAT_ACCENT,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )

  // Tier 3: Overhanging beveled metal crown cornice (-0.372 .. -0.334)
  b.addLathe(
    [
      [0.26, -0.372],
      [0.286, -0.362],
      [0.286, -0.346],
      [0.262, -0.334],
    ],
    8,
    MAT_METAL,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )

  // Top mirror-chrome mounting deck collar (-0.335 .. -0.320, inner collar radius ~0.236)
  b.addLathe(
    [
      [0.256, -0.335],
      [0.246, -0.326],
      [0.236, -0.32],
    ],
    8,
    MAT_CHROME,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )
}

/**
 * Appends optional Tier 3 (part=2) & Tier 4 (part=3) delicate 3D orbital torus rings
 * centered at local origin in the XZ plane for shader-driven 3D precession.
 */
export function addOrbitalRings(b: MeshBuilder, primaryR = 0.55, secondaryR = 0.59): void {
  b.addTorus(primaryR, 0.01, 32, 8, MAT_METAL, 2)
  b.addTorus(secondaryR, 0.0085, 32, 8, MAT_CHROME, 3)
}
