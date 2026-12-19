import { describe, expect, it } from 'vitest'
import {
  baseOdds,
  cardXP,
  chestPack,
  emptyCounts,
  emptyStock,
  gainCard,
  gainXP,
  GOLD_SUPPLY_LEVEL,
  level,
  marketClaimableCount,
  newGame,
  odds,
  packExchangeCost,
  packRecycleValue,
  packSizes,
  rarities,
  roll,
  shelfPacks,
  shelfSlot,
  type Pack,
} from './game'

function atLevel(lv: number) {
  return {
    ...newGame(),
    xp: (lv - 1) * 10,
    opened: 2,
    counts: { ...emptyCounts(), N: 1, SR: 1 },
  }
}

describe('音乐卡九档等级与体验', () => {
  it('独立新档持有十包基础包、零兑换券与完整九档计数，状态不共享', () => {
    const game = newGame()
    expect(level(game)).toBe(1)
    expect(game.stock).toEqual({ ...emptyStock(), basic: 10 })
    expect(game.tickets).toBe(0)
    expect(game.goldSupplyAt).toBe(0)
    game.stock.basic--
    gainCard(game, 'N')
    expect(newGame().stock.basic).toBe(10)
    expect(newGame().counts.N).toBe(0)
  })

  it('整包按九档累积经验，升级保留溢出，跨级逐级给宝箱与黄金包里程碑', () => {
    const game = newGame()
    for (const r of rarities) gainCard(game, r)
    expect(game.counts).toEqual({ N: 1, UC: 1, R: 1, SR: 1, SSR: 1, UR: 1, SP: 1, SSP: 1, SEC: 1 })
    expect(Object.values(cardXP)).toEqual([1, 1, 2, 5, 10, 20, 28, 32, 32])
    expect(game.xp).toBe(131)
    expect(game.chests).toBe(13)
    expect(level(game)).toBe(14)
    expect(game.stock.gold).toBe(1)
    expect(game.opened).toBe(0)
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

describe('九档下一张概率（对齐 100B VTubers）', () => {
  it('标准值保留基础概率，不随首张保护、新手加成和首次 UR+ 保护变化', () => {
    const game = newGame()
    expect(baseOdds(game, 'basic').N).toBeCloseTo(1000000 / 1815783, 12)
    expect(baseOdds(game, 'mix')).toEqual(baseOdds(game, 'theme'))
    game.opened = 5
    expect(baseOdds(game, 'basic').R).toBeLessThan(odds(game, 'basic').R)
    game.xp = 990
    game.urMisses = 499
    expect(baseOdds(game, 'rare').SEC).toBeCloseTo(1 / 30551, 12)
    const pity = odds(game, 'rare')
    expect(pity.UR + pity.SP + pity.SSP + pity.SEC).toBeCloseTo(1, 12)
    expect(pity.R).toBe(0)
    expect(baseOdds(game, 'gold')).toEqual(odds(game, 'gold'))
  })

  it('首张普通卡为 N，即使一包多张也只限定第一张', () => {
    const game = newGame()
    for (const pack of ['basic', 'mix', 'theme'] as const) {
      expect(odds(game, pack)).toEqual({
        N: 1,
        UC: 0,
        R: 0,
        SR: 0,
        SSR: 0,
        UR: 0,
        SP: 0,
        SSP: 0,
        SEC: 0,
      })
      expect(roll(game, pack, () => 0.999999)).toBe('N')
    }
    gainCard(game, 'N')
    expect(odds(game, 'mix').N).toBeCloseTo(1000000 / 1815783, 12)
    expect(odds(game, 'basic').UC).toBeCloseTo(500000 / 1815783, 12)
    expect(odds(game, 'theme').SEC).toBeCloseTo(1 / 1815783, 12)
  })

  it('等级插值的两个端点及百级后的渐近增长', () => {
    const initial = odds(atLevel(1), 'basic')
    const middle = odds(atLevel(50), 'basic')
    const hundred = odds(atLevel(100), 'basic')
    expect(hundred.SR).toBeCloseTo(2500 / 32826, 12)
    expect(hundred.SSR).toBeCloseTo(240 / 32826, 12)
    expect(hundred.UR).toBeCloseTo(60 / 32826, 12)
    expect(hundred.SP).toBeCloseTo(20 / 32826, 12)
    expect(hundred.SSP).toBeCloseTo(5 / 32826, 12)
    expect(hundred.SEC).toBeCloseTo(1 / 32826, 12)
    expect(middle.UR).toBeGreaterThan(initial.UR)
    expect(middle.UR).toBeLessThan(hundred.UR)
    expect(odds(atLevel(200), 'basic').UR).toBeCloseTo(0.8 * hundred.UR + 0.2 * 0.003, 12)
    const horizon = odds(atLevel(1e10), 'basic')
    expect(horizon.SR).toBeCloseTo(0.1, 8)
    expect(horizon.SSR).toBeCloseTo(0.011, 8)
    expect(horizon.UR).toBeCloseTo(0.003, 8)
    expect(horizon.SP).toBeCloseTo(0.001, 8)
    expect(horizon.SSP).toBeCloseTo(0.00025, 8)
    expect(horizon.SEC).toBeCloseTo(0.00005, 8)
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
    expect(boosted.UC).toBe(0)
    gainCard(late, 'SSR')
    expect(odds(late, 'mix')).toEqual(odds(atLevel(2), 'mix'))
  })

  it('特种包对齐 100B VTubers 精确分布（R+ 25000/30551、黄金 80/20），未受新手提升影响', () => {
    const game = newGame()
    const rare = odds(game, 'rare')
    expect(rare.R).toBeCloseTo(25000 / 30551, 12)
    expect(rare.SR).toBeCloseTo(5000 / 30551, 12)
    expect(rare.SSR).toBeCloseTo(400 / 30551, 12)
    expect(rare.UR).toBeCloseTo(100 / 30551, 12)
    expect(rare.SP).toBeCloseTo(40 / 30551, 12)
    expect(rare.SSP).toBeCloseTo(10 / 30551, 12)
    expect(rare.SEC).toBeCloseTo(1 / 30551, 12)
    expect(odds(game, 'mega')).toEqual(rare)
    expect(odds(game, 'jpop')).toEqual(rare)
    expect(odds(game, 'studio').SR).toBeCloseTo(5000 / 5551, 12)
    expect(odds(game, 'studio').SEC).toBeCloseTo(1 / 5551, 12)
    expect(odds(game, 'gold')).toEqual({
      N: 0,
      UC: 0,
      R: 0,
      SR: 0,
      SSR: 0.8,
      UR: 0.2,
      SP: 0,
      SSP: 0,
      SEC: 0,
    })
    expect(roll(game, 'gold', () => 0.8)).toBe('UR')
    expect(roll(game, 'studio', () => 0)).toBe('SR')
    expect(roll(game, 'rare', () => 0)).toBe('R')
    expect(game).toEqual(newGame())
  })

  it('达到百级之后才累计，黄金包不计未中次数，首次获得 UR/SP/SSP/SEC 后永久结束', () => {
    const game = atLevel(99)
    gainCard(game, 'SSR')
    expect(level(game)).toBe(100)
    expect(game.urMisses).toBe(0)
    gainCard(game, 'N')
    const b1 = odds(game, 'basic')
    const baseHigh = (60 + 20 + 5 + 1) / 32826
    expect(b1.UR + b1.SP + b1.SSP + b1.SEC).toBeCloseTo(baseHigh + 0.002, 12)
    gainCard(game, 'SSR', 'gold')
    expect(game.urMisses).toBe(1)
    game.urMisses = 498
    const b498 = odds(game, 'basic')
    expect(b498.UR + b498.SP + b498.SSP + b498.SEC).toBeLessThan(1)
    gainCard(game, 'R')
    expect(odds(game, 'gold').UR).toBe(0.2)
    const b499 = odds(game, 'basic')
    expect(b499.UR + b499.SP + b499.SSP + b499.SEC).toBeCloseTo(1, 12)
    expect(['UR', 'SP', 'SSP', 'SEC']).toContain(roll(game, 'rare', () => 0))
    gainCard(game, 'SP')
    expect(game.urMisses).toBe(0)
    gainCard(game, 'SSR')
    expect(game.urMisses).toBe(0)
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

describe('免费补给、市场徽标与卡包兑换定价', () => {
  it('升级宝箱按固定区间发放一包，覆盖规格、主题与流派年代包', () => {
    const points = [0, 0.29999, 0.3, 0.45, 0.55, 0.74, 0.75, 0.9, 0.95, 0.9999]
    expect(points.map((p) => chestPack(() => p))).toEqual([
      'basic', 'basic', 'mix', 'rare', 'mandarin', 'jpop', 'rock', 'studio', 'gold', 'gold',
    ])
  })

  it('市场可领计数综合 5 分钟补给、2 级货架与 10 级黄金包补给', () => {
    const g = newGame()
    const now = 900_000 * 5
    // Lv.1: 只有基础包补给 = 1
    expect(marketClaimableCount(g, now)).toBe(1)
    // Lv.2: 基础包 + 6 格货架 = 7
    g.xp = 10
    expect(marketClaimableCount(g, now)).toBe(7)
    g.shelfSlot = shelfSlot(now)
    g.shelfTaken = [0, 1]
    expect(marketClaimableCount(g, now)).toBe(5)
    // Lv.10: 再加 1 黄金包补给 = 6
    g.xp = (GOLD_SUPPLY_LEVEL - 1) * 10
    expect(marketClaimableCount(g, now)).toBe(6)
    g.goldSupplyAt = now + 60_000
    g.supplyAt = now + 60_000
    expect(marketClaimableCount(g, now)).toBe(4)
  })

  it('所有库存卡包回收价值均严格低于兑换成本，避免无限刷券套利', () => {
    for (const k of Object.keys(packRecycleValue) as (keyof typeof packRecycleValue)[]) {
      expect(packRecycleValue[k]).toBeGreaterThan(0)
      expect(packExchangeCost[k]).toBeGreaterThan(packRecycleValue[k])
    }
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
