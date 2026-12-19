export const rarities = ['N', 'R', 'SR', 'SSR', 'UR'] as const
export type Rarity = (typeof rarities)[number]
export const scopedStockPacks = [
  'mandarin',
  'global',
  'asia',
  'scores',
  'jpop',
  'rock',
  'groove',
  'acoustic',
  'retro',
  'fresh',
  'album',
] as const
export type ScopedStockPack = (typeof scopedStockPacks)[number]
export type Pack = 'basic' | 'mix' | 'rare' | 'studio' | 'gold' | 'mega' | ScopedStockPack | 'theme'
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
  mandarin: 3,
  global: 3,
  asia: 3,
  scores: 3,
  jpop: 3,
  rock: 3,
  groove: 3,
  acoustic: 3,
  retro: 3,
  fresh: 3,
  album: 3,
  theme: 3,
}
export const cardXP: Record<Rarity, number> = { N: 1, R: 2, SR: 5, SSR: 10, UR: 32 }

export function emptyStock(): Record<StockPack, number> {
  return {
    basic: 0,
    mix: 0,
    rare: 0,
    studio: 0,
    gold: 0,
    mega: 0,
    mandarin: 0,
    global: 0,
    asia: 0,
    scores: 0,
    jpop: 0,
    rock: 0,
    groove: 0,
    acoustic: 0,
    retro: 0,
    fresh: 0,
    album: 0,
  }
}

export function newGame(): Game {
  return {
    xp: 0,
    opened: 0,
    counts: { N: 0, R: 0, SR: 0, SSR: 0, UR: 0 },
    urMisses: 0,
    chests: 0,
    stock: { ...emptyStock(), basic: 10 },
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

function isOrdinaryPack(pack: Pack) {
  return pack === 'basic' || pack === 'mix' || pack === 'theme'
}

export function baseOdds(game: Game, pack: Pack): Distribution {
  if (isOrdinaryPack(pack)) return ordinary(level(game))
  if (pack === 'studio') return weighted(0, 0, 100, 10, 1)
  if (pack === 'gold') return weighted(0, 0, 0, 95, 5)
  return weighted(0, 500, 100, 10, 1)
}

function initialOdds(game: Game, pack: Pack): Distribution {
  const base = baseOdds(game, pack)
  if (!isOrdinaryPack(pack)) return base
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

const themeShelfPool: readonly StockPack[] = ['mandarin', 'global', 'asia', 'scores', 'jpop']
const specialtyShelfPool: readonly StockPack[] = ['rock', 'groove', 'acoustic', 'retro', 'fresh', 'album']

export function chestPack(random: () => number = Math.random): StockPack {
  const point = random()
  if (point < 0.3) return 'basic'
  if (point < 0.45) return 'mix'
  if (point < 0.55) return 'rare'
  if (point < 0.75) {
    const idx = Math.min(themeShelfPool.length - 1, Math.floor(((point - 0.55) / 0.2) * themeShelfPool.length))
    return themeShelfPool[idx]
  }
  if (point < 0.9) {
    const idx = Math.min(
      specialtyShelfPool.length - 1,
      Math.floor(((point - 0.75) / 0.15) * specialtyShelfPool.length),
    )
    return specialtyShelfPool[idx]
  }
  if (point < 0.95) return 'studio'
  return 'gold'
}

export function shelfSlot(now: number) {
  return Math.floor(now / 900000)
}

function slotPoint(slot: number, index: number) {
  let n = slot * 6 + index + 1
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return ((n ^ (n >>> 16)) >>> 0) / 0x100000000
}

function pickDistinct(pool: readonly StockPack[], slot: number, firstIndex: number, secondIndex: number): [StockPack, StockPack] {
  const i1 = Math.floor(slotPoint(slot, firstIndex) * pool.length)
  const rest = pool.filter((_, idx) => idx !== i1)
  const i2 = Math.floor(slotPoint(slot, secondIndex) * rest.length)
  return [pool[i1], rest[i2]]
}

// 同一时段及位置决定同一包，刷新和跨标签页访问不会重置货架。
// 6 格分三组防重轮换：2 格规格/稀有度包 + 2 格主题/日音包 + 2 格流派/年代/整专包。
export function shelfPacks(slot: number): StockPack[] {
  const p0 = slotPoint(slot, 0)
  const p1 = slotPoint(slot, 1)
  const spec0: StockPack = p0 < 0.55 ? 'mix' : 'rare'
  let spec1: StockPack = p1 < 0.34 ? 'rare' : p1 < 0.62 ? 'studio' : p1 < 0.84 ? 'mega' : 'gold'
  if (spec1 === spec0) spec1 = 'studio'
  const [theme0, theme1] = pickDistinct(themeShelfPool, slot, 2, 3)
  const [special0, special1] = pickDistinct(specialtyShelfPool, slot, 4, 5)
  return [spec0, spec1, theme0, theme1, special0, special1]
}
