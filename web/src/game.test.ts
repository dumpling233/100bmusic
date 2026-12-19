import { describe, expect, it } from 'vitest'
import {
  baseOdds,
  cardXP,
  chestPack,
  emptyStock,
  gainCard,
  gainXP,
  level,
  newGame,
  odds,
  packSizes,
  rarities,
  roll,
  shelfPacks,
  shelfSlot,
  type Pack,
} from './game'

function atLevel(lv: number) {
  return { ...newGame(), xp: (lv - 1) * 10, opened: 2, counts: { N: 1, R: 0, SR: 1, SSR: 0, UR: 0 } }
}

describe('音乐卡等级与体验', () => {
  it('独立新档持有十包基础包，状态不共享', () => {
    const game = newGame()
    expect(level(game)).toBe(1)
    expect(game.stock).toEqual({ ...emptyStock(), basic: 10 })
    game.stock.basic--
    gainCard(game, 'N')
    expect(newGame().stock.basic).toBe(10)
    expect(newGame().counts.N).toBe(0)
  })

  it('整包按张累积经验，升级保留溢出，跨级逐级给宝箱', () => {
    const game = newGame()
    for (const r of rarities) gainCard(game, r)
    expect(game.counts).toEqual({ N: 1, R: 1, SR: 1, SSR: 1, UR: 1 })
    expect(Object.values(cardXP)).toEqual([1, 2, 5, 10, 32])
    expect(game.xp).toBe(50)
    expect(game.chests).toBe(5)
    expect(level(game)).toBe(6)
    expect(game.opened).toBe(0)
    gainXP(game, 39)
    expect(level(game)).toBe(9)
    gainCard(game, 'UR')
    expect(level(game)).toBe(13)
    expect(game.xp).toBe(121)
    expect(game.chests).toBe(12)
    expect(game.stock.gold).toBe(1)
  })

  it('黄金包里程碑按跨越次数计算，不重复或漏发', () => {
    const game = newGame()
    gainXP(game, 89)
    expect(game.stock.gold).toBe(0)
    gainXP(game, 1)
    expect(game.stock.gold).toBe(1)
    gainXP(game, 0)
    expect(game.stock.gold).toBe(1)
    gainXP(game, 900)
    expect(level(game)).toBe(100)
    expect(game.stock.gold).toBe(6)
    gainXP(game, 499)
    expect(game.stock.gold).toBe(6)
    gainXP(game, 501)
    expect(level(game)).toBe(200)
    expect(game.stock.gold).toBe(8)
    expect(game.chests).toBe(199)
    expect(() => gainXP(game, -1)).toThrow()
  })
})

describe('下一张概率', () => {
  it('标准值保留基础概率，不随首张保护、新手加成和首次 UR 保护变化', () => {
    const game = newGame()
    expect(baseOdds(game, 'basic').N).toBeCloseTo(40000 / 50421, 12)
    expect(baseOdds(game, 'mix')).toEqual(baseOdds(game, 'theme'))
    game.opened = 5
    expect(baseOdds(game, 'basic').R).toBeLessThan(odds(game, 'basic').R)
    game.xp = 990
    game.urMisses = 499
    expect(baseOdds(game, 'rare').UR).toBe(1 / 611)
    expect(odds(game, 'rare').UR).toBe(1)
    expect(baseOdds(game, 'gold')).toEqual(odds(game, 'gold'))
  })

  it('首张普通卡为 N，即使一包多张也只限定第一张', () => {
    const game = newGame()
    for (const pack of ['basic', 'mix', 'theme'] as const) {
      expect(odds(game, pack)).toEqual({ N: 1, R: 0, SR: 0, SSR: 0, UR: 0 })
      expect(roll(game, pack, () => 0.999999)).toBe('N')
    }
    gainCard(game, 'N')
    expect(odds(game, 'mix').N).toBeCloseTo(40000 / 50421, 12)
    expect(odds(game, 'basic').R).toBeCloseTo(10000 / 50421, 12)
    expect(odds(game, 'theme').UR).toBeCloseTo(1 / 50421, 12)
  })

  it('等级插值的两个端点及百级后的渐近增长', () => {
    const initial = odds(atLevel(1), 'basic')
    const middle = odds(atLevel(50), 'basic')
    const hundred = odds(atLevel(100), 'basic')
    expect(hundred.R).toBeCloseTo(500 / 1611, 12)
    expect(hundred.SR).toBeCloseTo(100 / 1611, 12)
    expect(hundred.SSR).toBeCloseTo(10 / 1611, 12)
    expect(hundred.UR).toBeCloseTo(1 / 1611, 12)
    expect(middle.UR).toBeGreaterThan(initial.UR)
    expect(middle.UR).toBeLessThan(hundred.UR)
    expect(odds(atLevel(200), 'basic').UR).toBeCloseTo(0.8 * hundred.UR + 0.2 * 0.001, 12)
    const horizon = odds(atLevel(1e10), 'basic')
    expect(horizon.SR).toBeCloseTo(0.1, 8)
    expect(horizon.SSR).toBeCloseTo(0.01, 8)
    expect(horizon.UR).toBeCloseTo(0.001, 8)
  })

  it('第三包开始提升首次 R+ 和 SR+，同包中获得后立即取消对应提升', () => {
    const game = newGame()
    gainCard(game, 'N')
    game.opened++
    const normal = odds(game, 'theme')
    gainCard(game, 'N')
    game.opened++
    expect(odds(game, 'theme').R).toBeCloseTo(normal.R + 0.2, 12)
    expect(odds(game, 'theme').SR).toBeCloseTo(normal.SR + 0.02, 12)
    gainCard(game, 'R')
    expect(odds(game, 'theme').R).toBe(normal.R)
    expect(odds(game, 'theme').SR).toBeCloseTo(normal.SR + 0.02, 12)
    gainCard(game, 'SR')
    expect(odds(game, 'theme')).toEqual(normal)
    const late = { ...newGame(), opened: 90 }
    const boosted = odds(late, 'mix')
    expect(boosted.SR).toBe(0.5)
    expect(boosted.R).toBeLessThan(0.5)
    expect(boosted.N).toBe(0)
    gainCard(late, 'SSR')
    expect(odds(late, 'mix')).toEqual(odds(atLevel(2), 'mix'))
  })

  it('特种包使用独立分布，未受首张与低等级提升影响', () => {
    const game = newGame()
    expect(odds(game, 'rare').R).toBe(500 / 611)
    expect(odds(game, 'mega')).toEqual(odds(game, 'rare'))
    expect(odds(game, 'studio').UR).toBe(1 / 111)
    expect(odds(game, 'gold')).toEqual({ N: 0, R: 0, SR: 0, SSR: 0.95, UR: 0.05 })
    expect(roll(game, 'gold', () => 0.95)).toBe('UR')
    expect(roll(game, 'studio', () => 0)).toBe('SR')
    expect(roll(game, 'rare', () => 0)).toBe('R')
    expect(game).toEqual(newGame())
  })

  it('达到百级之后才累计，黄金包不计未中次数，首次 UR 后永久结束', () => {
    const game = atLevel(99)
    gainCard(game, 'SSR')
    expect(level(game)).toBe(100)
    expect(game.urMisses).toBe(0)
    gainCard(game, 'N')
    expect(odds(game, 'basic').UR).toBeCloseTo(1 / 1611 + 0.002, 12)
    expect(odds(game, 'rare').UR).toBeCloseTo(1 / 611 + 0.002, 12)
    gainCard(game, 'SSR', 'gold')
    expect(game.urMisses).toBe(1)
    game.urMisses = 498
    expect(odds(game, 'basic').UR).toBeLessThan(1)
    gainCard(game, 'R')
    expect(odds(game, 'gold').UR).toBe(0.05)
    expect(odds(game, 'basic').UR).toBe(1)
    expect(roll(game, 'rare', () => 0)).toBe('UR')
    gainCard(game, 'UR')
    expect(game.urMisses).toBe(0)
    gainCard(game, 'SSR')
    expect(game.urMisses).toBe(0)
    expect(odds(game, 'basic').UR).toBeLessThan(0.001)
  })

  it('所有卡包在等级和进度边界均为非负归一化概率，采样区间与显示一致', () => {
    for (const lv of [1, 2, 99, 100, 101, 200, 10000]) {
      for (const pack of Object.keys(packSizes) as Pack[]) {
        for (const misses of [0, 1, 250, 498, 499]) {
          const game = { ...newGame(), xp: (lv - 1) * 10, opened: 40, urMisses: misses }
          const p = odds(game, pack)
          let sum = 0
          for (const r of rarities) {
            expect(p[r]).toBeGreaterThanOrEqual(0)
            if (p[r] > 0) expect(roll(game, pack, () => sum + p[r] / 2)).toBe(r)
            sum += p[r]
          }
          expect(sum).toBeCloseTo(1, 12)
        }
      }
    }
  })
})

describe('免费补给', () => {
  it('升级宝箱按固定区间发放一包，覆盖规格、主题与流派年代包', () => {
    const points = [0, 0.29999, 0.3, 0.45, 0.55, 0.74, 0.75, 0.9, 0.95, 0.9999]
    expect(points.map((p) => chestPack(() => p))).toEqual([
      'basic', 'basic', 'mix', 'rare', 'mandarin', 'jpop', 'rock', 'studio', 'gold', 'gold',
    ])
  })

  it('货架每刻钟更新一次，时段内六个位置稳定且互不重复，覆盖三大维度', () => {
    expect(shelfSlot(899999)).toBe(0)
    expect(shelfSlot(900000)).toBe(1)
    const shelf = shelfPacks(12345)
    expect(shelf).toHaveLength(6)
    expect(new Set(shelf).size).toBe(6)
    expect(shelfPacks(12345)).toEqual(shelf)
    expect(shelfPacks(12346)).not.toEqual(shelf)
    shelf.pop()
    expect(shelfPacks(12345)).toHaveLength(6)
    for (let s = 100; s < 120; s++) {
      const row = shelfPacks(s)
      expect(new Set(row).size).toBe(6)
      expect(['mandarin', 'global', 'asia', 'scores', 'jpop']).toContain(row[2])
      expect(['mandarin', 'global', 'asia', 'scores', 'jpop']).toContain(row[3])
      expect(['rock', 'groove', 'acoustic', 'retro', 'fresh', 'album']).toContain(row[4])
      expect(['rock', 'groove', 'acoustic', 'retro', 'fresh', 'album']).toContain(row[5])
    }
  })
})
