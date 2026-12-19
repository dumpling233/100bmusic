export const rarities = ['N', 'R', 'SR', 'SSR', 'UR'] as const
export type Rarity = (typeof rarities)[number]
export type Pack = 'basic' | 'mix' | 'rare' | 'studio' | 'gold' | 'mega' | 'theme'
export type StockPack = Exclude<Pack, 'theme'>
export type Melody = {
  id: number
  seed: number
  rarity: Rarity
  collectedAt: number
  favorite: boolean
}

type Distribution = Record<Rarity, number>

export type Game = {
  xp: number
  opened: number
  counts: Record<Rarity, number>
  urMisses: number
  chests: number
  stock: Record<StockPack, number>
  supplyAt: number
  shelfSlot: number
  shelfTaken: number[]
  trophies: string[]
  melodyCount: number
}

export const packSizes: Record<Pack, number> = {
  basic: 1,
  mix: 5,
  rare: 3,
  studio: 1,
  gold: 1,
  mega: 10,
  theme: 3,
}
export const cardXP: Record<Rarity, number> = { N: 1, R: 2, SR: 5, SSR: 10, UR: 32 }

export function newGame(): Game {
  return {
    xp: 0,
    opened: 0,
    counts: { N: 0, R: 0, SR: 0, SSR: 0, UR: 0 },
    urMisses: 0,
    chests: 0,
    stock: { basic: 10, mix: 0, rare: 0, studio: 0, gold: 0, mega: 0 },
    supplyAt: 0,
    shelfSlot: -1,
    shelfTaken: [],
    trophies: [],
    melodyCount: 0,
  }
}

export function level(game: Game) {
  return 1 + Math.floor(game.xp / 10)
}

function milestones(lv: number) {
  const early = [10, 20, 40, 60, 80, 100].filter((n) => n <= lv).length
  return early + Math.max(0, Math.floor((lv - 100) / 50))
}

export function gainXP(game: Game, amount: number) {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('经验必须为非负整数。')
  const before = level(game)
  game.xp += amount
  const after = level(game)
  game.chests += after - before
  game.stock.gold += milestones(after) - milestones(before)
}

// 先以本张发放前的等级处理计数，再入账经验。开包次数由调用方在整包末尾更新。
export function gainCard(game: Game, rarity: Rarity, pack: Pack = 'basic') {
  game.counts[rarity]++
  if (rarity === 'UR') game.urMisses = 0
  else if (pack !== 'gold' && level(game) >= 100 && !game.counts.UR) game.urMisses++
  gainXP(game, cardXP[rarity])
}

function weighted(n: number, r: number, sr: number, ssr: number, ur: number): Distribution {
  const total = n + r + sr + ssr + ur
  return { N: n / total, R: r / total, SR: sr / total, SSR: ssr / total, UR: ur / total }
}

function ordinary(lv: number): Distribution {
  if (lv <= 100) {
    const t = (lv - 1) / 99
    return weighted(40000 * 40 ** -t, 10000 * 20 ** -t, 400 * 4 ** -t, 20 * 2 ** -t, 1)
  }
  // 音乐版的百级后曲线。到 200 级走完与上限差距的 20%，N 与 R 保持 2:1。
  const t = (lv - 100) / (lv + 300)
  const SR = (1 - t) * (100 / 1611) + t * 0.1
  const SSR = (1 - t) * (10 / 1611) + t * 0.01
  const UR = (1 - t) / 1611 + t * 0.001
  const R = (1 - SR - SSR - UR) / 3
  return { N: 2 * R, R, SR, SSR, UR }
}

export function baseOdds(game: Game, pack: Pack): Distribution {
  if (pack === 'rare' || pack === 'mega') return weighted(0, 500, 100, 10, 1)
  if (pack === 'studio') return weighted(0, 0, 100, 10, 1)
  if (pack === 'gold') return weighted(0, 0, 0, 95, 5)
  return ordinary(level(game))
}

function initialOdds(game: Game, pack: Pack): Distribution {
  const base = baseOdds(game, pack)
  if (pack === 'rare' || pack === 'mega' || pack === 'studio' || pack === 'gold') return base
  const { counts, opened } = game
  if (opened === 0 && rarities.every((r) => !counts[r])) return weighted(1, 0, 0, 0, 0)

  if (opened < 2 || counts.SR || counts.SSR || counts.UR) return base

  // 第三包开始提升未收集的首张 R+、SR+。先保留高阶份额，剩余空间才给低阶。
  const steps = opened - 1
  const SR = Math.min(0.5, base.SR + steps * 0.02)
  const room = 1 - base.SSR - base.UR - SR
  const R = Math.min(room, counts.R ? base.R : Math.min(0.8, base.R + steps * 0.2))
  return { ...base, SR, R, N: room - R }
}

export function odds(game: Game, pack: Pack): Distribution {
  const base = initialOdds(game, pack)
  if (pack === 'gold' || level(game) < 100 || game.counts.UR || !game.urMisses) return base
  const UR = game.urMisses >= 499 ? 1 : Math.min(1, base.UR + game.urMisses / 500)
  const scale = (1 - UR) / (1 - base.UR)
  return { N: base.N * scale, R: base.R * scale, SR: base.SR * scale, SSR: base.SSR * scale, UR }
}

export function roll(game: Game, pack: Pack, random: () => number = Math.random): Rarity {
  const chances = odds(game, pack)
  const point = random()
  let end = 0
  for (const rarity of rarities) {
    end += chances[rarity]
    if (point < end) return rarity
  }
  return 'UR'
}

export function chestPack(random: () => number = Math.random): StockPack {
  const point = random()
  if (point < 0.6) return 'basic'
  if (point < 0.8) return 'mix'
  if (point < 0.9) return 'rare'
  if (point < 0.95) return 'studio'
  return 'gold'
}

export function shelfSlot(now: number) {
  return Math.floor(now / 900000)
}

// 同一时段及位置决定同一包，刷新和跨标签页访问不会重置货架。
export function shelfPacks(slot: number): StockPack[] {
  return Array.from({ length: 6 }, (_, index) => {
    let n = slot * 6 + index + 1
    n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
    n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
    const point = ((n ^ (n >>> 16)) >>> 0) / 0x100000000
    if (point < 0.6) return 'mix'
    if (point < 0.84) return 'rare'
    if (point < 0.9) return 'studio'
    if (point < 0.96) return 'mega'
    return 'gold'
  })
}
