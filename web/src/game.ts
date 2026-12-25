export const rarities = ['N', 'UC', 'R', 'SR', 'SSR', 'UR', 'SP', 'SSP', 'SEC'] as const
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
  openedByPack: Record<Pack, number>
  counts: Record<Rarity, number>
  urMisses: number
  chests: number
  stock: Record<StockPack, number>
  supplyAt: number
  goldSupplyAt: number
  tickets: number
  shelfSlot: number
  shelfTaken: number[]
  trophies: string[]
  melodyCount: number
}

export const GOLD_SUPPLY_LEVEL = 10
export const GOLD_SUPPLY_COOLDOWN_MS = 60 * 60_000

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

export const packRecycleValue: Record<StockPack, number> = {
  basic: 1,
  mix: 3,
  rare: 3,
  studio: 4,
  mega: 8,
  gold: 10,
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
}

export const packExchangeCost: Record<StockPack, number> = {
  basic: 2,
  mix: 4,
  rare: 4,
  studio: 6,
  mega: 10,
  gold: 12,
  mandarin: 4,
  global: 4,
  asia: 4,
  scores: 4,
  jpop: 4,
  rock: 4,
  groove: 4,
  acoustic: 4,
  retro: 4,
  fresh: 4,
  album: 4,
}

export const cardXP: Record<Rarity, number> = {
  N: 1,
  UC: 1,
  R: 2,
  SR: 5,
  SSR: 10,
  UR: 20,
  SP: 28,
  SSP: 32,
  SEC: 32,
}

export function emptyCounts(): Record<Rarity, number> {
  return { N: 0, UC: 0, R: 0, SR: 0, SSR: 0, UR: 0, SP: 0, SSP: 0, SEC: 0 }
}

export function isURPlus(r: Rarity) {
  return r === 'UR' || r === 'SP' || r === 'SSP' || r === 'SEC'
}

export function hasURPlus(counts: Record<Rarity, number>) {
  return counts.UR + counts.SP + counts.SSP + counts.SEC > 0
}

export function hasSRPlus(counts: Record<Rarity, number>) {
  return counts.SR + counts.SSR + hasURPlusCount(counts) > 0
}

export function hasRPlus(counts: Record<Rarity, number>) {
  return counts.R + counts.SR + counts.SSR + hasURPlusCount(counts) > 0
}

function hasURPlusCount(counts: Record<Rarity, number>) {
  return counts.UR + counts.SP + counts.SSP + counts.SEC
}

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
    openedByPack: { ...emptyStock(), theme: 0 },
    counts: emptyCounts(),
    urMisses: 0,
    chests: 0,
    stock: { ...emptyStock(), basic: 10 },
    supplyAt: 0,
    goldSupplyAt: 0,
    tickets: 0,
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
  if (isURPlus(rarity)) game.urMisses = 0
  else if (pack !== 'gold' && level(game) >= 100 && !hasURPlus(game.counts)) game.urMisses++
  gainXP(game, cardXP[rarity])
}

function weighted(
  n: number,
  uc: number,
  r: number,
  sr: number,
  ssr: number,
  ur: number,
  sp: number,
  ssp: number,
  sec: number,
): Distribution {
  const total = n + uc + r + sr + ssr + ur + sp + ssp + sec
  return {
    N: n / total,
    UC: uc / total,
    R: r / total,
    SR: sr / total,
    SSR: ssr / total,
    UR: ur / total,
    SP: sp / total,
    SSP: ssp / total,
    SEC: sec / total,
  }
}

// 对齐 100B VTubers 九档成长曲线：Lv.1 -> Lv.100 指数平滑过渡，百级后渐近高阶上限。
const lv1Weights = [1000000, 500000, 300000, 15000, 600, 140, 35, 7, 1] as const
const lv100Weights = [12000, 9000, 9000, 2500, 240, 60, 20, 5, 1] as const

function ordinary(lv: number): Distribution {
  if (lv <= 100) {
    const t = Math.max(0, (lv - 1) / 99)
    const w = lv1Weights.map((start, i) => start * (lv100Weights[i] / start) ** t)
    return weighted(w[0], w[1], w[2], w[3], w[4], w[5], w[6], w[7], w[8])
  }
  const at100 = weighted(
    lv100Weights[0],
    lv100Weights[1],
    lv100Weights[2],
    lv100Weights[3],
    lv100Weights[4],
    lv100Weights[5],
    lv100Weights[6],
    lv100Weights[7],
    lv100Weights[8],
  )
  const t = (lv - 100) / (lv + 300)
  const SR = (1 - t) * at100.SR + t * 0.1
  const SSR = (1 - t) * at100.SSR + t * 0.011
  const UR = (1 - t) * at100.UR + t * 0.003
  const SP = (1 - t) * at100.SP + t * 0.001
  const SSP = (1 - t) * at100.SSP + t * 0.00025
  const SEC = (1 - t) * at100.SEC + t * 0.00005
  const rest = 1 - SR - SSR - UR - SP - SSP - SEC
  return { N: rest * 0.4, UC: rest * 0.3, R: rest * 0.3, SR, SSR, UR, SP, SSP, SEC }
}

function isOrdinaryPack(pack: Pack) {
  return pack === 'basic' || pack === 'mix' || pack === 'theme'
}

export function baseOdds(game: Game, pack: Pack): Distribution {
  if (isOrdinaryPack(pack)) return ordinary(level(game))
  // 对齐 100B VTubers 录音室/黄金/稀有(R+)精确权重：
  // R+: 25000/5000/400/100/40/10/1 (R 81.830%, SR 16.366%, SSR 1.309%, UR 0.327%, SP 0.131%, SSP 0.033%, SEC 0.003%)
  // 黄金: SSR 80% / UR 20%
  if (pack === 'studio') return weighted(0, 0, 0, 5000, 400, 100, 40, 10, 1)
  if (pack === 'gold') return weighted(0, 0, 0, 0, 80, 20, 0, 0, 0)
  return weighted(0, 0, 25000, 5000, 400, 100, 40, 10, 1)
}

function initialOdds(game: Game, pack: Pack): Distribution {
  const base = baseOdds(game, pack)
  if (!isOrdinaryPack(pack)) return base
  const { counts, opened } = game
  if (opened === 0 && rarities.every((r) => !counts[r])) return weighted(1, 0, 0, 0, 0, 0, 0, 0, 0)

  if (opened < 2 || hasSRPlus(counts)) return base

  // 第三包开始提升未收集的首张 R+、SR+。先保留高阶份额，剩余空间按比例分配给 N 与 UC。
  const steps = opened - 1
  const SR = Math.min(0.5, base.SR + steps * 0.02)
  const highTail = base.SSR + base.UR + base.SP + base.SSP + base.SEC
  const room = Math.max(0, 1 - highTail - SR)
  const R = Math.min(room, hasRPlus(counts) ? base.R : Math.min(0.8, base.R + steps * 0.2))
  const lowRoom = Math.max(0, room - R)
  const lowSum = base.N + base.UC
  const N = lowSum > 0 ? lowRoom * (base.N / lowSum) : lowRoom
  const UC = lowRoom - N
  return { ...base, N, UC, R, SR }
}

export function odds(game: Game, pack: Pack): Distribution {
  const base = initialOdds(game, pack)
  if (pack === 'gold' || level(game) < 100 || hasURPlus(game.counts) || !game.urMisses) return base
  const baseHigh = base.UR + base.SP + base.SSP + base.SEC
  const targetHigh = game.urMisses >= 499 ? 1 : Math.min(1, baseHigh + game.urMisses / 500)
  const lowScale = baseHigh < 1 ? (1 - targetHigh) / (1 - baseHigh) : 0
  const highScale = baseHigh > 0 ? targetHigh / baseHigh : 0
  return {
    N: base.N * lowScale,
    UC: base.UC * lowScale,
    R: base.R * lowScale,
    SR: base.SR * lowScale,
    SSR: base.SSR * lowScale,
    UR: baseHigh > 0 ? base.UR * highScale : targetHigh,
    SP: base.SP * highScale,
    SSP: base.SSP * highScale,
    SEC: base.SEC * highScale,
  }
}

export function roll(game: Game, pack: Pack, random: () => number = Math.random): Rarity {
  const chances = odds(game, pack)
  const point = random()
  let end = 0
  for (const rarity of rarities) {
    end += chances[rarity]
    if (point < end) return rarity
  }
  return 'SEC'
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

export function marketClaimableCount(game: Game, now = Date.now()): number {
  let count = 0
  if (now >= game.supplyAt) count++
  if (level(game) >= GOLD_SUPPLY_LEVEL && now >= game.goldSupplyAt) count++
  if (level(game) >= 2) {
    const slot = shelfSlot(now)
    const taken = slot === game.shelfSlot ? game.shelfTaken.length : 0
    count += Math.max(0, 6 - taken)
  }
  return count
}
