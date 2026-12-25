import { expect, it } from 'vitest'
import { trophies, trophyCategories } from './trophies'
import {
  ALL_TROPHY_SCULPTURES,
  MAT_ACCENT,
  MAT_CHROME,
  MAT_CRYSTAL,
  MAT_METAL,
  MAT_OBSIDIAN,
  MAT_VINYL,
  TROPHY_DEFAULT_HOST_SCALE,
  buildTrophyGeometry,
  getTrophyGeometry,
  projectLocalPoint,
  trophyModelMatrix,
  trophyProjectionMatrix,
} from './trophyMesh3d'
import { sculptureForCategory, trophyVisualSpec } from './trophyVisual'

const VALID_MATS = new Set<number>([
  MAT_METAL,
  MAT_OBSIDIAN,
  MAT_CHROME,
  MAT_CRYSTAL,
  MAT_VINYL,
  MAT_ACCENT,
])

it('6 套立体 3D 奖杯雕塑均懒加载缓存，顶点属性、法线与 WebGL 16 位索引全部合法', () => {
  expect(ALL_TROPHY_SCULPTURES).toEqual(['open', 'pack', 'record', 'genre', 'melody', 'rarity'])
  expect(buildTrophyGeometry()).toBe(getTrophyGeometry('open'))

  for (const key of ALL_TROPHY_SCULPTURES) {
    const mesh = getTrophyGeometry(key)
    expect(getTrophyGeometry(key)).toBe(mesh)
    expect(buildTrophyGeometry(key)).toBe(mesh)

    const { positions, normals, uvs, mats, parts, indices } = mesh
    const vertCount = positions.length / 3
    expect(vertCount, `${key} 顶点数`).toBeGreaterThan(200)
    expect(vertCount, `${key} 顶点数不得超过 WebGL1 Uint16 上限`).toBeLessThanOrEqual(65535)
    expect(indices, `${key} 索引必须为 Uint16Array`).toBeInstanceOf(Uint16Array)
    expect(indices.length % 3).toBe(0)
    expect(indices.length / 3, `${key} 三角形数`).toBeGreaterThan(200)
    expect(normals.length).toBe(positions.length)
    expect(uvs.length).toBe(vertCount * 2)
    expect(mats.length).toBe(vertCount)
    expect(parts.length).toBe(vertCount)
    expect([positions, normals, uvs, mats, parts].every((buf) => buf.every(Number.isFinite))).toBe(true)

    const used = new Set<number>()
    for (let k = 0; k < indices.length; k++) {
      const idx = indices[k]
      expect(idx).toBeLessThan(vertCount)
      used.add(idx)
    }
    expect(used.size).toBe(vertCount)

    for (let i = 0; i < vertCount; i++) {
      const nLen = Math.hypot(normals[3 * i], normals[3 * i + 1], normals[3 * i + 2])
      expect(nLen).toBeCloseTo(1, 3)
      expect(VALID_MATS.has(mats[i])).toBe(true)
    }

    expect(new Set(parts)).toEqual(new Set([0, 2, 3]))
  }
})

it('6 套雕塑均具备真实 360° 立体 Z 轴厚度（非薄片立牌）与多材质结构，且全部三角形朝外绕序正确', () => {
  for (const key of ALL_TROPHY_SCULPTURES) {
    const { positions, normals, mats, parts, indices } = getTrophyGeometry(key)

    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    const bodyMats = new Set<number>()

    for (let i = 0; i < parts.length; i++) {
      if (parts[i] !== 0) continue
      const x = positions[3 * i]
      const y = positions[3 * i + 1]
      const z = positions[3 * i + 2]
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      if (z < minZ) minZ = z
      if (z > maxZ) maxZ = z
      bodyMats.add(mats[i])
    }

    // Genuine 3D Z-depth span proves solid 360° sculpture (not a 2.5D standee!)
    expect(maxZ - minZ, `${key} Z 轴立体纵深`).toBeGreaterThanOrEqual(0.42)
    expect(maxX - minX, `${key} X 轴跨度`).toBeGreaterThanOrEqual(0.45)
    expect(maxY - minY, `${key} Y 轴高度`).toBeGreaterThanOrEqual(0.95)
    expect(Math.max(Math.abs(minX), Math.abs(maxX)), `${key} X 边界`).toBeLessThanOrEqual(0.62)
    expect(Math.max(Math.abs(minY), Math.abs(maxY)), `${key} Y 边界`).toBeLessThanOrEqual(0.64)
    expect(Math.max(Math.abs(minZ), Math.abs(maxZ)), `${key} Z 边界`).toBeLessThanOrEqual(0.62)

    // Rich museum multi-material composition (>= 3 distinct MAT_* materials per sculpture)
    expect(bodyMats.size, `${key} 材质种类数`).toBeGreaterThanOrEqual(3)

    // Every triangle has positive area, consistent part ID, and strictly outward CCW winding
    for (let t = 0; t < indices.length; t += 3) {
      const i0 = indices[t]
      const i1 = indices[t + 1]
      const i2 = indices[t + 2]
      expect(parts[i0] === parts[i1] && parts[i1] === parts[i2]).toBe(true)

      const ax = positions[3 * i0]
      const ay = positions[3 * i0 + 1]
      const az = positions[3 * i0 + 2]
      const ux = positions[3 * i1] - ax
      const uy = positions[3 * i1 + 1] - ay
      const uz = positions[3 * i1 + 2] - az
      const vx = positions[3 * i2] - ax
      const vy = positions[3 * i2 + 1] - ay
      const vz = positions[3 * i2 + 2] - az

      const cx = uy * vz - uz * vy
      const cy = uz * vx - ux * vz
      const cz = ux * vy - uy * vx
      const area2 = Math.hypot(cx, cy, cz)
      expect(area2, `${key} 三角形 #${t / 3} 退化`).toBeGreaterThan(1e-7)

      const anx = (normals[3 * i0] + normals[3 * i1] + normals[3 * i2]) / 3
      const any = (normals[3 * i0 + 1] + normals[3 * i1 + 1] + normals[3 * i2 + 1]) / 3
      const anz = (normals[3 * i0 + 2] + normals[3 * i1 + 2] + normals[3 * i2 + 2]) / 3
      expect(cx * anx + cy * any + cz * anz, `${key} 三角形 #${t / 3} 法线反向`).toBeGreaterThan(0)
    }
  }
})

it('1:1 透视相机在任意 3D 深度下都保持列表缩略图 (1.0x) 与舞台 WebGL (1.24x) 亚像素对齐', () => {
  const bakeProj = trophyProjectionMatrix(1, 1)
  const liveProj = trophyProjectionMatrix(1, TROPHY_DEFAULT_HOST_SCALE)
  const model = trophyModelMatrix()

  for (const [x, y, z] of [
    [0.34, -0.58, 0.34],
    [-0.42, 0.48, 0.25],
    [0.26, 0.14, -0.32],
    [0.0, 0.56, 0.0],
  ]) {
    const pBake = projectLocalPoint(x, y, z, bakeProj, model)
    const pLive = projectLocalPoint(x, y, z, liveProj, model)
    expect(pLive.ndcX).toBeCloseTo(pBake.ndcX / TROPHY_DEFAULT_HOST_SCALE, 5)
    expect(pLive.ndcY).toBeCloseTo(pBake.ndcY / TROPHY_DEFAULT_HOST_SCALE, 5)
    expect(Math.abs(pBake.ndcX)).toBeLessThan(0.98)
    expect(Math.abs(pBake.ndcY)).toBeLessThan(0.98)
  }

  // Verify turntable Euler order (Rz * Rx * Ry): pitching top-down at any yaw keeps trophy upright (zero X lean)
  const tilted = trophyModelMatrix({ yaw: (40 * Math.PI) / 180, pitch: (34 * Math.PI) / 180, roll: 0 })
  // Local +Y axis (0, 1, 0) maps to column 1 = (tilted[4], tilted[5], tilted[6])
  expect(tilted[4]).toBeCloseTo(0, 6)
  expect(tilted[5]).toBeGreaterThan(0.8)
  expect(tilted[6]).toBeGreaterThan(0.5)
})

it('6 大奖杯类别映射到 6 套独立 3D 雕塑模型，64 枚奖杯均具唯一编号与合法金属档位', () => {
  const sculptures = new Set(trophyCategories.map((cat) => sculptureForCategory(cat)))
  expect(sculptures).toEqual(new Set(ALL_TROPHY_SCULPTURES))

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
