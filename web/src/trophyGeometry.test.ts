import { expect, it } from 'vitest'
import { trophies, trophyCategories } from './trophies'
import {
  TROPHY_HALF_DEPTH,
  TROPHY_HALF_SIZE,
  TROPHY_XY_SLICES,
  TROPHY_YZ_SLICES,
  buildTrophyGeometry,
} from './trophyMesh3d'
import { sculptureForCategory, trophyVisualSpec } from './trophyVisual'

const mesh = buildTrophyGeometry()
const { positions, normals, uvs, sides, parts, indices } = mesh

const vertices = Array.from(parts, (part, i) => {
  const [x, y, z] = positions.subarray(3 * i, 3 * i + 3)
  const [nx, ny, nz] = normals.subarray(3 * i, 3 * i + 3)
  const q = (v: number) => Math.round(v * 1e4)
  return {
    x,
    y,
    z,
    nx,
    ny,
    nz,
    u: uvs[2 * i],
    v: uvs[2 * i + 1],
    side: sides[i],
    part,
    key: `${q(x)},${q(y)},${q(z)}`,
  }
})

const triangles = Array.from({ length: indices.length / 3 }, (_, i) =>
  [0, 1, 2].map((j) => vertices[indices[i * 3 + j]]),
)

it('复用同一份静态独立立体 3D 雕塑网格，所有顶点属性与 WebGL 16 位索引有效', () => {
  expect(buildTrophyGeometry()).toBe(mesh)
  expect(indices).toBeInstanceOf(Uint16Array)
  expect(indices.length % 3).toBe(0)
  expect(indices.every((i) => i < vertices.length)).toBe(true)
  expect(new Set(indices).size).toBe(vertices.length)
  expect(positions.length).toBe(vertices.length * 3)
  expect(normals.length).toBe(positions.length)
  expect(uvs.length).toBe(vertices.length * 2)
  expect(sides.length).toBe(vertices.length)
  expect([positions, normals, uvs].every((b) => b.every(Number.isFinite))).toBe(true)
  expect(new Set(parts)).toEqual(new Set([0, 1, 2, 3]))
})

it('无玻璃盒且无额外底座：雕塑正背面、体素挤出切片与双 3D 闭合星环结构正确', () => {
  // Part 0: sculpted front (+1) & mirrored back (-1) domed caps spanning exact [-0.6, +0.6] and [0..1] UV
  const capVerts = vertices.filter((v) => v.part === 0)
  const frontCaps = capVerts.filter((v) => v.side > 0)
  const backCaps = capVerts.filter((v) => v.side < 0)
  expect(frontCaps.length).toBeGreaterThan(0)
  expect(backCaps.length).toBe(frontCaps.length)
  for (const v of capVerts) {
    expect(Math.abs(v.x)).toBeLessThanOrEqual(TROPHY_HALF_SIZE + 1e-5)
    expect(Math.abs(v.y)).toBeLessThanOrEqual(TROPHY_HALF_SIZE + 1e-5)
    expect(Math.abs(v.z)).toBeGreaterThanOrEqual(TROPHY_HALF_DEPTH - 1e-5)
    expect(v.u).toBeGreaterThanOrEqual(0)
    expect(v.u).toBeLessThanOrEqual(1)
    expect(v.v).toBeGreaterThanOrEqual(0)
    expect(v.v).toBeLessThanOrEqual(1)
  }

  // Part 1: XY depth extrusion slices + YZ side-profile ribs strictly inside +/-TROPHY_HALF_DEPTH
  const sliceTris = triangles.filter(([a]) => a.part === 1)
  expect(sliceTris.length).toBe((TROPHY_XY_SLICES + TROPHY_YZ_SLICES) * 4)
  for (const v of vertices.filter((vert) => vert.part === 1)) {
    expect(Math.abs(v.x)).toBeLessThanOrEqual(TROPHY_HALF_SIZE + 1e-5)
    expect(Math.abs(v.y)).toBeLessThanOrEqual(TROPHY_HALF_SIZE + 1e-5)
    expect(Math.abs(v.z)).toBeLessThan(TROPHY_HALF_DEPTH)
    expect(v.u).toBeGreaterThanOrEqual(0)
    expect(v.u).toBeLessThanOrEqual(1)
    expect(v.v).toBeGreaterThanOrEqual(0)
    expect(v.v).toBeLessThanOrEqual(1)
  }

  // Part 2 & 3: closed watertight 3D torus orbital rings
  for (const partId of [2, 3]) {
    const partTris = triangles.filter(([a, b, c]) => a.part === partId && b.part === partId && c.part === partId)
    expect(partTris.length).toBeGreaterThan(0)
    const edges = new Set<string>()
    for (const [a, b, c] of partTris) {
      edges.add(a.key + '>' + b.key)
      edges.add(b.key + '>' + c.key)
      edges.add(c.key + '>' + a.key)
    }
    expect(edges.size).toBe(partTris.length * 3)
    for (const edge of edges) {
      const [a, b] = edge.split('>')
      if (!edges.has(b + '>' + a)) {
        throw new Error(`Part ${partId} 存在未闭合边 ${edge}`)
      }
    }
  }
})

it('所有三角形面积为正、法线朝外，绘制顺序满足 3D 星环 -> 实体挤出层 -> 正背面抗锯齿雕塑', () => {
  // Draw order ranks: rings (2, 3) -> 0, extrusion core (1) -> 1, front/back caps (0) -> 2
  const stageRank = (part: number) => (part >= 2 ? 0 : part === 1 ? 1 : 2)
  let maxRankSeen = 0

  for (const [a, b, c] of triangles) {
    expect(a.part === b.part && b.part === c.part).toBe(true)
    const rank = stageRank(a.part)
    expect(rank).toBeGreaterThanOrEqual(maxRankSeen)
    maxRankSeen = rank

    const ux = b.x - a.x
    const uy = b.y - a.y
    const uz = b.z - a.z
    const vx = c.x - a.x
    const vy = c.y - a.y
    const vz = c.z - a.z
    const cx = uy * vz - uz * vy
    const cy = uz * vx - ux * vz
    const cz = ux * vy - uy * vx
    const area2 = Math.hypot(cx, cy, cz)
    expect(area2).toBeGreaterThan(1e-7)

    // Average vertex normal must agree with geometric outward triangle normal
    const anx = (a.nx + b.nx + c.nx) / 3
    const any = (a.ny + b.ny + c.ny) / 3
    const anz = (a.nz + b.nz + c.nz) / 3
    expect(cx * anx + cy * any + cz * anz).toBeGreaterThan(0)
  }
  expect(maxRankSeen).toBe(2)
})

it('6 大奖杯类别映射到 6 套独立 3D 雕塑贴图，64 枚奖杯均具唯一编号与合法金属档位', () => {
  const sculptures = new Set(trophyCategories.map((cat) => sculptureForCategory(cat)))
  expect(sculptures.size).toBe(6)

  const serials = new Set<string>()
  for (const t of trophies) {
    const spec = trophyVisualSpec(t, true)
    expect(sculptures.has(spec.sculpture)).toBe(true)
    expect(spec.artworkUrl).toContain(`trophies/trophy-${spec.sculpture}.webp`)
    expect(spec.serial).toMatch(/^NO\. \d{2} \/ 64$/)
    expect([1, 2, 3, 4]).toContain(spec.tier)
    serials.add(spec.serial)
  }
  expect(serials.size).toBe(trophies.length)
})
