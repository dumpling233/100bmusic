import { getCatalogMeta } from './catalogIndex'
import { gainXP, rarities, type Game, type StockPack } from './game'
import type { Owned, RecordingIndex } from './library'
import { stockInfo, stockPacks } from './packInfo'

export const trophyCategories = ['开包', '包种', '录音', '曲风', '旋律', '稀有度'] as const
export type TrophyCategory = (typeof trophyCategories)[number]
export type TrophyTier = 1 | 2 | 3 | 4

// 曲风仅依赖当前曲库的常驻索引。单次开包事务复用已有的去重遍历，再按新增录音逐张计入。
export class TrophyStats {
  uniqueRecords = 0
  readonly artists = new Set<string>()
  readonly genres = new Map<string, number>()

  add(record: RecordingIndex) {
    this.uniqueRecords++
    this.artists.add(record.artist)
    const genre = record.genre === '游戏音乐' ? '游戏原声' : record.genre
    if (genre) this.genres.set(genre, (this.genres.get(genre) ?? 0) + 1)
  }
}

export function trophyStats(
  catalog: readonly RecordingIndex[],
  owned: readonly Pick<Owned, 'recordingId'>[] | Set<string>,
): TrophyStats {
  const stats = new TrophyStats()
  const seen = owned instanceof Set ? owned : new Set(owned.map((r) => r.recordingId))
  if (!seen.size || !catalog.length) return stats
  const { byId } = getCatalogMeta(catalog)
  for (const id of seen) {
    const record = byId.get(id)
    if (record) stats.add(record)
  }
  return stats
}

type Measure = (game: Game, uniqueRecords: number, stats?: TrophyStats) => number

// 达成判定、进度条和目标说明共用阈值。id 同时用于旧档、结算回执和历史奖励去重。
function goal<I extends string>(
  id: I,
  title: string,
  category: TrophyCategory,
  tier: TrophyTier,
  xp: number,
  target: number,
  unit: string,
  note: string,
  measure: Measure,
) {
  return { id, title, category, tier, xp, target, unit, note, measure }
}

function series(category: '开包' | '录音' | '旋律', unit: string, note: (n: number) => string, measure: Measure) {
  return <I extends string>(id: I, title: string, tier: TrophyTier, xp: number, target: number) =>
    goal(id, title, category, tier, xp, target, unit, note(target), measure)
}

const opened = series('开包', '包', (n) => n === 1 ? '拆开第一个卡包' : `累计拆开 ${n} 包`, (g) => g.opened)
const records = series('录音', '张', (n) => `收藏 ${n} 张真实录音`, (_, n) => n)
const melodies = series('旋律', '首', (n) => `收藏 ${n} 首原创旋律`, (g) => g.melodyCount)
const spPlus = (g: Game) => g.counts.SP + g.counts.SSP + g.counts.SEC
const urPlus = (g: Game) => g.counts.UR + spPlus(g)

function pack<K extends StockPack>(kind: K, title: string, tier: TrophyTier, xp: number, target: number) {
  return goal(`pack-${kind}` as const, title, '包种', tier, xp, target, '包',
    `累计拆开 ${target} 个${stockInfo[kind].label}包`, (g) => g.openedByPack[kind])
}

const genres = [
  ['pop', '流行', '流行前线', 3000],
  ['rock', '摇滚', '失真音墙', 1500],
  ['score', '影视原声', '银幕回声', 1200],
  ['game', '游戏原声', '像素交响', 600],
  ['indie', '独立音乐', '独立厂牌', 500],
  ['electronic', '电子', '合成星云', 450],
  ['hiphop', '嘻哈', '街角节拍', 350],
  ['rnb', '节奏布鲁斯', '午夜律动', 300],
  ['folk', '民谣', '木吉他之旅', 240],
  ['jazz', '爵士', '蓝调俱乐部', 120],
] as const

function genresAtLeast(stats: TrophyStats | undefined, minimum: number) {
  return genres.filter(([, name]) => (stats?.genres.get(name) ?? 0) >= minimum).length
}

const partGoals = { octave: 30, orchestra: 100, crossfade: 50, harmony: 200 }

export const trophies = [
  opened('warmup', '唱针落下', 1, 1, 1),
  opened('ten', '第一张合辑', 1, 3, 10),
  opened('radio', '深夜电台', 2, 8, 50),
  records('a-side', '唱片架', 1, 4, 10),
  records('store', '唱片行', 2, 8, 40),
  records('museum', '黑胶博物馆', 2, 15, 200),
  records('grand-hall', '千曲殿堂', 3, 25, 1000),
  melodies('studio', '小型工作室', 1, 4, 12),
  melodies('hundred', '百首曲集', 2, 10, 100),
  goal('prism', '棱镜', '稀有度', 1, 3, 1, '张', '获得第一张 SR 卡', (g) => g.counts.SR),
  goal('light', '聚光灯', '稀有度', 2, 5, 1, '张', '获得第一张 SSR 卡', (g) => g.counts.SSR),
  goal('starlight', '星光殿堂', '稀有度', 2, 10, 1, '张', '获得第一张 UR 或更高稀有度卡片', urPlus),
  goal('crimson', '绯红典藏', '稀有度', 3, 12, 1, '张', '获得第一张 SP 或更高稀有度卡片', spPlus),
  goal('obsidian', '黑金秘藏', '稀有度', 4, 20, 1, '张', '获得第一张 SEC 秘藏卡', (g) => g.counts.SEC),
  goal('spectrum', '全频谱', '稀有度', 4, 18, 9, '档', '九档稀有度各有一张',
    (g) => rarities.filter((r) => g.counts[r] > 0).length),

  opened('signal', '长波信号', 2, 12, 200),
  opened('thousand', '千场巡演', 3, 18, 1000),
  opened('airwaves', '不落电波', 3, 24, 5000),
  opened('encore', '无尽安可', 4, 40, 20000),

  pack('basic', '原点唱片', 2, 12, 500),
  pack('mix', '混音师', 2, 12, 100),
  pack('rare', '蓝调时刻', 2, 12, 100),
  pack('studio', '调音台', 3, 15, 100),
  pack('mega', '世界巡演', 3, 18, 80),
  pack('gold', '金色留声机', 3, 18, 100),
  pack('mandarin', '华语金曲', 2, 12, 80),
  pack('global', '越洋电台', 2, 12, 80),
  pack('asia', '亚洲舞台', 2, 12, 80),
  pack('scores', '声画同步', 2, 12, 80),
  pack('jpop', '东京夜曲', 2, 12, 80),
  pack('rock', '返场吉他', 2, 12, 80),
  pack('groove', '低频脉冲', 2, 12, 80),
  pack('acoustic', '不插电之夜', 2, 12, 80),
  pack('retro', '磁带倒转', 2, 12, 80),
  pack('fresh', '先锋榜单', 2, 12, 80),
  pack('album', '整专策展人', 2, 12, 80),
  goal('octave', '八度和声', '包种', 3, 18, 8, '种', `8 种库存包各拆开至少 ${partGoals.octave} 包`,
    (g) => stockPacks.filter((k) => g.openedByPack[k] >= partGoals.octave).length),
  goal('orchestra', '全席乐团', '包种', 4, 40, stockPacks.length, '种',
    `${stockPacks.length} 种库存包各拆开至少 ${partGoals.orchestra} 包`,
    (g) => stockPacks.filter((k) => g.openedByPack[k] >= partGoals.orchestra).length),

  records('vault', '母带库', 3, 18, 2500),
  records('archive', '万曲典藏', 3, 24, 10000),
  records('atlas', '声音地图', 4, 30, 30000),
  records('cosmos', '唱片宇宙', 4, 50, 60000),
  goal('chorus', '群星合唱', '录音', 3, 18, 400, '组', '收藏 400 组不同艺人的录音',
    (_, __, stats) => stats?.artists.size ?? 0),
  goal('festival', '万众音乐节', '录音', 4, 30, 800, '组', '收藏 800 组不同艺人的录音',
    (_, __, stats) => stats?.artists.size ?? 0),

  ...genres.map(([id, genre, title, target]) =>
    goal(`genre-${id}` as const, title, '曲风', 3, 18, target, '张', `收藏 ${target} 张${genre}录音`,
      (_, __, stats) => stats?.genres.get(genre) ?? 0)),
  goal('crossfade', '跨界混音', '曲风', 3, 20, genres.length, '类',
    `${genres.length} 类曲风各收藏至少 ${partGoals.crossfade} 张录音`,
    (_, __, stats) => genresAtLeast(stats, partGoals.crossfade)),
  goal('harmony', '十色和弦', '曲风', 4, 35, genres.length, '类',
    `${genres.length} 类曲风各收藏至少 ${partGoals.harmony} 张录音`,
    (_, __, stats) => genresAtLeast(stats, partGoals.harmony)),

  melodies('sketchbook', '作曲手记', 2, 15, 500),
  melodies('composer', '驻场作曲家', 3, 20, 1500),
  melodies('symphony', '交响组曲', 3, 25, 5000),
  melodies('maestro', '旋律大师', 4, 40, 10000),

  goal('spotlights', '星光舞台', '稀有度', 3, 18, 1000, '张', '累计获得 1000 张 SR 及以上卡片',
    (g) => g.counts.SR + g.counts.SSR + urPlus(g)),
  goal('platinum', '白金唱片', '稀有度', 3, 25, 500, '张', '累计获得 500 张 SSR 及以上卡片',
    (g) => g.counts.SSR + urPlus(g)),
  goal('aurora', '极光之夜', '稀有度', 4, 30, 150, '张', '累计获得 150 张 UR 及以上卡片', urPlus),
  goal('supernova', '超新星', '稀有度', 4, 35, 25, '张', '累计获得 25 张 SP 及以上卡片', spPlus),
] as const

export type Trophy = (typeof trophies)[number]
export type TrophyId = Trophy['id']
const byId = new Map<TrophyId, Trophy>(trophies.map((item) => [item.id, item]))

// 只在查看奖杯时构造明细。主进度永久保留，细项反映当前成长档和当期曲库。
export function trophyParts(id: TrophyId, game: Game, stats: TrophyStats) {
  const part = (label: string, count: number, target: number) => ({
    label,
    current: Math.min(count, target),
    target,
  })
  switch (id) {
    case 'spectrum':
      return rarities.map((r) => part(r, game.counts[r], 1))
    case 'octave':
    case 'orchestra':
      return stockPacks.map((k) => part(stockInfo[k].label + '包', game.openedByPack[k], partGoals[id]))
    case 'crossfade':
    case 'harmony':
      return genres.map(([, name]) => part(name, stats.genres.get(name) ?? 0, partGoals[id]))
    default:
      return []
  }
}

export function awardTrophies(game: Game, stats: TrophyStats) {
  for (const item of trophies) {
    if (game.trophies.includes(item.id)) continue
    if (item.measure(game, stats.uniqueRecords, stats) < item.target) continue
    game.trophies.push(item.id)
    gainXP(game, item.xp)
  }
}

export function trophyProgress(id: TrophyId, game: Game, uniqueRecords: number, stats?: TrophyStats) {
  const item = byId.get(id)!
  // 合并存档、曲库更替后已达成的奖杯永久保留，单期统计可能低于历史门槛。
  const current = game.trophies.includes(id) ? item.target : item.measure(game, uniqueRecords, stats)
  return { current: Math.min(item.target, Math.max(0, current)), target: item.target, unit: item.unit }
}
