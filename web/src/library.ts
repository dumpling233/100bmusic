import Dexie from 'dexie'
import {
  chestPack,
  emptyCounts,
  gainCard,
  GOLD_SUPPLY_COOLDOWN_MS,
  GOLD_SUPPLY_LEVEL,
  level,
  newGame,
  packExchangeCost,
  packRecycleValue,
  packSizes,
  rarities,
  roll,
  shelfPacks,
  shelfSlot,
  type Game,
  type Melody,
  type Pack,
  type Rarity,
  type StockPack,
} from './game'
import { awardTrophies } from './trophies'
import { newAchievements } from './achievements'
import { mergeBackup, parseBackupFile } from './backup'
import { stockInfo, stockPacks } from './packInfo'
import { packs } from './themes'
import { getCatalogMeta, type TierIndexBuckets } from './catalogIndex'
import { matchesTopic, topicLabel } from './topics'
import {
  appendUniqueItems,
  isPlaylistItem,
  isPlaylistName,
  itemKey,
  PLAYLIST_NAME_LIMIT,
  type Playlist,
  type PlaylistItem,
} from './playlist'
import { HISTORY_LIMIT, type OpenLog, type Snapshot, type Target, type Wish } from './profile'

const themes = ['mandarin', 'global', 'asia', 'scores'] as const
export type Theme = 'all' | (typeof themes)[number]

export type Recording = {
  songId: string
  recordingId: string
  title: string
  artist: string
  album: string
  year: number
  track: number
  version: string
  themes: Exclude<Theme, 'all'>[]
  appleMusic?: string
  coverArt?: string
  genre?: string
  region?: string
  popularity?: number
  tier?: Rarity
}

// 目录常驻字段足以确定录音归属、筛选候选、按热度评级抽卡和计算成就。曲名、专辑和试听信息按需读取。
export type RecordingIndex = Pick<
  Recording,
  'recordingId' | 'songId' | 'themes' | 'artist' | 'year' | 'genre' | 'region' | 'popularity' | 'tier'
>

export type Owned = {
  recordingId: string
  collectedAt: number
  favorite: boolean
  rarity?: Rarity
}

export type Drawn = { record: Recording; rarity: Rarity } | { melody: Melody; rarity: Rarity }
export type PendingDrawn = { entry: RecordingIndex; rarity: Rarity }
export type BatchCard = Drawn | PendingDrawn
export type Receipt = {
  xp: number
  level: number
  levelUps: number
  trophies: string[]
  achievements: string[]
}

export type Album = {
  albumId: string
  title: string
  artist: string
  year: number
  trackCount: number
  recordingIds: string[]
  coverArt?: string
}

export type AlbumReward = {
  albumId: string
  unlockedAt: number
  claimedRecordingId?: string
  claimedAt?: number
}

function validText(value: unknown): value is string {
  if (typeof value !== 'string' || !value.length) return false
  const first = value.charCodeAt(0)
  const last = value.charCodeAt(value.length - 1)
  if (first <= 32 || last <= 32) return false
  if (first >= 127 || last >= 127) {
    if (value !== value.trim()) return false
  }
  return !value.includes('\0')
}

function validYear(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1000 && value <= 9999
}

const raritySet = new Set<string>(rarities)
const themeSet = new Set<string>(themes)

export function isRecordingIndex(value: unknown): value is RecordingIndex {
  if (!value || typeof value !== 'object') return false
  const r = value as Partial<RecordingIndex>
  if (!validText(r.songId) || !validText(r.recordingId) || !validText(r.artist) || !validYear(r.year)) {
    return false
  }
  if (!((r.genre === undefined && r.region === undefined) || (validText(r.genre) && validText(r.region)))) {
    return false
  }
  if (
    !(
      (r.popularity === undefined && r.tier === undefined) ||
      (typeof r.popularity === 'number' &&
        Number.isInteger(r.popularity) &&
        r.popularity >= 1 &&
        r.popularity <= 200 &&
        typeof r.tier === 'string' &&
        raritySet.has(r.tier))
    )
  ) {
    return false
  }
  const list = r.themes
  if (!Array.isArray(list) || !list.length || list.length > themes.length) return false
  for (let i = 0; i < list.length; i++) {
    const t = list[i]
    if (typeof t !== 'string' || !themeSet.has(t)) return false
    for (let j = 0; j < i; j++) {
      if (list[j] === t) return false
    }
  }
  return true
}

export function isRecordingDetails(value: unknown): value is Recording {
  if (!value || typeof value !== 'object') return false
  const r = value as Partial<Recording>
  return (
    validText(r.title) &&
    validText(r.album) &&
    validText(r.version) &&
    (r.appleMusic === undefined || isAppleSong(r.appleMusic)) &&
    (r.coverArt === undefined || isCoverArt(r.coverArt)) &&
    typeof r.track === 'number' &&
    Number.isSafeInteger(r.track) &&
    r.track > 0
  )
}

function isRecording(value: unknown): value is Recording {
  return isRecordingIndex(value) && isRecordingDetails(value)
}

// The public roster can identify a release, never supply an arbitrary image URL.
export function isCoverArt(value: unknown): value is string {
  if (typeof value !== 'string') return false
  if (/^release(?:-group)?\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value)) return true
  if (value.length > 240 || !/^apple\/[A-Za-z][A-Za-z0-9]*(?:\/[A-Za-z0-9._-]+)+\.(?:jpg|jpeg|png)$/.test(value)) {
    return false
  }
  return value.split('/').slice(1).every((seg) => seg !== '.' && seg !== '..')
}

export function isAppleSong(ref: unknown): ref is string {
  return typeof ref === 'string' && /^[a-z]{2}\/[1-9]\d{0,17}$/.test(ref)
}

function assertCatalogVersion(value: unknown): asserts value is object {
  if (!value || typeof value !== 'object' || !('schemaVersion' in value) || value.schemaVersion !== 1) {
    throw new Error('曲库版本不兼容，请刷新页面。')
  }
}

export function parseCatalog(value: unknown): Recording[] {
  assertCatalogVersion(value)
  if (!('recordings' in value) || !Array.isArray(value.recordings) || !value.recordings.length) {
    throw new Error('曲库缺少录音数据。')
  }
  const ids = new Set<string>()
  const records: Recording[] = []
  for (const row of value.recordings) {
    if (!isRecording(row)) throw new Error(`曲库第 ${records.length + 1} 条录音格式有误。`)
    if (ids.has(row.recordingId)) throw new Error(`曲库中的录音编号重复：${row.recordingId}`)
    ids.add(row.recordingId)
    records.push(row)
  }
  return records
}

export function parseLatest(value: unknown, available: { has(id: string): boolean }) {
  if (!value || typeof value !== 'object' || !('latest' in value)) return
  const ids = value.latest
  if (!Array.isArray(ids)) throw new Error('曲库上新清单格式有误。')
  const latest = new Set<string>()
  for (const id of ids) {
    if (typeof id !== 'string' || !available.has(id) || latest.has(id))
      throw new Error('曲库上新清单有误，存在重复或无效录音。')
    latest.add(id)
  }
  return latest.size ? latest : undefined
}

function isAlbum(value: unknown, available: { has(id: string): boolean }): value is Album {
  if (!value || typeof value !== 'object') return false
  const album = value as Partial<Album>
  const ids = album.recordingIds
  return (
    validText(album.albumId) &&
    validText(album.title) &&
    validText(album.artist) &&
    validYear(album.year) &&
    (album.coverArt === undefined || isCoverArt(album.coverArt)) &&
    Array.isArray(ids) &&
    ids.length > 0 &&
    album.trackCount === ids.length &&
    new Set(ids).size === ids.length &&
    ids.every((id) => validText(id) && available.has(id))
  )
}

export function parseAlbums(
  value: unknown,
  catalog: RecordingIndex[],
  knownIds?: { has(id: string): boolean },
): Album[] {
  assertCatalogVersion(value)
  if (!('albums' in value)) return []
  if (!Array.isArray(value.albums) || !value.albums.length) throw new Error('曲库专辑列表格式有误。')
  const available = knownIds ?? new Set(catalog.map((r) => r.recordingId))
  const albums = new Map<string, Album>()
  for (const album of value.albums) {
    if (!isAlbum(album, available)) throw new Error(`第 ${albums.size + 1} 张专辑格式有误或录音缺失。`)
    if (albums.has(album.albumId)) throw new Error(`曲库中的专辑编号重复：${album.albumId}`)
    albums.set(album.albumId, album)
  }
  return [...albums.values()]
}

export function albumThreshold(total: number): number {
  return Math.ceil((total * 7) / 10)
}

const db = new Dexie('100b-music')
db.version(1).stores({ owned: 'recordingId, collectedAt' })
db.version(2).stores({ albumRewards: 'albumId' })
db.version(3).stores({ game: '', melodies: 'id, collectedAt' })
db.version(4).stores({
  melodies: 'id, collectedAt, &seed',
  wishes: 'recordingId, addedAt',
  history: 'id, openedAt',
})
db.version(5).stores({ playlists: 'id, createdAt' })
const owned = db.table<Owned, string>('owned')
const rewards = db.table<AlbumReward, string>('albumRewards')
type StoredGame = Snapshot['game']
const gameStore = db.table<StoredGame, string>('game')
const melodies = db.table<Melody, number>('melodies')
const wishes = db.table<Wish, string>('wishes')
const history = db.table<OpenLog, string>('history')
const playlists = db.table<Playlist, string>('playlists')
const drawTables = [gameStore, owned, melodies, rewards, wishes, history]
const tables = [...drawTables, playlists]
const profile = 'local'

export async function loadLibrary(): Promise<Owned[]> {
  return owned.orderBy('collectedAt').reverse().toArray()
}

export async function loadRewards(): Promise<AlbumReward[]> {
  return rewards.toArray()
}

export async function loadGame(): Promise<StoredGame> {
  const stored = await gameStore.get(profile)
  if (!stored) return newGame()
  const fresh = newGame()
  return {
    ...fresh,
    ...stored,
    counts: { ...emptyCounts(), ...stored.counts },
    stock: { ...fresh.stock, ...stored.stock },
    goldSupplyAt: stored.goldSupplyAt ?? 0,
    tickets: stored.tickets ?? 0,
  }
}

export async function loadMelodies(): Promise<Melody[]> {
  return melodies.orderBy('collectedAt').reverse().toArray()
}

// 单个只读事务也用于导出，避免并发开包时读到不同批次的数据。
function readProfile(): Promise<Snapshot> {
  return Promise.all([
    loadLibrary(),
    loadRewards(),
    loadGame(),
    loadMelodies(),
    wishes.orderBy('addedAt').reverse().toArray(),
    history.orderBy('openedAt').reverse().toArray(),
    playlists.orderBy('createdAt').reverse().toArray(),
  ]).then(([owned, rewards, game, melodies, wishes, history, playlists]) => ({
    owned,
    rewards,
    game,
    melodies,
    wishes,
    history,
    playlists,
  }))
}

export function loadProfile(): Promise<Snapshot> {
  return db.transaction('r', tables, readProfile)
}

export type RestoreMode = 'merge' | 'overwrite'

// 点击确认时重新取本地进度。文件预览期间在其他标签页发生的操作也会参与合并。
export async function restoreBackup(
  json: string,
  mode: RestoreMode,
  catalog: RecordingIndex[],
  albums: Album[],
) {
  if (mode !== 'merge' && mode !== 'overwrite') throw new Error('请选择导入方式。')
  const { snapshot } = parseBackupFile(json, catalog, albums)
  return db
    .transaction('rw', tables, async () => {
      const previous = await readProfile()
      const next = mode === 'merge' ? mergeBackup(previous, snapshot) : snapshot
      for (const table of tables) await table.clear()
      await owned.bulkAdd(next.owned)
      await melodies.bulkAdd(next.melodies)
      await rewards.bulkAdd(next.rewards)
      await wishes.bulkAdd(next.wishes)
      await history.bulkAdd(next.history)
      await playlists.bulkAdd(next.playlists)
      const seen = new Set(next.owned.map((r) => r.recordingId))
      await unlockAlbums(albums, seen)
      awardTrophies(next.game, ownedCount(catalog, seen))
      await gameStore.put(next.game, profile)
      return previous
    })
    .catch(saveError)
}

function randomId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
}

function checkedName(name: string) {
  const trimmed = name.trim()
  if (!isPlaylistName(trimmed))
    throw new ClaimError(`请输入 1～${PLAYLIST_NAME_LIMIT} 个字符的歌单名称，不能包含控制字符。`)
  return trimmed
}

function uniqueItems(items: PlaylistItem[]) {
  const copy = Array.from(items, (item) => {
    if (!isPlaylistItem(item)) throw new ClaimError('歌单曲目格式无效。')
    return { ...item }
  })
  return appendUniqueItems([], copy)
}

// 与歌单写入共用事务，避免其他标签页覆盖存档后写入失效引用。
async function checkCollection(items: PlaylistItem[]) {
  const ids: string[] = []
  const seeds: number[] = []
  for (const item of items) {
    if ('recordingId' in item) ids.push(item.recordingId)
    else seeds.push(item.seed)
  }
  if (ids.length && (await owned.bulkGet(ids)).some((row) => !row))
    throw new ClaimError('只能将已收藏的录音加入歌单。')
  if (seeds.length && (await melodies.where('seed').anyOf(seeds).count()) !== seeds.length)
    throw new ClaimError('只能将已收藏的旋律加入歌单。')
}

export async function createPlaylist(name: string, items: PlaylistItem[] = []): Promise<string> {
  const title = checkedName(name)
  const entries = uniqueItems(items)
  return db
    .transaction('rw', [playlists, owned, melodies], async () => {
      await checkCollection(entries)
      return playlists.add({ id: randomId(), name: title, createdAt: Date.now(), items: entries })
    })
    .catch(saveError)
}

// 每次编辑都读取最新歌单，用稳定引用定位曲目，避免依赖界面里过期的下标。
async function editPlaylist(id: string, change: (list: Playlist) => void, additions?: PlaylistItem[]) {
  return db
    .transaction('rw', additions ? [playlists, owned, melodies] : [playlists], async () => {
      const list = await playlists.get(id)
      if (!list) throw new ClaimError('歌单已不存在。')
      if (additions) await checkCollection(additions)
      change(list)
      await playlists.put(list)
    })
    .catch(saveError)
}

export function renamePlaylist(id: string, name: string) {
  return editPlaylist(id, (list) => {
    list.name = checkedName(name)
  })
}

export async function deletePlaylist(id: string) {
  return db
    .transaction('rw', playlists, async () => {
      if (!(await playlists.get(id))) throw new ClaimError('歌单已不存在。')
      await playlists.delete(id)
    })
    .catch(saveError)
}

export async function addPlaylistItems(id: string, items: PlaylistItem[]) {
  const entries = uniqueItems(items)
  if (!entries.length) throw new ClaimError('请选择要加入的曲目。')
  return editPlaylist(
    id,
    (list) => {
      const next = appendUniqueItems(list.items, entries)
      if (next.length === list.items.length) throw new ClaimError('所选曲目已在歌单中。')
      list.items = next
    },
    entries,
  )
}

function playlistIndex(list: Playlist, item: PlaylistItem) {
  if (!isPlaylistItem(item)) throw new ClaimError('歌单曲目格式无效。')
  const key = itemKey(item)
  const index = list.items.findIndex((entry) => itemKey(entry) === key)
  if (index < 0) throw new ClaimError('这首曲目已不在歌单中。')
  return index
}

export function removePlaylistItem(id: string, item: PlaylistItem) {
  return editPlaylist(id, (list) => {
    list.items.splice(playlistIndex(list, item), 1)
  })
}

export function movePlaylistItem(id: string, item: PlaylistItem, direction: -1 | 1) {
  return editPlaylist(id, (list) => {
    const index = playlistIndex(list, item)
    const target = index + direction
    if ((direction !== -1 && direction !== 1) || target < 0 || target >= list.items.length)
      throw new ClaimError('无法继续向该方向移动。')
    const [entry] = list.items.splice(index, 1)
    list.items.splice(target, 0, entry)
  })
}

export async function toggleWish(catalog: RecordingIndex[], recordingId: string): Promise<void> {
  if (!getCatalogMeta(catalog).byId.has(recordingId)) throw new Error('未找到这条录音。')
  return db
    .transaction('rw', [owned, wishes], async () => {
      if (await owned.get(recordingId)) throw new ClaimError('这张卡已收集。')
      if (await wishes.get(recordingId)) await wishes.delete(recordingId)
      else await wishes.add({ recordingId, addedAt: Date.now() })
    })
    .catch(saveError)
}

export async function toggleMelody(id: number, expectedSeed?: number): Promise<void> {
  const changed = await melodies
    .where('id')
    .equals(id)
    .and((m) => expectedSeed === undefined || m.seed === expectedSeed)
    .modify((row) => {
      row.favorite = !row.favorite
    })
  if (!changed) throw new Error('未找到这张旋律卡。')
}

// 仅在持有两张表写锁的事务中调用。专辑 ID 对应一次机会，重发曲库不能覆盖已领取记录。
async function unlockAlbums(albums: Album[], seen: Set<string>) {
  if (!albums.length) return
  const unlocked = new Set(await rewards.toCollection().primaryKeys())
  const earned: AlbumReward[] = []
  const unlockedAt = Date.now()
  for (const album of albums) {
    if (unlocked.has(album.albumId)) continue
    const count = album.recordingIds.reduce((n, id) => n + Number(seen.has(id)), 0)
    if (count >= albumThreshold(album.trackCount)) earned.push({ albumId: album.albumId, unlockedAt })
  }
  if (earned.length) await rewards.bulkAdd(earned)
}

function ownedCount(catalog: RecordingIndex[], seen: Set<string>): number {
  if (!seen.size || !catalog.length) return 0
  const { byId } = getCatalogMeta(catalog)
  let n = 0
  for (const id of seen) {
    if (byId.has(id)) n++
  }
  return n
}

// 升级旧存档或使用专辑自选时，只补记唱片收藏成就，不虚构过去的开包数和稀有度。
async function syncTrophies(catalog: RecordingIndex[], seen: Set<string>) {
  const game = await loadGame()
  const before = game.trophies.length
  awardTrophies(game, ownedCount(catalog, seen))
  if (game.trophies.length !== before) await gameStore.put(game, profile)
}

export async function syncRewards(albums: Album[], catalog?: RecordingIndex[]): Promise<void> {
  if (!albums.length && !catalog) return
  await db.transaction('rw', owned, rewards, gameStore, async () => {
    const seen = new Set(await owned.toCollection().primaryKeys())
    await unlockAlbums(albums, seen)
    if (catalog) await syncTrophies(catalog, seen)
  })
}

class ClaimError extends Error {}

export async function redeemAlbum(
  albums: Album[],
  albumId: string,
  recordingId: string,
  catalog?: RecordingIndex[],
): Promise<void> {
  const album = albums.find((a) => a.albumId === albumId)
  if (!album?.recordingIds.includes(recordingId)) throw new Error('请选择本专辑中的录音。')

  await db
    .transaction('rw', [owned, rewards, gameStore, wishes], async () => {
      const reward = await rewards.get(albumId)
      if (!reward) throw new ClaimError('专辑自选机会尚未解锁。')
      if (reward.claimedRecordingId) throw new ClaimError('本专辑的自选机会已使用。')
      const seen = new Set(await owned.toCollection().primaryKeys())
      if (seen.has(recordingId)) throw new ClaimError('这张卡已收集，请选择其他录音。')

      const claimedAt = Date.now()
      await owned.add({ recordingId, collectedAt: claimedAt, favorite: false })
      await wishes.delete(recordingId)
      await rewards.put({ ...reward, claimedAt, claimedRecordingId: recordingId })
      seen.add(recordingId)
      await unlockAlbums(albums, seen)
      if (catalog) await syncTrophies(catalog, seen)
    })
    .catch((cause: unknown) => {
      if (cause instanceof ClaimError) throw cause
      throw new Error('未能保存自选进度，请检查浏览器存储后重试。', { cause })
    })
}

function recordingPool<T extends RecordingIndex>(catalog: T[], seen: Set<string>, theme: Theme) {
  return catalog.filter((r) => !seen.has(r.recordingId) && (theme === 'all' || r.themes.includes(theme)))
}

type VirtualBucket<T> = {
  readonly kind: 'virtual'
  source: readonly T[]
  len: number
  overrides: Map<number, number>
}

type DenseBucket<T> = {
  readonly kind: 'dense'
  items: T[]
}

type Bucket<T> = VirtualBucket<T> | DenseBucket<T>

type LazyTieredGroup<T extends RecordingIndex> = {
  source: TierIndexBuckets<T>
  byTier: (Bucket<T> | null)[]
  unrated: Bucket<T> | null
}

function makeLazyGroup<T extends RecordingIndex>(source: TierIndexBuckets<T>): LazyTieredGroup<T> {
  return {
    source,
    byTier: Array.from({ length: rarities.length }, () => null),
    unrated: null,
  }
}

function filterFresh<T extends RecordingIndex>(items: readonly T[], seen: ReadonlySet<string>): T[] {
  if (!items.length) return []
  const out: T[] = []
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    if (!seen.has(item.recordingId)) out.push(item)
  }
  return out
}

function makeBucket<T extends RecordingIndex>(
  source: readonly T[],
  seen: ReadonlySet<string>,
  clean: boolean,
): Bucket<T> {
  if (!source.length) return { kind: 'dense', items: [] }
  // 零已拥有时使用虚拟 swap-pop，避免复制上万条曲目数组，同时保持随机序列完全一致。
  if (clean) return { kind: 'virtual', source, len: source.length, overrides: new Map() }
  return { kind: 'dense', items: filterFresh(source, seen) }
}

function popFromBucket<T extends RecordingIndex>(
  bucket: Bucket<T>,
  seen: ReadonlySet<string>,
  random: () => number,
): T | undefined {
  if (bucket.kind === 'virtual') {
    const { source, overrides } = bucket
    while (bucket.len > 0) {
      const index = Math.floor(random() * bucket.len)
      const last = bucket.len - 1
      const chosenIdx = overrides.get(index) ?? index
      if (index !== last) {
        overrides.set(index, overrides.get(last) ?? last)
      }
      overrides.delete(last)
      bucket.len = last
      const item = source[chosenIdx]
      if (!seen.has(item.recordingId)) return item
    }
    return undefined
  }
  const { items } = bucket
  while (items.length > 0) {
    const index = Math.floor(random() * items.length)
    const item = items[index]
    items[index] = items[items.length - 1]
    items.pop()
    if (!seen.has(item.recordingId)) return item
  }
  return undefined
}

function getTierBucket<T extends RecordingIndex>(
  group: LazyTieredGroup<T>,
  tierIdx: number,
  seen: ReadonlySet<string>,
  seenByTier: Uint32Array,
): Bucket<T> {
  let bucket = group.byTier[tierIdx]
  if (bucket === null) {
    bucket = makeBucket(group.source.byTier[tierIdx], seen, seenByTier[tierIdx] === 0)
    group.byTier[tierIdx] = bucket
  }
  return bucket
}

function getUnratedBucket<T extends RecordingIndex>(
  group: LazyTieredGroup<T>,
  seen: ReadonlySet<string>,
  seenUnrated: number,
): Bucket<T> {
  if (group.unrated === null) {
    group.unrated = makeBucket(group.source.unrated, seen, seenUnrated === 0)
  }
  return group.unrated
}

function popLazyTiered<T extends RecordingIndex>(
  group: LazyTieredGroup<T>,
  rarity: Rarity,
  seen: ReadonlySet<string>,
  seenByTier: Uint32Array,
  seenUnrated: number,
  random: () => number,
): T | undefined {
  if (!group.source.total) return undefined
  const target = rarities.indexOf(rarity)
  const exact = popFromBucket(getTierBucket(group, target, seen, seenByTier), seen, random)
  if (exact) return exact
  for (let d = 1; d < rarities.length; d++) {
    const lo = target - d
    const hi = target + d
    if (lo >= 0) {
      const hit = popFromBucket(getTierBucket(group, lo, seen, seenByTier), seen, random)
      if (hit) return hit
    }
    if (hi < rarities.length) {
      const hit = popFromBucket(getTierBucket(group, hi, seen, seenByTier), seen, random)
      if (hit) return hit
    }
  }
  return popFromBucket(getUnratedBucket(group, seen, seenUnrated), seen, random)
}

function buildDirectBuckets<T extends RecordingIndex>(items: T[]): TierIndexBuckets<T> {
  const byTier: T[][] = Array.from({ length: rarities.length }, () => [])
  const unrated: T[] = []
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    if (item.tier) byTier[rarities.indexOf(item.tier)].push(item)
    else unrated.push(item)
  }
  return { byTier, unrated, total: items.length }
}

function takeRecording<T extends RecordingIndex>(pool: T[], random: () => number): T {
  const index = Math.floor(random() * pool.length)
  const result = pool[index]
  pool[index] = pool[pool.length - 1]
  pool.pop()
  return result
}

export async function collect(
  catalog: Recording[],
  theme: Theme,
  count: number,
  albums: Album[] = [],
): Promise<Recording[]> {
  if (!Number.isSafeInteger(count) || count <= 0) return []

  // 由 IndexedDB 串行化同一张表的读写事务，多个标签页也不会选中同一录音。
  return db.transaction('rw', [owned, rewards, wishes], async () => {
    const seen = new Set(await owned.toCollection().primaryKeys())
    const pool = recordingPool(catalog, seen, theme)
    const size = Math.min(pool.length, count)
    if (!size) return []
    const batch = Array.from({ length: size }, () => takeRecording(pool, Math.random))
    const collectedAt = Date.now()
    await owned.bulkAdd(batch.map(({ recordingId }) => ({ recordingId, collectedAt, favorite: false })))
    await wishes.bulkDelete(batch.map((r) => r.recordingId))
    for (const item of batch) seen.add(item.recordingId)
    await unlockAlbums(albums, seen)
    return batch
  })
}

export async function toggleFavorite(recordingId: string): Promise<void> {
  const changed = await owned
    .where('recordingId')
    .equals(recordingId)
    .modify((row) => {
      row.favorite = !row.favorite
    })
  if (!changed) throw new Error('这张卡尚未收集。')
}

function newMelody(
  game: StoredGame,
  rarity: Rarity,
  collectedAt: number,
  salt: () => number,
): Melody {
  const id = ++game.melodyCount
  if (id > 0xffffffff) throw new ClaimError('本地旋律编号已用完。')
  game.melodySalt ??= Math.floor(salt() * 0x100000000)
  // 奇数乘法和异或在 32 位范围内均为一一映射，同批的候选种子互异。
  const seed = (Math.imul(id, 0x9e3779b1) ^ game.melodySalt) >>> 0
  return { id, seed, rarity, collectedAt, favorite: false }
}

async function saveMelodies(tunes: Melody[]) {
  // 仅合并不同来源的存档后可能碰撞。等分片验证完再批量查索引，避免逐张读库。
  const conflicts = await melodies.where('seed').anyOf(tunes.map((t) => t.seed)).count()
  if (conflicts) {
    const used = new Set(await melodies.orderBy('seed').keys())
    for (const tune of tunes) {
      while (used.has(tune.seed)) tune.seed = (tune.seed + 1) >>> 0
      used.add(tune.seed)
    }
  }
  await melodies.bulkAdd(tunes)
}

function saveError(cause: unknown): never {
  if (cause instanceof ClaimError) throw cause
  throw new Error('未能保存进度，请检查浏览器存储后重试。', { cause })
}

function packLabel(pack: Pack, theme: Theme, target?: Target) {
  if (target?.kind === 'artist') return '歌手 · ' + target.artist
  if (target?.kind === 'wishes') return '心愿单'
  if (target?.kind === 'topic') return '专题 · ' + topicLabel(target.facets)
  return (pack === 'theme' ? packs.find((p) => p.id === theme)?.label : stockInfo[pack].label) + '包'
}

type LogPart = Pick<OpenLog, 'quantity' | 'label' | 'xp'> & { start: number; end: number }

async function addLogs(batch: BatchCard[], parts: LogPart[], openedAt: number) {
  // 同一时刻的历史由主键排序。保留 32 位十六进制 ID 格式，末四位记录本次操作内的顺序。
  const prefix = randomId().slice(0, 28)
  const rows = parts.slice(-HISTORY_LIMIT).map(({ start, end, ...part }, i) => ({
    ...part,
    id: prefix + i.toString(16).padStart(4, '0'),
    openedAt,
    cards: batch.slice(start, end).map((card) =>
      'record' in card
        ? { recordingId: card.record.recordingId, rarity: card.rarity }
        : 'entry' in card
          ? { recordingId: card.entry.recordingId, rarity: card.rarity }
          : { seed: card.melody.seed, rarity: card.rarity },
    ),
  }))
  await history.bulkAdd(rows)
  await history.orderBy('openedAt').reverse().offset(HISTORY_LIMIT).delete()
}

export type DrawQuantity = number | 'all'
type DrawResult<C extends BatchCard = Drawn> = { batch: C[]; receipt: Receipt; label: string; quantity: number }
type Stock = Game['stock']

// 先确定这次要开的包并统一扣减，后续升级赠送的黄金包留到下一次。
function reservePacks(game: Game, pack: Pack, quantity: DrawQuantity, expected?: Stock) {
  if (quantity !== 'all') {
    if (pack !== 'theme') {
      if (game.stock[pack] < quantity) throw new ClaimError('该卡包库存不足。')
      game.stock[pack] -= quantity
    }
    return [{ kind: pack, count: quantity }]
  }
  if (pack === 'theme') throw new ClaimError('录音专题不使用库存。')
  if (expected && stockPacks.some((kind) => game.stock[kind] !== expected[kind]))
    throw new ClaimError('库存已在其他页面更新，请核对后重试。')
  const plan = [pack, ...stockPacks.filter((kind) => kind !== pack)]
    .map((kind) => ({ kind, count: game.stock[kind] }))
    .filter(({ count }) => count > 0)
  if (!plan.length) throw new ClaimError('暂无可打开的卡包。')
  for (const { kind } of plan) game.stock[kind] = 0
  return plan
}

export async function drawPacks(
  catalog: Recording[],
  albums: Album[],
  theme: Theme,
  pack: Pack,
  quantity: DrawQuantity,
  random: () => number = Math.random,
  target?: Target,
  expectedStock?: Stock,
): Promise<DrawResult<Drawn>> {
  const result = await drawTransaction(
    catalog,
    albums,
    theme,
    pack,
    quantity,
    random,
    target,
    (r) => r,
    expectedStock,
  )
  if ('missing' in result) throw new Error('未找到录音详情。')
  return result as DrawResult<Drawn>
}

// 极速单事务提交：直接依据已校验的轻索引落盘全部收藏、成长与历史，不阻塞等待数十～百余个分片下载。
// 已在内存缓存中的分片经 peek 同步填充，其余卡片由翻卡页按当前页流式补全。
export async function drawInstantIndexedPacks(
  catalog: RecordingIndex[],
  albums: Album[],
  theme: Theme,
  pack: Pack,
  quantity: DrawQuantity,
  random: () => number = Math.random,
  target?: Target,
  peek?: (id: string) => Recording | undefined,
  expectedStock?: Stock,
): Promise<DrawResult<BatchCard>> {
  const result = await drawTransaction(
    catalog,
    albums,
    theme,
    pack,
    quantity,
    random,
    target,
    (entry) => peek?.(entry.recordingId),
    expectedStock,
    Math.random,
    true,
  )
  if ('missing' in result) throw new Error('未能完成开包。')
  return result
}

// 首次只使用轻索引预选。缺少详情时不写入任何表，释放事务后才请求分片。
// 再次进入事务会读到其他页面的收藏及库存变化，沿用本次点击的随机序列。
export async function drawIndexedPacks(
  catalog: RecordingIndex[],
  albums: Album[],
  theme: Theme,
  pack: Pack,
  quantity: DrawQuantity,
  random: () => number,
  target: Target | undefined,
  resolve: (ids: string[]) => Promise<Recording[]>,
  expectedStock?: Stock,
): Promise<DrawResult<Drawn>> {
  const details = new Map<string, Recording>()
  const values: number[] = []
  let salt: number | undefined
  const maxLoads = 3
  for (let pass = 0; pass <= maxLoads; pass++) {
    let offset = 0
    const result = await drawTransaction(
      catalog,
      albums,
      theme,
      pack,
      quantity,
      () => (values[offset++] ??= random()),
      target,
      (entry) => details.get(entry.recordingId),
      expectedStock,
      () => (salt ??= Math.random()),
    )
    if (!('missing' in result)) return result as DrawResult<Drawn>
    expectedStock ??= result.stock
    if (pass === maxLoads) break
    const expected = new Set(result.missing)
    const rows = await resolve(result.missing)
    for (const row of rows) {
      if (!isRecording(row) || !expected.delete(row.recordingId)) {
        throw new Error('录音详情与目录不一致，请刷新后重试。')
      }
      details.set(row.recordingId, row)
    }
    if (expected.size) throw new Error('录音详情不完整，请重试。')
  }
  throw new Error('其他页面正在更新收藏，请稍后重试。')
}

async function drawTransaction<T extends RecordingIndex>(
  catalog: T[],
  albums: Album[],
  theme: Theme,
  pack: Pack,
  quantity: DrawQuantity,
  random: () => number,
  target: Target | undefined,
  lookup: (entry: T) => Recording | undefined,
  expectedStock?: Stock,
  salt = Math.random,
  allowPending = false,
): Promise<DrawResult<BatchCard> | { missing: string[]; stock: Stock }> {
  if (target && pack !== 'theme') throw new Error('只有录音专题可定向收藏。')
  if (!Object.hasOwn(packSizes, pack)) throw new Error('未知卡包。')
  if (
    quantity !== 'all' &&
    (!Number.isInteger(quantity) || quantity < 1 || quantity > (pack === 'basic' ? 10 : 1))
  ) {
    throw new Error('开包数量无效。')
  }

  // 持锁后检查最新心愿和歌手进度，连同本批历史记录一起提交。
  return db
    .transaction('rw', drawTables, async () => {
      const game = await loadGame()
      // 在同一个事务里保存结算差额，避免其他标签页开包改变当前翻卡页的奖励。
      const before = { xp: game.xp, level: level(game), trophies: game.trophies.length }
      const receipt = (): Receipt => ({
        xp: game.xp - before.xp,
        level: level(game),
        levelUps: level(game) - before.level,
        trophies: game.trophies.slice(before.trophies),
        achievements: [],
      })
      const stock = { ...game.stock }
      const plan = reservePacks(game, pack, quantity, expectedStock)
      const total = plan.reduce((sum, part) => sum + part.count, 0)
      // 极端外部存档不能生成超过数组索引范围的翻卡结果。
      if (plan.reduce((sum, part) => sum + part.count * packSizes[part.kind], 0) > 0xffffffff)
        throw new ClaimError('卡包数量超出浏览器处理范围。')

      const seen = new Set(await owned.toCollection().primaryKeys())
      const label = quantity === 'all' ? '全部卡包' : packLabel(pack, theme, target)
      const meta = getCatalogMeta(catalog)

      // 一次 O(seen.size) 统计各档已拥有计数，便于未拥有档位直接 O(1) 虚拟抽卡零数组复制。
      const seenByTier = new Uint32Array(rarities.length)
      let seenUnrated = 0
      let priorCount = 0
      for (const id of seen) {
        const pos = meta.positionById.get(id)
        if (pos === undefined) continue
        priorCount++
        const tIdx = meta.tierOf[pos]
        if (tIdx < rarities.length) seenByTier[tIdx]++
        else seenUnrated++
      }

      let themeSource: TierIndexBuckets<T> | null = null
      let remainingPool = catalog.length - priorCount

      if (target?.kind === 'artist') {
        const candidates = meta.artistGroups().byName.get(target.artist) ?? []
        if (!candidates.some((r) => seen.has(r.recordingId)))
          throw new ClaimError('收集这位歌手的第一张录音卡后解锁。')
        const fresh = recordingPool(candidates, seen, 'all')
        themeSource = buildDirectBuckets(fresh)
        remainingPool = fresh.length
      } else if (target?.kind === 'topic') {
        if (!topicLabel(target.facets)) throw new ClaimError('请至少选择一项专题条件。')
        const fresh = recordingPool(
          catalog.filter((r) => matchesTopic(r, target.facets)),
          seen,
          'all',
        )
        themeSource = buildDirectBuckets(fresh)
        remainingPool = fresh.length
      } else if (target?.kind === 'wishes') {
        const wanted = new Set(await wishes.toCollection().primaryKeys())
        const fresh: T[] = []
        for (const id of wanted) {
          if (seen.has(id)) continue
          const rec = meta.byId.get(id)
          if (rec) fresh.push(rec)
        }
        themeSource = buildDirectBuckets(fresh)
        remainingPool = fresh.length
      } else if (pack === 'theme') {
        themeSource = meta.themeBuckets(theme)
        if (theme === 'all') {
          remainingPool = catalog.length - priorCount
        } else {
          let ownedInTheme = 0
          for (const id of seen) {
            const rec = meta.byId.get(id)
            if (rec && rec.themes.includes(theme)) ownedInTheme++
          }
          remainingPool = themeSource.total - ownedInTheme
        }
      }

      if (pack === 'theme' && remainingPool <= 0) return { batch: [], receipt: receipt(), label, quantity: 0 }

      // 多包同开时单遍预热所有涉及的定向包分桶，避免多次遍历全库。
      if (plan.length > 1) {
        meta.warmScopedBuckets(
          plan.map((p) => p.kind),
          albums,
        )
      }

      const missing: string[] = []
      const batch: BatchCard[] = []
      const records: Owned[] = []
      const tunes: Melody[] = []
      const collectedAt = Date.now()
      const parts: LogPart[] = []
      const allGroup = makeLazyGroup(meta.allByTier)

      for (const { kind, count } of plan) {
        const title = packLabel(kind, theme, target)
        const scopedSource = kind === 'theme' ? themeSource! : meta.scopedBuckets(kind, albums)
        const isAll = scopedSource === meta.allByTier
        const scoped = isAll ? allGroup : makeLazyGroup(scopedSource)
        const fallback = kind === 'theme' || isAll ? null : allGroup
        let start = batch.length
        let xp = game.xp
        let packsInLog = 0
        for (let i = 0; i < count; i++) {
          const size = kind === 'theme' ? Math.min(packSizes.theme, remainingPool) : packSizes[kind]
          for (let j = 0; j < size; j++) {
            const rarity = roll(game, kind, random)
            if (kind === 'theme' || (rarity !== 'N' && remainingPool > 0)) {
              const entry = (popLazyTiered(scoped, rarity, seen, seenByTier, seenUnrated, random) ??
                (fallback
                  ? popLazyTiered(fallback, rarity, seen, seenByTier, seenUnrated, random)
                  : undefined))!
              const { recordingId } = entry
              records.push({ recordingId, collectedAt, rarity, favorite: false })
              seen.add(recordingId)
              const pos = meta.positionById.get(recordingId)
              if (pos !== undefined) {
                const tIdx = meta.tierOf[pos]
                if (tIdx < rarities.length) seenByTier[tIdx]++
                else seenUnrated++
              }
              remainingPool--
              const record = lookup(entry)
              if (record) batch.push({ record, rarity })
              else if (allowPending) batch.push({ entry, rarity })
              else missing.push(recordingId)
            } else {
              const melody = newMelody(game, rarity, collectedAt, salt)
              tunes.push(melody)
              batch.push({ melody, rarity })
            }
            gainCard(game, rarity, kind)
          }
          game.opened++
          awardTrophies(game, priorCount + records.length)
          // 保留原存档的一批最多 10 张规则。基础包可合并，其余按包分组。
          packsInLog++
          if (kind !== 'basic' || packsInLog === 10 || i === count - 1) {
            parts.push({ start, end: batch.length, label: title, xp: game.xp - xp, quantity: packsInLog })
            start = batch.length
            xp = game.xp
            packsInLog = 0
          }
        }
      }

      if (missing.length) return { missing, stock }
      if (records.length) {
        await owned.bulkAdd(records)
        const wishKeys = await wishes.toCollection().primaryKeys()
        if (wishKeys.length) {
          const wishSet = new Set(wishKeys)
          const toRemove: string[] = []
          for (let i = 0; i < records.length; i++) {
            const id = records[i].recordingId
            if (wishSet.has(id)) toRemove.push(id)
          }
          if (toRemove.length) await wishes.bulkDelete(toRemove)
        }
        await unlockAlbums(albums, seen)
      }
      if (tunes.length) await saveMelodies(tunes)
      await gameStore.put(game, profile)
      const result = receipt()
      result.achievements = newAchievements(catalog, albums, seen, game.melodyCount, batch).map(
        (a) => a.title,
      )
      await addLogs(batch, parts, collectedAt)
      return { batch, receipt: result, label, quantity: total }
    })
    .catch(saveError)
}

async function updateInventory<T>(change: (game: Game) => T): Promise<T> {
  return db
    .transaction('rw', gameStore, async () => {
      const game = await loadGame()
      const result = change(game)
      await gameStore.put(game, profile)
      return result
    })
    .catch(saveError)
}

function grantChests(game: Game, count: number): StockPack[] {
  if (!count) throw new ClaimError('暂无可开启的宝箱。')
  const packs = Array.from({ length: count }, () => chestPack())
  for (const kind of packs) game.stock[kind]++
  game.chests -= count
  return packs
}

export function claimChest(): Promise<StockPack> {
  return updateInventory((game) => grantChests(game, Math.min(game.chests, 1))[0])
}

export function claimAllChests(): Promise<StockPack[]> {
  return updateInventory((game) => grantChests(game, game.chests))
}

export function claimSupply(now = Date.now()): Promise<void> {
  return updateInventory((game) => {
    if (!Number.isSafeInteger(now) || now < game.supplyAt) throw new ClaimError('补给尚未到达。')
    game.stock.basic += 5
    game.supplyAt = now + 5 * 60_000
  })
}

export function claimGoldSupply(now = Date.now()): Promise<void> {
  return updateInventory((game) => {
    if (level(game) < GOLD_SUPPLY_LEVEL) throw new ClaimError(`达到 ${GOLD_SUPPLY_LEVEL} 级后解锁黄金包补给。`)
    if (!Number.isSafeInteger(now) || now < game.goldSupplyAt) throw new ClaimError('黄金包补给冷却中。')
    game.stock.gold += 1
    game.goldSupplyAt = now + GOLD_SUPPLY_COOLDOWN_MS
  })
}

export function recyclePacks(
  selection: Partial<Record<StockPack, number>>,
): Promise<{ recycled: number; gainedTickets: number }> {
  return updateInventory((game) => {
    let recycled = 0
    let gainedTickets = 0
    for (const kind of stockPacks) {
      const qty = selection[kind] ?? 0
      if (!qty) continue
      if (!Number.isSafeInteger(qty) || qty < 0) throw new ClaimError('回收数量无效。')
      if (game.stock[kind] < qty) throw new ClaimError(`${stockInfo[kind].label}包库存不足。`)
      game.stock[kind] -= qty
      recycled += qty
      gainedTickets += qty * packRecycleValue[kind]
    }
    if (!recycled) throw new ClaimError('请选择要回收的卡包。')
    game.tickets += gainedTickets
    return { recycled, gainedTickets }
  })
}

export function exchangePacks(
  target: StockPack,
  count: number,
): Promise<{ spentTickets: number; received: number }> {
  return updateInventory((game) => {
    if (!Object.hasOwn(packExchangeCost, target)) throw new ClaimError('未知目标卡包。')
    if (!Number.isSafeInteger(count) || count < 1) throw new ClaimError('兑换数量无效。')
    const spentTickets = packExchangeCost[target] * count
    if (game.tickets < spentTickets) throw new ClaimError('唱片兑换券不足。')
    game.tickets -= spentTickets
    game.stock[target] += count
    return { spentTickets, received: count }
  })
}

export function convertAllPacksTo(target: StockPack): Promise<{
  recycledPacks: number
  gainedTickets: number
  received: number
  spentTickets: number
  remainingTickets: number
}> {
  return updateInventory((game) => {
    if (!Object.hasOwn(packExchangeCost, target)) throw new ClaimError('未知目标卡包。')
    let recycledPacks = 0
    let gainedTickets = 0
    for (const kind of stockPacks) {
      if (kind === target) continue
      const qty = game.stock[kind]
      if (qty > 0) {
        recycledPacks += qty
        gainedTickets += qty * packRecycleValue[kind]
      }
    }
    const totalTickets = game.tickets + gainedTickets
    const cost = packExchangeCost[target]
    const received = Math.floor(totalTickets / cost)
    if (received < 1) throw new ClaimError(`其余卡包与兑换券合计 ${totalTickets} 券，不足兑换 1 包（需 ${cost} 券）。`)
    for (const kind of stockPacks) {
      if (kind !== target) game.stock[kind] = 0
    }
    const spentTickets = received * cost
    game.tickets = totalTickets - spentTickets
    game.stock[target] += received
    return { recycledPacks, gainedTickets, received, spentTickets, remainingTickets: game.tickets }
  })
}

export function claimShelf(slot: number, index: number, now = Date.now()): Promise<StockPack> {
  return updateInventory((game) => {
    if (level(game) < 2) throw new ClaimError('达到 2 级后解锁货架。')
    if (!Number.isSafeInteger(now) || now < 0 || slot !== shelfSlot(now) || slot < game.shelfSlot) {
      throw new ClaimError('货架已更新，请重新选择。')
    }
    const packs = shelfPacks(slot)
    if (!Number.isInteger(index) || index < 0 || index >= packs.length)
      throw new ClaimError('无效货架位置。')
    if (slot !== game.shelfSlot) {
      game.shelfSlot = slot
      game.shelfTaken = []
    }
    if (game.shelfTaken.includes(index)) throw new ClaimError('该位置的卡包已领取。')
    game.shelfTaken.push(index)
    const pack = packs[index]
    game.stock[pack]++
    return pack
  })
}

export function claimAllMarket(now = Date.now()): Promise<{
  packs: Partial<Record<StockPack, number>>
  totalPacks: number
  claimedItems: number
}> {
  return updateInventory((game) => {
    if (!Number.isSafeInteger(now) || now < 0) throw new ClaimError('补给状态无效，请重试。')
    const gained: Partial<Record<StockPack, number>> = {}
    let totalPacks = 0
    let claimedItems = 0
    const add = (kind: StockPack, qty: number) => {
      game.stock[kind] += qty
      gained[kind] = (gained[kind] ?? 0) + qty
      totalPacks += qty
      claimedItems++
    }
    const lv = level(game)
    if (now >= game.supplyAt) {
      add('basic', 5)
      game.supplyAt = now + 5 * 60_000
    }
    if (lv >= GOLD_SUPPLY_LEVEL && now >= game.goldSupplyAt) {
      add('gold', 1)
      game.goldSupplyAt = now + GOLD_SUPPLY_COOLDOWN_MS
    }
    if (lv >= 2) {
      const slot = shelfSlot(now)
      if (slot >= game.shelfSlot) {
        if (slot !== game.shelfSlot) {
          game.shelfSlot = slot
          game.shelfTaken = []
        }
        const shelf = shelfPacks(slot)
        for (let i = 0; i < shelf.length; i++) {
          if (game.shelfTaken.includes(i)) continue
          game.shelfTaken.push(i)
          add(shelf[i], 1)
        }
      }
    }
    if (!claimedItems) throw new ClaimError('当前没有可领取的免费补给。')
    return { packs: gained, totalPacks, claimedItems }
  })
}
