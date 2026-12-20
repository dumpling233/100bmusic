import { parseAlbums, parseCatalog, parseLatest, type Album, type Recording, type RecordingIndex } from './library'
import { shardDirectory } from './catalogShards'

declare const __MUSIC_CATALOG__: string | undefined

export type CatalogSource = 'embedded' | 'remote' | 'cache' | 'static' | 'shards'
export type CatalogDirectory = {
  entries: RecordingIndex[]
  albums: Album[]
  source: CatalogSource
  shardCount: number
  latest?: ReadonlySet<string>
  initial: Recording[]
  peek?: (id: string) => Recording | undefined
  resolve: (ids: string[]) => Promise<Recording[]>
  resolveStream?: (
    ids: string[],
    onChunk: (records: Recording[]) => void,
    signal?: AbortSignal,
  ) => Promise<{ failed: string[] }>
  search?: () => Promise<[string, string, string][]>
}
type NetworkSource = Exclude<CatalogSource, 'cache' | 'embedded'>
type Reader<T> = (bytes: ArrayBuffer) => T | Promise<T>
const staticUrl = import.meta.env.BASE_URL + 'catalog.json'
const indexUrl = import.meta.env.BASE_URL + 'catalog.index.json'
const anonymous = { credentials: 'omit', referrerPolicy: 'no-referrer' } as const

function rosterUrl() {
  const value = import.meta.env.VITE_ROSTER_URL?.trim()
  if (!value) return
  try {
    const url = new URL(value, globalThis.location?.href)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return
    url.hash = ''
    return url.href
  } catch {
    // 配置无效时仍可直接使用随站发布的曲库。
  }
}

// Older browsers may support fetch cancellation but lack throwIfAborted().
function checkAbort(signal: AbortSignal) {
  if (signal.aborted) throw signal.reason ?? new DOMException('加载已取消', 'AbortError')
}

// Cache Storage 不支持 AbortSignal。超时或切换页面时也要及时结束等待。
async function within<T>(
  parent: AbortSignal,
  ms: number,
  task: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  checkAbort(parent)
  const controller = new AbortController()
  const abort = () => controller.abort()
  const stopped = new Promise<never>((_, reject) =>
    controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true }),
  )
  const timer = setTimeout(abort, ms)
  parent.addEventListener('abort', abort, { once: true })
  try {
    return await Promise.race([task(controller.signal), stopped])
  } finally {
    clearTimeout(timer)
    parent.removeEventListener('abort', abort)
  }
}

async function unpack(response: Response, signal: AbortSignal) {
  checkAbort(signal)
  if (!response.ok) throw new Error('无法读取曲库')
  // 部分静态托管已通过 Content-Encoding 解压。摘要始终基于原始 JSON 字节。
  const bytes = await response.arrayBuffer()
  const prefix = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength))
  if (prefix[0] === 0x1f && prefix[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    return new Response(stream).arrayBuffer()
  }
  return bytes
}

const cacheHandles = new WeakMap<CacheStorage, Map<string, Promise<Cache>>>()

function openCache(store: string): Promise<Cache> | undefined {
  const storage = globalThis.caches
  if (!storage) return
  let map = cacheHandles.get(storage)
  if (!map) {
    map = new Map()
    cacheHandles.set(storage, map)
  }
  let handle = map.get(store)
  if (!handle) {
    handle = storage.open(store).catch((error) => {
      map?.delete(store)
      throw error
    })
    map.set(store, handle)
  }
  return handle
}

async function remember(store: string, url: string, bytes: ArrayBuffer, signal: AbortSignal) {
  try {
    const cache = await openCache(store)
    if (!cache || signal.aborted) return
    await cache.put(url, new Response(bytes, { headers: { 'Content-Type': 'application/json' } }))
  } catch {
    // 缓存不可用不影响已通过校验的结果。
  }
}

function evictCache(cache: Cache | undefined, url: string) {
  try {
    void cache?.delete?.(url)?.catch?.(() => {})
  } catch {
    /* 缓存清理失败不影响主链路降级 */
  }
}

async function fromCache<T>(store: string, url: string, signal: AbortSignal, read: Reader<T>) {
  try {
    return await within(signal, 1000, async (child) => {
      const cache = await openCache(store)
      checkAbort(child)
      const response = await cache?.match(url)
      if (!response) return
      try {
        const bytes = await unpack(response, child)
        checkAbort(child)
        return await read(bytes)
      } catch (err) {
        if (!signal.aborted && !child.aborted) evictCache(cache, url)
        throw err
      }
    })
  } catch {
    checkAbort(signal)
  }
}

async function download<T>(
  store: string,
  url: string,
  signal: AbortSignal,
  read: Reader<T>,
  options: RequestInit,
  gzip: boolean,
): Promise<T> {
  async function attempt(path: string) {
    checkAbort(signal)
    const bytes = await unpack(await fetch(path, { ...options, signal }), signal)
    checkAbort(signal)
    const value = await read(bytes)
    checkAbort(signal)
    void remember(store, url, bytes, signal)
    return value
  }
  if (gzip && typeof DecompressionStream === 'function') {
    try {
      return await attempt(url + '.gz')
    } catch {
      checkAbort(signal)
    }
  }
  return attempt(url)
}

const utf8Decoder = new TextDecoder('utf-8', { fatal: true })
const hexLut = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))

function toHex(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer)
  let out = ''
  for (let i = 0; i < bytes.length; i++) out += hexLut[bytes[i]]
  return out
}

const json = (bytes: ArrayBuffer): unknown => JSON.parse(utf8Decoder.decode(bytes))

// 独立 Web Worker 后台解压并 JSON.parse 轻索引，避免首屏阻塞 3D 舞台与主线程交互。
// 始终保留一份输入缓冲副本（压缩态仅 ~1.4MB），以便 Worker 异常时无损回退主线程解析，并按压缩态写入 Cache Storage。
async function parseJsonOffThread(bytes: ArrayBuffer, signal: AbortSignal): Promise<unknown> {
  checkAbort(signal)
  if (typeof Worker !== 'function') {
    const raw = await unpackRawBytes(bytes)
    checkAbort(signal)
    return json(raw)
  }
  const fallbackCopy = bytes.slice(0)
  return new Promise((resolve, reject) => {
    let worker: Worker
    try {
      worker = new Worker(new URL('./catalogParseWorker.ts', import.meta.url), { type: 'module' })
    } catch {
      void unpackRawBytes(fallbackCopy).then(
        (raw) => resolve(json(raw)),
        (err) => reject(err),
      )
      return
    }
    const onAbort = () => {
      worker.terminate()
      reject(signal.reason ?? new DOMException('加载已取消', 'AbortError'))
    }
    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
    worker.onmessage = (event: MessageEvent<{ data?: unknown; error?: string }>) => {
      signal.removeEventListener('abort', onAbort)
      worker.terminate()
      if (event.data.error) reject(new Error(event.data.error))
      else resolve(event.data.data)
    }
    worker.onerror = () => {
      signal.removeEventListener('abort', onAbort)
      worker.terminate()
      // Worker 不可用时使用未分离的副本无缝回退主线程解析
      void unpackRawBytes(fallbackCopy).then(
        (raw) => resolve(json(raw)),
        (err) => reject(err),
      )
    }
    worker.postMessage({ id: 1, bytes }, [bytes])
  })
}

async function unpackRawBytes(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  const prefix = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength))
  if (prefix[0] === 0x1f && prefix[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    return new Response(stream).arrayBuffer()
  }
  return bytes
}

// 不可变分片只从索引所在目录读取，不接受名录指定的任意资源地址。
function partReader(base: string, signal: AbortSignal) {
  return async <T>(hash: string, parse: (value: unknown) => T): Promise<T> => {
    const store = '100b-music-parts-v2'
    const url = base + 'catalog-parts/' + hash + '.json'
    const read = async (bytes: ArrayBuffer) => {
      const digest = await crypto.subtle.digest('SHA-256', bytes)
      if (hash !== toHex(digest)) throw new Error('曲库分片校验失败。')
      return parse(json(bytes))
    }
    const saved = await fromCache(store, url, signal, read)
    checkAbort(signal)
    if (saved) return saved
    try {
      return await within(signal, 10000, (child) =>
        download(store, url, child, read, { ...anonymous, cache: 'force-cache' }, true),
      )
    } catch {
      checkAbort(signal)
      throw new Error('曲库分片加载失败，请检查网络后重试。')
    }
  }
}

function parseFull(data: unknown) {
  const catalog = parseCatalog(data)
  return { catalog, albums: parseAlbums(data, catalog) }
}

function fullDirectory(data: unknown, signal: AbortSignal): Omit<CatalogDirectory, 'source'> {
  const { catalog, albums } = parseFull(data)
  const records = new Map(catalog.map((r) => [r.recordingId, r]))
  return {
    entries: catalog,
    latest: parseLatest(data, records),
    albums,
    initial: catalog,
    shardCount: 0,
    peek: (id) => records.get(id),
    async resolve(ids) {
      checkAbort(signal)
      return ids.map((id) => {
        const record = records.get(id)
        if (!record) throw new Error('找不到指定录音。')
        return record
      })
    },
    async resolveStream(ids, onChunk, childSignal) {
      checkAbort(signal)
      if (childSignal?.aborted) return { failed: [] }
      const found: Recording[] = []
      const failed: string[] = []
      for (const id of ids) {
        const record = records.get(id)
        if (record) found.push(record)
        else failed.push(id)
      }
      if (found.length) onChunk(found)
      return { failed }
    },
  }
}

async function openCatalog<T extends object>(
  signal: AbortSignal,
  full: (value: unknown) => T,
  sharded?: (value: unknown, base: string) => T,
): Promise<T & { source: CatalogSource }> {
  checkAbort(signal)
  if (typeof __MUSIC_CATALOG__ === 'string') {
    return { ...full(JSON.parse(__MUSIC_CATALOG__)), source: 'embedded' }
  }
  function candidate(source: NetworkSource, url: string, parse: (value: unknown) => T) {
    const read = (bytes: ArrayBuffer) => parse(json(bytes))
    const store = '100b-music-roster-' + source + '-v1'
    const remote = source === 'remote'
    const options: RequestInit = { cache: 'no-cache', ...(remote ? anonymous : {}) }
    return {
      async network() {
        const run = (child: AbortSignal) => download(store, url, child, read, options, !remote)
        const timeoutMs = source === 'remote' ? 4000 : 12000
        const data = await (source === 'static' && !sharded ? run(signal) : within(signal, timeoutMs, run))
        checkAbort(signal)
        return { ...data, source }
      },
      async cached() {
        const data = await fromCache(store, url, signal, read)
        checkAbort(signal)
        if (data) return { ...data, source: 'cache' as const }
      },
    }
  }

  const remoteUrl = rosterUrl()
  if (remoteUrl) {
    const remote = candidate('remote', remoteUrl, (value) =>
      sharded && value && typeof value === 'object' && 'schemaVersion' in value && value.schemaVersion === 2
        ? sharded(value, new URL('.', remoteUrl).href)
        : full(value),
    )
    try {
      return await remote.network()
    } catch {
      checkAbort(signal)
      const saved = await remote.cached()
      if (saved) return saved
    }
  }

  // 先请求当前发布物，防止撤下分片版后过期索引挡住有效的整库。
  const index =
    sharded && candidate('shards', indexUrl, (value) => sharded(value, import.meta.env.BASE_URL))
  if (index) {
    try {
      return await index.network()
    } catch {
      checkAbort(signal)
    }
  }
  const legacy = candidate('static', staticUrl, full)
  try {
    return await legacy.network()
  } catch (error) {
    checkAbort(signal)
    const cached = (await index?.cached()) ?? (await legacy.cached())
    if (cached) return cached
    throw error
  }
}

// 旧版调用仍显式请求完整 v1 目录。
export function loadCatalog(signal: AbortSignal) {
  return openCatalog(signal, parseFull)
}

export function loadDirectory(signal: AbortSignal): Promise<CatalogDirectory> {
  // 不支持内容摘要校验时，只使用完整名录。
  return openCatalog(
    signal,
    (data) => fullDirectory(data, signal),
    globalThis.crypto?.subtle
      ? (data, base) => shardDirectory(data, signal, partReader(base, signal))
      : undefined,
  )
}

function directorySignature(dir: CatalogDirectory): string {
  const first = dir.entries[0]?.recordingId ?? ''
  const last = dir.entries[dir.entries.length - 1]?.recordingId ?? ''
  return `${dir.entries.length}:${dir.shardCount}:${dir.albums.length}:${dir.latest?.size ?? 0}:${first}:${last}`
}

// 面向真实用户的极速 SWR 启动加载器：
// 1) 二次访问优先秒读本地 Cache Storage + Web Worker 后台解析，零网络等待；后台静默比对更新。
// 2) 首次访问直接命中 index.html preload 预加载的压缩索引并在 Worker 中解压解析，不阻塞主线程。
// 3) 若配置了外置 VITE_ROSTER_URL 或内置构建，沿用标准 loadDirectory 语义。
export async function loadDirectoryFast(
  signal: AbortSignal,
  onUpdate?: (fresh: CatalogDirectory) => void,
): Promise<CatalogDirectory> {
  checkAbort(signal)
  if (typeof __MUSIC_CATALOG__ === 'string' || rosterUrl() || !globalThis.crypto?.subtle) {
    return loadDirectory(signal)
  }

  const store = '100b-music-roster-shards-v1'
  const buildSharded = (data: unknown): CatalogDirectory => ({
    ...shardDirectory(data, signal, partReader(import.meta.env.BASE_URL, signal)),
    source: 'shards',
  })

  async function readCachedIndex(): Promise<CatalogDirectory | undefined> {
    try {
      return await within(signal, 1500, async (child) => {
        const cache = await openCache(store)
        checkAbort(child)
        const response = await cache?.match(indexUrl)
        if (!response) return
        try {
          const bytes = await response.arrayBuffer()
          checkAbort(child)
          const data = await parseJsonOffThread(bytes, child)
          checkAbort(child)
          return { ...buildSharded(data), source: 'cache' as const }
        } catch (err) {
          if (!signal.aborted && !child.aborted) evictCache(cache, indexUrl)
          throw err
        }
      })
    } catch {
      checkAbort(signal)
    }
  }

  async function fetchFreshIndex(cacheMode: RequestCache): Promise<CatalogDirectory> {
    const attempt = async (path: string) => {
      checkAbort(signal)
      const response = await fetch(path, { cache: cacheMode, credentials: 'same-origin', signal })
      checkAbort(signal)
      if (!response.ok) throw new Error('无法读取曲库')
      const bytes = await response.arrayBuffer()
      checkAbort(signal)
      // 保留压缩原字节写入 Cache Storage（~1.4MB 替代 14.7MB，二次启动读盘快 10 倍）
      const cacheBytes = bytes.slice(0)
      const data = await parseJsonOffThread(bytes, signal)
      checkAbort(signal)
      const dir = buildSharded(data)
      void remember(store, indexUrl, cacheBytes, signal)
      return dir
    }
    return within(signal, 12000, async () => {
      if (typeof DecompressionStream === 'function') {
        try {
          return await attempt(indexUrl + '.gz')
        } catch {
          checkAbort(signal)
        }
      }
      return attempt(indexUrl)
    })
  }

  // 1) 命中本地缓存时瞬间返回（0ms 网络 RTT），后台静默核验新版本。
  const cached = await readCachedIndex()
  if (cached) {
    const prevSig = directorySignature(cached)
    void fetchFreshIndex('no-cache')
      .then((fresh) => {
        if (!signal.aborted && directorySignature(fresh) !== prevSig) {
          onUpdate?.(fresh)
        }
      })
      .catch(() => {})
    return cached
  }

  // 2) 首次访问直接复用 <link rel="preload"> 预载流，在 Worker 解压解析；失败则回退标准加载链路。
  try {
    return await fetchFreshIndex('default')
  } catch {
    checkAbort(signal)
    return loadDirectory(signal)
  }
}
