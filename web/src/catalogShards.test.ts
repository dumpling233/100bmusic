import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import data from '../public/catalog.json'
import { loadDirectory } from './catalogLoader'

const base = import.meta.env.BASE_URL
const indexUrl = base + 'catalog.index.json'
const legacyUrl = base + 'catalog.json'
const partUrl = (hash: string) => base + 'catalog-parts/' + hash + '.json'
const [first, second, third, fourth] = data.recordings
const tracks = [first, second, third, fourth]
const ids = tracks.map((r) => r.recordingId)
const entries = tracks.map(({ recordingId, songId, artist, year, themes, genre, region, popularity, tier }) => ({
  recordingId,
  songId,
  artist,
  year,
  themes,
  genre,
  region,
  ...(popularity !== undefined ? { popularity } : {}),
  ...(tier !== undefined ? { tier } : {}),
}))
const full = (recordings: typeof tracks) => ({ schemaVersion: 1, recordings })
const searchRows = tracks.map((r) => [r.title, r.album, r.version])
const album = { ...data.albums[0], recordingIds: ids, trackCount: ids.length }
const fileA = full([first, second])
const fileB = full([third, fourth])
const request = vi.fn<typeof fetch>()

async function digest(data: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(data))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

const hashA = await digest(fileA)
const hashB = await digest(fileB)
const searchHash = await digest(searchRows)
const index = {
  schemaVersion: 2,
  entries,
  searchHash,
  albums: [album],
  shards: [
    { hash: hashA, count: 2 },
    { hash: hashB, count: 2 },
  ],
}
const open = (signal = new AbortController().signal) => loadDirectory(signal)
const paths = () => request.mock.calls.map(([url]) => url)

function gzip(value: unknown) {
  return new Response(new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('gzip')))
}

function caches() {
  const saved = new Map<string, Response>()
  vi.stubGlobal('caches', {
    open: async () => ({
      put: async (url: string, response: Response) => saved.set(url, response),
      match: async (url: string) => saved.get(url)?.clone(),
    }),
  })
  return saved
}

beforeEach(() => {
  vi.stubEnv('VITE_ROSTER_URL', '')
  vi.stubGlobal('fetch', request)
  vi.stubGlobal('caches', undefined)
  request.mockReset().mockRejectedValue(new Error('没有可用响应'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('上新清单随索引或整库一次读取，两者均拒绝未知和重复录音', async () => {
  vi.stubEnv('VITE_ROSTER_URL', 'https://music.example/live.json')
  for (const catalog of [index, full(tracks)]) {
    request.mockResolvedValueOnce(Response.json({ ...catalog, latest: [ids[2], ids[0]] }))
    expect((await open()).latest).toEqual(new Set([ids[2], ids[0]]))
    for (const latest of [['absent'], [ids[1], ids[1]], null]) {
      request.mockResolvedValueOnce(Response.json({ ...catalog, latest }))
      request.mockResolvedValueOnce(gzip(index))
      const fallback = await open()
      expect(fallback.source).toBe('shards')
      expect(fallback.latest).toBeUndefined()
    }
  }
})

it('首页只取压缩索引，解析详情按 ID 顺序取回，跨请求合并相同分片', async () => {
  request
    .mockResolvedValueOnce(gzip(index))
    .mockResolvedValueOnce(gzip(fileB))
    .mockResolvedValueOnce(Response.json(fileA))
  const directory = await open()
  expect(directory).toMatchObject({
    entries,
    albums: [album],
    shardCount: 2,
    initial: [],
    source: 'shards',
  })
  expect(await directory.resolve([])).toEqual([])
  await expect(directory.resolve([ids[0], 'unpublished'])).rejects.toThrow('找不到')
  expect(paths()).toEqual([indexUrl + '.gz'])
  const [some, more] = await Promise.all([
    directory.resolve([ids[3], ids[0], ids[3]]),
    directory.resolve([ids[2], ids[1]]),
  ])
  expect(some).toEqual([fourth, first, fourth])
  expect(more).toEqual([third, second])
  expect(await directory.resolve(ids)).toEqual(tracks)
  expect(paths()).toEqual([indexUrl + '.gz', partUrl(hashB) + '.gz', partUrl(hashA) + '.gz'])
})

it('搜索单独下载三列文件，不下载详情。重试后并发与后续搜索共享结果', async () => {
  request
    .mockResolvedValueOnce(Response.json(index))
    .mockResolvedValueOnce(Response.json([]))
    .mockRejectedValueOnce(new TypeError('网络'))
    .mockResolvedValueOnce(gzip(searchRows))
  const directory = await open()
  await expect(directory.search!()).rejects.toThrow()
  expect(await Promise.all([directory.search!(), directory.search!()])).toEqual([searchRows, searchRows])
  expect(await directory.search!()).toEqual(searchRows)
  const url = partUrl(searchHash)
  expect(paths()).toEqual([indexUrl + '.gz', url + '.gz', url, url + '.gz'])
})

it.each(
  [
    null,
    [],
    [...searchRows, ['多余', '列', '数据']],
    [...searchRows.slice(1), ['少一列', '版本']],
    [...searchRows.slice(1), ['', '空标题', '版本']],
  ].map((value) => ({ value })),
)('即使摘要有效也拒绝结构不符的搜索数据 %#', async ({ value }) => {
  request
    .mockResolvedValueOnce(Response.json({ ...index, searchHash: await digest(value) }))
    .mockImplementation(async () => Response.json(value))
  const directory = await open()
  await expect(directory.search!()).rejects.toThrow()
})

it('无搜索文件或不支持解压时可直接使用普通索引与详情', async () => {
  vi.stubGlobal('DecompressionStream', undefined)
  request
    .mockResolvedValueOnce(Response.json({ ...index, searchHash: undefined }))
    .mockResolvedValueOnce(Response.json(fileA))
  const directory = await open()
  expect(directory.search).toBeUndefined()
  expect(await directory.resolve([ids[1]])).toEqual([second])
  expect(paths()).toEqual([indexUrl, partUrl(hashA)])
})

it('无内容摘要能力时在请求索引前退回完整 v1', async () => {
  vi.stubGlobal('crypto', undefined)
  request.mockResolvedValueOnce(gzip(full(tracks)))
  const directory = await open()
  expect(directory.source).toBe('static')
  expect(directory.shardCount).toBe(0)
  expect(directory.initial).toEqual(tracks)
  expect(await directory.resolve([ids[2]])).toEqual([third])
  expect(paths()).toEqual([legacyUrl + '.gz'])
})

it('内置版忽略名录地址，旧目录仍可按 ID 读取，不访问网络', async () => {
  vi.stubGlobal('__MUSIC_CATALOG__', JSON.stringify(full(tracks)))
  vi.stubEnv('VITE_ROSTER_URL', 'https://static.example/public/roster.json')
  const directory = await open()
  expect(directory.source).toBe('embedded')
  expect(await directory.resolve(ids)).toEqual(tracks)
  await expect(directory.resolve(['absent'])).rejects.toThrow('找不到')
  expect(request).not.toHaveBeenCalled()
})

it('独立索引相对自身所在目录加载，搜索和录音均不传递凭据、查询参数或页面来源', async () => {
  const remote = 'https://static.example/music/'
  const url = remote + 'custom.json?v=1'
  vi.stubEnv('VITE_ROSTER_URL', url)
  request
    .mockResolvedValueOnce(Response.json(index))
    .mockResolvedValueOnce(Response.json(searchRows))
    .mockResolvedValueOnce(gzip(fileA))
  const directory = await open()
  expect(directory.source).toBe('remote')
  expect(await directory.search!()).toEqual(searchRows)
  expect(await directory.resolve([ids[0]])).toEqual([first])
  expect(paths()).toEqual([
    url,
    remote + 'catalog-parts/' + searchHash + '.json.gz',
    remote + 'catalog-parts/' + hashA + '.json.gz',
  ])
  for (const [, init] of request.mock.calls)
    expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' })
})

it.each([
  ['未知版本', { schemaVersion: 3 }],
  ['无条目', { entries: [] }],
  ['缺失录音', { entries: entries.slice(1) }],
  ['重复录音', { entries: [entries[0], ...entries.slice(0, 3)] }],
  ['非法主题', { entries: [{ ...entries[0], themes: ['unknown'] }, ...entries.slice(1)] }],
  ['无效专辑', { albums: [{ ...album, recordingIds: ['missing'], trackCount: 1 }] }],
  ['分片不足', { shards: index.shards.slice(0, 1) }],
  ['非法数量', { shards: [{ hash: hashA, count: 3.5 }] }],
  ['重复分片', { shards: [index.shards[0], index.shards[0]] }],
  ['分片路径', { shards: [{ hash: '../unsafe', count: 4 }] }],
  ['搜索路径', { searchHash: 'https://other.example/music' }],
] as const)('索引%s，回退普通索引再读取原曲库', async (_, changes) => {
  request
    .mockResolvedValueOnce(Response.json({ ...index, ...changes }))
    .mockResolvedValueOnce(Response.json({ ...index, ...changes }))
    .mockResolvedValueOnce(gzip(full(tracks)))
  expect((await open()).source).toBe('static')
  expect(paths()).toEqual([indexUrl + '.gz', indexUrl, legacyUrl + '.gz'])
})

it('摘要失败回退同 hash 普通分片，一旦选定索引便不与其他版本混用', async () => {
  const tampered = full([{ ...first, title: '篡改' }, second])
  request
    .mockResolvedValueOnce(Response.json(index))
    .mockResolvedValueOnce(gzip(tampered))
    .mockResolvedValueOnce(Response.json(tampered))
    .mockResolvedValueOnce(gzip(tampered))
    .mockResolvedValueOnce(Response.json(fileA))
  const directory = await open()
  await expect(directory.resolve([ids[0]])).rejects.toThrow()
  expect(await directory.resolve([ids[0]])).toEqual([first])
  const path = partUrl(hashA)
  expect(paths()).toEqual([indexUrl + '.gz', path + '.gz', path, path + '.gz', path])
})

it.each([
  ['数量', full([first])],
  ['顺序', full([second, first])],
  ['艺人', full([{ ...first, artist: '其他人' }, second])],
  ['主题', full([{ ...first, themes: ['global'] }, second])],
  ['风格', full([{ ...first, genre: '不同风格' }, second])],
  ['不合规的平台地址', full([{ ...first, appleMusic: 'javascript:void(0)' }, second])],
] as const)('有效摘要的分片仍然检查%s，整片不符不返回局部数据', async (_, body) => {
  const hash = await digest(body)
  request
    .mockResolvedValueOnce(Response.json({ ...index, shards: [{ hash, count: 2 }, index.shards[1]] }))
    .mockImplementation(async () => Response.json(body))
  const directory = await open()
  await expect(directory.resolve([ids[1]])).rejects.toThrow()
})

it('缓存命中仅使用同摘要的完整分片和搜索，缓存损坏会重新下载', async () => {
  const files = caches()
  request
    .mockResolvedValueOnce(Response.json(index))
    .mockResolvedValueOnce(Response.json(fileA))
    .mockResolvedValueOnce(Response.json(searchRows))
    .mockResolvedValueOnce(Response.json(index))
  const a = await open()
  await a.resolve([ids[0]])
  await a.search!()
  const b = await open()
  expect(await b.resolve([ids[1]])).toEqual([second])
  expect(await b.search!()).toEqual(searchRows)
  expect(paths()).toHaveLength(4)
  files.set(partUrl(hashA), Response.json(fileB))
  request.mockResolvedValueOnce(Response.json(index)).mockResolvedValueOnce(Response.json(fileA))
  expect(await (await open()).resolve([ids[1]])).toEqual([second])
  expect(paths().at(-1)).toBe(partUrl(hashA) + '.gz')
})

it('旧站整库可用时优先于历史索引，站内发布物均不可读时回退索引缓存', async () => {
  caches()
  request.mockResolvedValueOnce(Response.json(index)).mockResolvedValueOnce(Response.json(fileA))
  const a = await open()
  await a.resolve([ids[0]])
  const b = await open()
  expect(b.source).toBe('cache')
  expect(b.shardCount).toBe(2)
  expect(await b.resolve([ids[1]])).toEqual([second])
  request
    .mockRejectedValueOnce(new TypeError())
    .mockRejectedValueOnce(new TypeError())
    .mockResolvedValueOnce(Response.json(full(tracks)))
  expect((await open()).source).toBe('static')
})

it('跨请求与搜索共享最多十二个并发，已中断时队列不再启动新请求', async () => {
  const rows = data.recordings.slice(0, 16)
  const shards = await Promise.all(rows.map(async (row) => ({ hash: await digest(full([row])), count: 1 })))
  request
    .mockResolvedValueOnce(Response.json({ ...index, albums: [], entries: rows, shards }))
    .mockImplementation(() => new Promise(() => {}))
  const controller = new AbortController()
  const directory = await open(controller.signal)
  const work = Promise.allSettled([directory.resolve(rows.map((r) => r.recordingId)), directory.search!()])
  await vi.waitFor(() => expect(paths()).toHaveLength(13))
  controller.abort()
  for (const result of await work)
    expect(result).toMatchObject({ status: 'rejected', reason: { name: 'AbortError' } })
  expect(paths()).toHaveLength(13)
  await expect(directory.resolve([ids[0]])).rejects.toMatchObject({ name: 'AbortError' })
  await expect(directory.search!()).rejects.toMatchObject({ name: 'AbortError' })
})

it('切换会话中止时不尝试旧版名录或分片', async () => {
  request.mockImplementation(() => new Promise(() => {}))
  const controller = new AbortController()
  const pending = open(controller.signal)
  controller.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(paths()).toEqual([indexUrl + '.gz'])
})

it('多分片批量加载失败时停止调度，未开始的分片无需发请求', async () => {
  vi.stubGlobal('DecompressionStream', undefined)
  const rows = data.recordings.slice(0, 18)
  const shards = await Promise.all(rows.map(async (row) => ({ hash: await digest(full([row])), count: 1 })))
  request.mockResolvedValueOnce(Response.json({ schemaVersion: 2, entries: rows, shards }))
  const directory = await open()
  await expect(directory.resolve(rows.map((r) => r.recordingId))).rejects.toThrow()
  expect(paths()).toEqual([indexUrl, ...shards.slice(0, 12).map((part) => partUrl(part.hash))])
})

it('网络无响应会释放加载任务，同一详情可立即重新请求', async () => {
  vi.useFakeTimers()
  request
    .mockResolvedValueOnce(Response.json(index))
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce(Response.json(fileA))
  const directory = await open()
  const pending = expect(directory.resolve([ids[0]])).rejects.toThrow('分片加载失败')
  await vi.advanceTimersByTimeAsync(10000)
  await pending
  expect(request.mock.calls[1][1]?.signal?.aborted).toBe(true)
  expect(await directory.resolve([ids[0]])).toEqual([first])
  expect(paths()).toHaveLength(3)
})
