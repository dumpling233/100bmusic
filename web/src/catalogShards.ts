import type { CatalogDirectory } from './catalogLoader'
import { isRecordingIndex, parseAlbums, parseCatalog, parseLatest, type Recording, type RecordingIndex } from './library'

type PartReader = <T>(hash: string, parse: (value: unknown) => T) => Promise<T>
type Shard = { hash: string; count: number; start: number }
type SearchRow = [string, string, string]
const maxConcurrent = 12
const retainedParts = 196
const isHash = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)

function sameEntry(record: Recording, entry: RecordingIndex) {
  return (
    record.recordingId === entry.recordingId &&
    record.songId === entry.songId &&
    record.artist === entry.artist &&
    record.year === entry.year &&
    record.genre === entry.genre &&
    record.region === entry.region &&
    record.popularity === entry.popularity &&
    record.tier === entry.tier &&
    record.themes.length === entry.themes.length &&
    record.themes.every((v, i) => v === entry.themes[i])
  )
}

function isSearchRow(row: unknown): row is SearchRow {
  return (
    Array.isArray(row) &&
    row.length === 3 &&
    row.every(
      (value) =>
        typeof value === 'string' && value.length > 0 && value.trim() === value && !value.includes('\0'),
    )
  )
}

function parseIndex(value: unknown) {
  if (
    !value ||
    typeof value !== 'object' ||
    !('schemaVersion' in value) ||
    value.schemaVersion !== 2 ||
    !('entries' in value) ||
    !Array.isArray(value.entries) ||
    !value.entries.length ||
    !('shards' in value) ||
    !Array.isArray(value.shards) ||
    !value.shards.length
  ) {
    throw new Error('无效的分片曲库索引。')
  }
  const entries: RecordingIndex[] = []
  const locations = new Map<string, { part: Shard; offset: number }>()
  const hashes = new Set<string>()
  for (const shard of value.shards) {
    if (
      !shard ||
      !isHash(shard.hash) ||
      hashes.has(shard.hash) ||
      !Number.isSafeInteger(shard.count) ||
      shard.count < 1 ||
      shard.count > value.entries.length - entries.length
    ) {
      throw new Error('无效的曲库分片范围。')
    }
    const part: Shard = { hash: shard.hash, count: shard.count, start: entries.length }
    hashes.add(part.hash)
    for (let offset = 0; offset < part.count; offset++) {
      const row: unknown = value.entries[entries.length]
      if (!isRecordingIndex(row) || locations.has(row.recordingId))
        throw new Error('曲库索引中的录音无效或重复。')
      entries.push(row)
      locations.set(row.recordingId, { part, offset })
    }
  }
  if (entries.length !== value.entries.length) throw new Error('曲库分片与索引数量不符。')
  const searchHash = 'searchHash' in value ? value.searchHash : undefined
  if (searchHash !== undefined && (!isHash(searchHash) || hashes.has(searchHash)))
    throw new Error('无效的搜索文件编号。')
  const albums = 'albums' in value ? value.albums : []
  return {
    entries,
    locations,
    latest: parseLatest(value, locations),
    shardCount: hashes.size,
    searchHash,
    albums:
      Array.isArray(albums) && !albums.length ? [] : parseAlbums({ schemaVersion: 1, albums }, entries),
  }
}

// 所有调用者共享上限，重复请求在排队时就能复用同一个 Promise。
function limiter(signal: AbortSignal) {
  let active = 0
  const queue: (() => void)[] = []
  return async <T>(job: () => Promise<T>) => {
    if (active < maxConcurrent) active++
    else await new Promise<void>((resolve) => queue.push(resolve))
    try {
      if (signal.aborted) throw signal.reason
      return await job()
    } finally {
      const resume = queue.shift()
      if (resume) resume()
      else active--
    }
  }
}

export function shardDirectory(
  value: unknown,
  signal: AbortSignal,
  readPart: PartReader,
): Omit<CatalogDirectory, 'source'> {
  const { entries, locations, albums, shardCount, searchHash, latest } = parseIndex(value)
  const run = limiter(signal)
  const pending = new Map<Shard, Promise<Recording[]>>()
  const loaded = new Map<Shard, Recording[]>()

  function load(part: Shard) {
    const ready = loaded.get(part)
    if (ready) {
      loaded.delete(part)
      loaded.set(part, ready)
      return ready
    }
    const previous = pending.get(part)
    if (previous) return previous
    const request = run(async () => {
      const rows = await readPart(part.hash, (data) => {
        const records = parseCatalog(data)
        if (
          records.length !== part.count ||
          !records.every((row, i) => sameEntry(row, entries[part.start + i]))
        ) {
          throw new Error('录音与曲库索引不匹配。')
        }
        return records
      })
      // 长时间浏览仅在内存保留最近使用的分片，其他分片可从持久缓存读取。
      if (loaded.size >= retainedParts) loaded.delete(loaded.keys().next().value!)
      loaded.set(part, rows)
      return rows
    }).finally(() => pending.delete(part))
    pending.set(part, request)
    return request
  }

  let searchData: Promise<SearchRow[]> | undefined
  function search(hash: string) {
    if (signal.aborted) return Promise.reject(signal.reason)
    return (searchData ??= run(() =>
      readPart(hash, (data) => {
        if (!Array.isArray(data) || data.length !== entries.length || !data.every(isSearchRow)) {
          throw new Error('搜索数据与曲库索引不匹配。')
        }
        return data
      }),
    ).catch((error) => {
      searchData = undefined
      throw error
    }))
  }

  return {
    entries,
    albums,
    shardCount,
    latest,
    initial: [],
    ...(searchHash ? { search: () => search(searchHash) } : {}),
    async resolve(ids) {
      if (signal.aborted) throw signal.reason
      const positions = ids.map((id) => {
        const location = locations.get(id)
        if (!location) throw new Error('找不到指定录音。')
        return location
      })
      const parts = new Set(positions.map((location) => location.part))
      const rows = new Map<Shard, Recording[]>()
      // 共用迭代器逐片取任务。批次失败后停止调度，其余调用仍可复用已在传输的分片。
      const remaining = parts.values()
      let failed = false
      async function worker() {
        try {
          while (!failed) {
            const next = remaining.next()
            if (next.done) break
            rows.set(next.value, await load(next.value))
          }
        } catch (error) {
          failed = true
          throw error
        }
      }
      await Promise.all(Array.from({ length: Math.min(maxConcurrent, parts.size) }, worker))
      if (signal.aborted) throw signal.reason
      return positions.map(({ part, offset }) => rows.get(part)![offset])
    },
  }
}
