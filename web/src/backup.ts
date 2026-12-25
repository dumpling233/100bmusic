import { emptyCounts, hasURPlus, newGame, packSizes, rarities, type Melody, type Rarity } from './game'
import type { Album, Owned, RecordingIndex } from './library'
import { appendUniqueItems, isPlaylistItem, isPlaylistName, itemKey } from './playlist'
import { HISTORY_LIMIT, type Snapshot } from './profile'
import { trophies } from './trophies'

const format = '100b-music'
const version = 2
const legacyFields = ['owned', 'rewards', 'melodies', 'game', 'wishes', 'history']
const maxSeed = 0xffffffff
const gameFields = [...Object.keys(newGame()), 'melodySalt']
const stockFields = Object.keys(newGame().stock)
const packFields = Object.keys(packSizes)
const coreStockFields = ['basic', 'mix', 'rare', 'studio', 'gold', 'mega'] as const
const coreRarityFields = ['N', 'R', 'SR', 'SSR', 'UR'] as const

export function serializeBackup(snapshot: Snapshot): string {
  return JSON.stringify({ format, version, exportedAt: Date.now(), snapshot })
}

function check(condition: unknown, part: string): asserts condition {
  if (!condition) throw new Error(`存档中的${part}无效，请检查文件或曲库版本。`)
}

type Row = Record<string, unknown>

function fields(value: unknown, keys: readonly string[], part: string): asserts value is Row {
  check(
    value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).every((key) => keys.includes(key)),
    part,
  )
}

function rows(value: unknown, keys: readonly string[], part: string): asserts value is Row[] {
  check(Array.isArray(value), part)
  for (const row of value) fields(row, keys, part)
}

function integer(value: unknown, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max
}

function timestamp(value: unknown): value is number {
  return integer(value, 8_640_000_000_000_000)
}

function rarity(value: unknown): value is Rarity {
  return rarities.some((r) => r === value)
}

function validateGame(game: unknown, melodyCount: number) {
  fields(game, gameFields, '成长数据')
  const { counts, stock, shelfTaken, trophies: earned } = game
  fields(counts, rarities, '稀有度统计')
  fields(stock, stockFields, '库存')
  check(
    coreRarityFields.every((r) => integer(counts[r])) &&
      rarities.every((r) => counts[r] === undefined || integer(counts[r])),
    '稀有度统计',
  )
  const normalizedCounts = emptyCounts()
  for (const r of rarities) {
    if (typeof counts[r] === 'number') normalizedCounts[r] = counts[r] as number
  }
  game.counts = normalizedCounts
  check(
    coreStockFields.every((pack) => integer(stock[pack])) &&
      stockFields.every((pack) => stock[pack] === undefined || integer(stock[pack])),
    '库存',
  )
  const normalizedStock = { ...newGame().stock }
  for (const pack of stockFields) {
    if (typeof stock[pack] === 'number') {
      normalizedStock[pack as keyof typeof normalizedStock] = stock[pack] as number
    }
  }
  game.stock = normalizedStock
  check(integer(game.opened) && integer(game.xp) && integer(game.chests), '成长数值')
  // 旧版没有逐包种计数。最近百批历史可能不完整，也可能合并自不同存档。
  if (game.openedByPack === undefined) game.openedByPack = newGame().openedByPack
  const openedByPack = game.openedByPack
  fields(openedByPack, packFields, '包种统计')
  let remaining = game.opened
  for (const pack of packFields) {
    const count = openedByPack[pack]
    check(integer(count, remaining), '包种统计')
    remaining -= count
  }
  check(integer(game.urMisses, 499) && (!hasURPlus(normalizedCounts) || !game.urMisses), '成长进度')
  check(
    game.melodyCount === melodyCount &&
      (game.melodySalt === undefined || integer(game.melodySalt, maxSeed)),
    '旋律计数或种子',
  )
  check(
    timestamp(game.supplyAt) &&
      (game.goldSupplyAt === undefined || timestamp(game.goldSupplyAt)) &&
      (game.tickets === undefined || integer(game.tickets)) &&
      (game.shelfSlot === -1 || integer(game.shelfSlot)),
    '补给时间或货架时段',
  )
  if (game.goldSupplyAt === undefined) game.goldSupplyAt = 0
  if (game.tickets === undefined) game.tickets = 0
  check(
    Array.isArray(shelfTaken) &&
      shelfTaken.every((i) => integer(i, 5)) &&
      new Set(shelfTaken).size === shelfTaken.length &&
      (!shelfTaken.length || game.shelfSlot !== -1),
    '货架领取记录',
  )
  check(
    Array.isArray(earned) &&
      earned.every((id) => trophies.some((t) => t.id === id)) &&
      new Set(earned).size === earned.length,
    '奖杯',
  )
}

function validateHistory(history: unknown, owned: Set<string>, seeds: Set<number>) {
  rows(history, ['id', 'openedAt', 'label', 'quantity', 'xp', 'cards'], '开包记录')
  check(history.length <= HISTORY_LIMIT, '开包记录数量')
  const batches = new Set<string>()
  for (const { id, openedAt, label, quantity, xp, cards } of history) {
    check(typeof id === 'string' && /^[0-9a-f]{32}$/.test(id) && !batches.has(id), '开包记录编号')
    batches.add(id)
    check(timestamp(openedAt) && typeof label === 'string' && label.trim() && integer(xp), '开包记录')
    rows(cards, ['rarity', 'recordingId', 'seed'], '开包卡片')
    check(
      integer(quantity, 10) &&
        quantity > 0 &&
        cards.length > 0 &&
        cards.length <= 10 &&
        (quantity === 1 || quantity === cards.length),
      '开包数量',
    )
    // 同一录音在不同存档可能有不同稀有度，历史保留开包时的结果。
    const seen = new Set<number | string>()
    for (const card of cards) {
      check(rarity(card.rarity), '开包稀有度')
      const ref = card.recordingId === undefined ? card.seed : card.recordingId
      check(
        (typeof ref === 'string' && owned.has(ref) && card.seed === undefined) ||
          (integer(ref, maxSeed) && seeds.has(ref) && card.recordingId === undefined),
        '开包卡片引用',
      )
      check(!seen.has(ref), '批次内重复卡片')
      seen.add(ref)
    }
  }
}

function validatePlaylists(value: unknown, owned: Set<string>, seeds: Set<number>) {
  rows(value, ['id', 'name', 'createdAt', 'items'], '歌单')
  const ids = new Set<string>()
  for (const { id, name, createdAt, items } of value) {
    check(typeof id === 'string' && /^[0-9a-f]{32}$/.test(id) && !ids.has(id), '歌单编号')
    ids.add(id)
    check(isPlaylistName(name) && timestamp(createdAt), '歌单名称或创建时间')
    check(Array.isArray(items) && items.length <= owned.size + seeds.size, '歌单曲目')
    const seen = new Set<string>()
    for (const item of items) {
      check(isPlaylistItem(item), '歌单曲目格式')
      check('recordingId' in item ? owned.has(item.recordingId) : seeds.has(item.seed), '歌单曲目引用')
      const key = itemKey(item)
      check(!seen.has(key), '歌单内重复曲目')
      seen.add(key)
    }
  }
}

function validateSnapshot(
  data: unknown,
  catalog: RecordingIndex[],
  albums: Album[],
): asserts data is Snapshot {
  fields(data, [...legacyFields, 'playlists'], '数据结构')
  const available = new Set(catalog.map((r) => r.recordingId))
  const owned = new Set<string>()
  rows(data.owned, ['recordingId', 'collectedAt', 'favorite', 'rarity'], '录音收藏')
  for (const row of data.owned) {
    const id = row.recordingId
    check(typeof id === 'string' && available.has(id) && !owned.has(id), '录音编号')
    check(timestamp(row.collectedAt) && typeof row.favorite === 'boolean', '录音收藏')
    check(row.rarity === undefined || rarity(row.rarity), '录音稀有度')
    owned.add(id)
  }

  const seeds = new Set<number>()
  const ids = new Set<number>()
  rows(data.melodies, ['id', 'seed', 'rarity', 'collectedAt', 'favorite'], '旋律收藏')
  for (const { id, seed, rarity: grade, collectedAt, favorite } of data.melodies) {
    check(integer(id, data.melodies.length) && id > 0 && !ids.has(id), '旋律编号')
    check(integer(seed, maxSeed) && !seeds.has(seed), '旋律种子')
    check(timestamp(collectedAt) && typeof favorite === 'boolean' && rarity(grade), '旋律收藏')
    ids.add(id)
    seeds.add(seed)
  }
  validateGame(data.game, seeds.size)
  validateHistory(data.history, owned, seeds)
  validatePlaylists(data.playlists, owned, seeds)

  const wishes = new Set<string>()
  rows(data.wishes, ['recordingId', 'addedAt'], '心愿单')
  for (const { recordingId: id, addedAt } of data.wishes) {
    check(
      typeof id === 'string' &&
        available.has(id) &&
        !owned.has(id) &&
        !wishes.has(id) &&
        timestamp(addedAt),
      '心愿单',
    )
    wishes.add(id)
  }

  const unlocked = new Set<string>()
  rows(data.rewards, ['albumId', 'unlockedAt', 'claimedAt', 'claimedRecordingId'], '专辑权益')
  for (const { albumId, unlockedAt, claimedAt, claimedRecordingId } of data.rewards) {
    const album = albums.find((a) => a.albumId === albumId)
    check(album && !unlocked.has(album.albumId) && timestamp(unlockedAt), '专辑编号或解锁记录')
    if (claimedAt !== undefined || claimedRecordingId !== undefined) {
      check(
        timestamp(claimedAt) &&
          typeof claimedRecordingId === 'string' &&
          album.recordingIds.includes(claimedRecordingId) &&
          owned.has(claimedRecordingId),
        '专辑自选记录',
      )
    }
    unlocked.add(album.albumId)
  }
}

export function parseBackupFile(
  json: string,
  catalog: RecordingIndex[],
  albums: Album[],
): { exportedAt: number; snapshot: Snapshot } {
  let file: unknown
  try {
    file = JSON.parse(json)
  } catch {
    throw new Error('无法解析 JSON，请选择完整的 100B Music 存档。')
  }
  fields(file, ['format', 'version', 'exportedAt', 'snapshot'], '文件格式')
  if (file.format !== format || (file.version !== 1 && file.version !== version))
    throw new Error('存档类型或版本不兼容。')
  check(timestamp(file.exportedAt), '导出时间')
  if (file.version === 1) {
    fields(file.snapshot, legacyFields, '旧版数据结构')
    file.snapshot.playlists = []
  }
  validateSnapshot(file.snapshot, catalog, albums)
  return { exportedAt: file.exportedAt, snapshot: file.snapshot }
}

function union<T extends object, K>(
  local: T[],
  incoming: T[],
  key: (row: T) => K,
  combine: (a: T, b: T) => T,
): T[] {
  const result = new Map(local.map((row) => [key(row), row]))
  for (const row of incoming) {
    const id = key(row)
    const previous = result.get(id)
    result.set(id, previous ? combine(previous, row) : row)
  }
  return [...result.values()]
}

function mergeCard<T extends Owned | Melody>(a: T, b: T): T {
  const rank = (row: T) => (row.rarity ? rarities.indexOf(row.rarity) : -1)
  return {
    ...(rank(a) >= rank(b) ? a : b),
    favorite: a.favorite || b.favorite,
    collectedAt: Math.min(a.collectedAt, b.collectedAt),
  }
}

export function mergeBackup(local: Snapshot, incoming: Snapshot): Snapshot {
  const owned = union(local.owned, incoming.owned, (r) => r.recordingId, mergeCard)
  const seen = new Set(owned.map((r) => r.recordingId))
  const wishes = union(
    local.wishes,
    incoming.wishes,
    (w) => w.recordingId,
    (a, b) => (a.addedAt <= b.addedAt ? a : b),
  ).filter((w) => !seen.has(w.recordingId))
  const rewards = union(
    local.rewards,
    incoming.rewards,
    (r) => r.albumId,
    (a, b) => ({
      ...(a.claimedRecordingId ? a : b),
      unlockedAt: Math.min(a.unlockedAt, b.unlockedAt),
    }),
  )

  // 显示顺序与编号无关。先按原编号合并，保留本地编号，外来种子顺延。
  const byId = (rows: Melody[]) => [...rows].sort((a, b) => a.id - b.id)
  const melodies = union(byId(local.melodies), byId(incoming.melodies), (m) => m.seed, mergeCard).map(
    (m, index) => ({ ...m, id: index + 1 }),
  )
  const history = union(
    local.history,
    incoming.history,
    (log) => log.id,
    (a) => a,
  )
    .sort((a, b) => b.openedAt - a.openedAt || b.id.localeCompare(a.id))
    .slice(0, HISTORY_LIMIT)
  const playlists = union(
    local.playlists,
    incoming.playlists,
    (list) => list.id,
    (a, b) => ({ ...a, items: appendUniqueItems(a.items, b.items) }),
  )

  // 只保留一份成长进度，防止重复导入叠加库存、经验与宝箱。
  const game = structuredClone(incoming.game.xp > local.game.xp ? incoming.game : local.game)
  game.melodyCount = melodies.length
  game.trophies = [...new Set([...local.game.trophies, ...incoming.game.trophies])]
  return { owned, wishes, rewards, melodies, history, game, playlists }
}
