import { expect, it } from 'vitest'
import { trophies, trophyCategories } from './trophies'
import { buildTrophyGeometry } from './trophyMesh3d'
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

it('复用同一份静态 3D 奖杯网格，所有顶点属性与 WebGL 16 位索引有效', () => {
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

it('水晶棱镜体、三层八角底座与双 3D 星环各自构成完全闭合流形，旋转 360° 零裂缝', () => {
  for (const partId of [0, 1, 2, 3]) {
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

it('所有三角形面积为正、法线朝外，侧壁采用独立金属边缘材质，且不透明部件先于水晶本体绘制', () => {
  let sawMonolith = false
  let rimTris = 0
  for (const [a, b, c] of triangles) {
    expect(a.part === b.part && b.part === c.part).toBe(true)
    if (a.part === 0) sawMonolith = true
    else expect(sawMonolith).toBe(false)

    const ux = b.x - a.x,
      uy = b.y - a.y,
      uz = b.z - a.z
    const vx = c.x - a.x,
      vy = c.y - a.y,
      vz = c.z - a.z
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

    if (a.part === 0 && a.u < 0) {
      expect(b.u < 0 && c.u < 0).toBe(true)
      rimTris++
    }
  }
  expect(rimTris).toBe(16) // 8 octagonal-arch bevel segments * 2 triangles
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
