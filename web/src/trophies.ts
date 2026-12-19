import { gainXP, hasURPlus, type Game } from './game'

export const trophies = [
  { id: 'warmup', title: '唱针落下', note: '拆开第一个卡包', xp: 1, check: (g: Game) => g.opened >= 1 },
  { id: 'ten', title: '第一张合辑', note: '累计拆开 10 包', xp: 3, check: (g: Game) => g.opened >= 10 },
  { id: 'radio', title: '深夜电台', note: '累计拆开 50 包', xp: 8, check: (g: Game) => g.opened >= 50 },
  {
    id: 'a-side',
    title: '唱片架',
    note: '收藏 10 张真实录音',
    xp: 4,
    check: (_: Game, n: number) => n >= 10,
  },
  {
    id: 'store',
    title: '唱片行',
    note: '收藏 40 张真实录音',
    xp: 8,
    check: (_: Game, n: number) => n >= 40,
  },
  {
    id: 'museum',
    title: '黑胶博物馆',
    note: '收藏 200 张真实录音',
    xp: 15,
    check: (_: Game, n: number) => n >= 200,
  },
  {
    id: 'grand-hall',
    title: '千曲殿堂',
    note: '收藏 1000 张真实录音',
    xp: 25,
    check: (_: Game, n: number) => n >= 1000,
  },
  {
    id: 'studio',
    title: '小型工作室',
    note: '收藏 12 首原创旋律',
    xp: 4,
    check: (g: Game) => g.melodyCount >= 12,
  },
  {
    id: 'hundred',
    title: '百首曲集',
    note: '收藏 100 首原创旋律',
    xp: 10,
    check: (g: Game) => g.melodyCount >= 100,
  },
  { id: 'prism', title: '棱镜', note: '获得第一张 SR 卡', xp: 3, check: (g: Game) => g.counts.SR > 0 },
  { id: 'light', title: '聚光灯', note: '获得第一张 SSR 卡', xp: 5, check: (g: Game) => g.counts.SSR > 0 },
  {
    id: 'starlight',
    title: '星光殿堂',
    note: '获得第一张 UR 或更高稀有度卡片',
    xp: 10,
    check: (g: Game) => hasURPlus(g.counts),
  },
  {
    id: 'crimson',
    title: '绯红典藏',
    note: '获得第一张 SP 或更高稀有度卡片',
    xp: 12,
    check: (g: Game) => g.counts.SP + g.counts.SSP + g.counts.SEC > 0,
  },
  {
    id: 'obsidian',
    title: '黑金秘藏',
    note: '获得第一张 SEC 秘藏卡',
    xp: 20,
    check: (g: Game) => g.counts.SEC > 0,
  },
  {
    id: 'spectrum',
    title: '全频谱',
    note: '九档稀有度各有一张',
    xp: 18,
    check: (g: Game) => Object.values(g.counts).every((n) => n > 0),
  },
] as const

// Achievements are granted exactly once in the same transaction as the opened pack.
export function awardTrophies(game: Game, uniqueRecords: number) {
  for (const item of trophies) {
    if (game.trophies.includes(item.id) || !item.check(game, uniqueRecords)) continue
    game.trophies.push(item.id)
    gainXP(game, item.xp)
  }
}
