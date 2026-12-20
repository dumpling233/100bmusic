import { expect, it } from 'vitest'
import { buildPouchGeometry, PACK_SEAM_Y } from './packMesh3d'

const mesh = buildPouchGeometry()
const { positions, normals, sides, seals, uvs, indices } = mesh
const vertices = Array.from(sides, (side, i) => {
  const [x, y, z] = positions.subarray(3 * i, 3 * i + 3)
  const [nx, ny, nz] = normals.subarray(3 * i, 3 * i + 3)
  return { x, y, z, nx, ny, nz, side, seal: seals[i], u: uvs[2 * i], key: [x, y, z].join(',') }
})
const triangles = Array.from({ length: indices.length / 3 }, (_, i) =>
  [0, 1, 2].map((j) => vertices[indices[i * 3 + j]]),
)

it('复用同一份静态网格，所有顶点属性和 WebGL 16 位索引有效', () => {
  expect(buildPouchGeometry()).toBe(mesh)
  expect(indices).toBeInstanceOf(Uint16Array)
  expect(indices.length % 3).toBe(0)
  expect(indices.every((i) => i < vertices.length)).toBe(true)
  expect(new Set(indices).size).toBe(vertices.length)
  expect(positions.length).toBe(vertices.length * 3)
  expect(normals.length).toBe(positions.length)
  expect(uvs.length).toBe(vertices.length * 2)
  expect(seals.length).toBe(vertices.length)
  expect([positions, normals, uvs].every((buffer) => buffer.every(Number.isFinite))).toBe(true)
})

it('未撕开时按精确位置合并顶点，每条边恰有两个反向相邻面，包含齿尖和撕口', () => {
  // 材质、法线或撕条属性不同可以共用同一位置，不能用原始索引判定裂缝。
  const edges = new Set<string>()
  for (const [a, b, c] of triangles) {
    edges.add(a.key + '>' + b.key)
    edges.add(b.key + '>' + c.key)
    edges.add(c.key + '>' + a.key)
  }
  expect(edges.size).toBe(indices.length)
  for (const edge of edges) {
    const [a, b] = edge.split('>')
    if (!edges.has(b + '>' + a)) throw new Error('未闭合的边 ' + edge)
  }
})

it('正背面、左右侧壁和上下锯齿封边均有面积且朝外，封边使用独立材质', () => {
  const rims = new Set<string>()
  for (const [a, b, c] of triangles) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z
    const ex = c.x - a.x, ey = c.y - a.y, ez = c.z - a.z
    if (a.side === b.side && b.side === c.side) {
      if ((dx * ey - dy * ex) * a.side <= 0) throw new Error('正背面绕序错误或退化 ' + a.key)
      continue
    }
    rims.add([a.nx, a.ny].join(','))
    const area = a.nx * (dy * ez - dz * ey) + a.ny * (dz * ex - dx * ez)
    if (area <= 0 || a.nx * a.x + a.ny * a.y <= 0) throw new Error('封边绕序错误或退化 ' + a.key)
    if (![a, b, c].every((v) => v.nz === 0 && v.u < 0)) throw new Error('封边仍采样透明贴图 ' + a.key)
  }
  expect(rims).toEqual(new Set(['-1,0', '1,0', '0,-1', '0,1']))
})

it('撕条和包身不跨接三角形，封边与正背面使用相同的撕开和张口属性', () => {
  const seam = Math.fround(PACK_SEAM_Y)
  const faces = new Set(vertices.filter((v) => v.nz !== 0).map((v) => [v.key, v.side, v.seal].join('/')))
  expect(triangles.every(([a, b, c]) => a.seal === b.seal && b.seal === c.seal)).toBe(true)
  expect(vertices.every((v) => Math.abs(v.side) === 1 && v.side * v.z > 0)).toBe(true)
  expect(vertices.every((v) => (v.seal === 1 && v.y >= seam) || (v.seal === 0 && v.y <= seam))).toBe(true)
  expect(vertices.every((v) => faces.has([v.key, v.side, v.seal].join('/')))).toBe(true)
})
