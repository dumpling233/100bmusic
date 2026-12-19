import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import data from '../public/catalog.json'
import { loadCatalog } from './catalogLoader'

beforeEach(() => {
  vi.stubEnv('VITE_ROSTER_URL', '')
  vi.stubGlobal('location', { href: 'https://music.example/player/' })
  vi.stubGlobal('caches', undefined)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

function mockFetch() {
  const request = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', request)
  return request
}

const first = data.recordings[0]
const tiny = { schemaVersion: 1, recordings: [first] }
const plain = import.meta.env.BASE_URL + 'catalog.json'
const rosterFile = 'https://music.example/public/music-roster.json'
const local = { catalog: [first], albums: [], source: 'static' }
const load = () => loadCatalog(new AbortController().signal)

function mockCaches() {
  const stores = new Map<string, Map<string, Response>>()
  const open = vi.fn(async (name: string) => {
    const entries = stores.get(name) ?? new Map<string, Response>()
    stores.set(name, entries)
    return {
      put: async (url: string, response: Response) => entries.set(url, response),
      match: async (url: string) => entries.get(url)?.clone(),
    }
  })
  vi.stubGlobal('caches', { open })
  return { open, stores }
}

function gzipResponse(value: unknown) {
  const source = new Blob([JSON.stringify(value)])
  return new Response(source.stream().pipeThrough(new CompressionStream('gzip')))
}

it('压缩曲库无损还原全部录音字段、顺序与专辑清单，只请求一次', async () => {
  const signal = new AbortController().signal
  const request = mockFetch().mockResolvedValueOnce(gzipResponse(data))
  const result = await loadCatalog(signal)
  expect(result).toEqual({ catalog: data.recordings, albums: data.albums, source: 'static' })
  expect(request).toHaveBeenCalledExactlyOnceWith(plain + '.gz', { signal, cache: 'no-cache' })
})

it('托管平台已经解压时不重复解压，兼容没有专辑字段的旧曲库', async () => {
  const request = mockFetch().mockResolvedValueOnce(
    Response.json(tiny, { headers: { 'Content-Encoding': 'gzip' } }),
  )
  expect(await load()).toEqual(local)
  expect(request).toHaveBeenCalledTimes(1)
})

it('浏览器无原生 gzip 支持时直接读标准曲库', async () => {
  vi.stubGlobal('DecompressionStream', undefined)
  const request = mockFetch().mockResolvedValueOnce(Response.json(tiny))
  const signal = new AbortController().signal
  Object.defineProperty(signal, 'throwIfAborted', { value: undefined })
  expect((await loadCatalog(signal)).catalog).toEqual([first])
  expect(request).toHaveBeenCalledExactlyOnceWith(plain, { signal, cache: 'no-cache' })
})

it.each([
  ['文件缺失', () => new Response(null, { status: 404 })],
  ['压缩损坏', () => new Response(new Uint8Array([0x1f, 0x8b, 0x08]))],
  ['错误页面', () => new Response('<html></html>')],
  ['录音重复', () => gzipResponse({ ...tiny, recordings: [first, first] })],
  ['专辑引用错误', () => gzipResponse({ ...tiny, albums: data.albums })],
] as const)('%s 时回退并校验标准曲库', async (_, response) => {
  const signal = new AbortController().signal
  const request = mockFetch().mockResolvedValueOnce(response()).mockResolvedValueOnce(Response.json(tiny))
  expect(await loadCatalog(signal)).toEqual(local)
  expect(request).toHaveBeenCalledTimes(2)
  expect(request).toHaveBeenLastCalledWith(plain, { signal, cache: 'no-cache' })
})

it('回退后仍然损坏时上报错误', async () => {
  const request = mockFetch()
    .mockRejectedValueOnce(new TypeError('network'))
    .mockResolvedValueOnce(Response.json({ ...tiny, recordings: [] }))
  await expect(loadCatalog(new AbortController().signal)).rejects.toThrow('曲库缺少录音数据')
  expect(request).toHaveBeenCalledTimes(2)
})

it('中断的加载不会再发起回退请求，已中断信号不触发请求', async () => {
  const controller = new AbortController()
  const request = mockFetch().mockImplementationOnce(async () => {
    controller.abort()
    throw controller.signal.reason
  })
  await expect(loadCatalog(controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  await expect(loadCatalog(controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(request).toHaveBeenCalledTimes(1)
})

it.each([
  ['/public/music-roster.json', rosterFile],
  ['roster.json', 'https://music.example/player/roster.json'],
  ['https://catalog.example/public?region=jp#part', 'https://catalog.example/public?region=jp'],
  ['http://localhost:8123/roster', 'http://localhost:8123/roster'],
])('配置 %s 时只请求公共名录文件，既不携带凭据也不发送页面来源', async (value, expected) => {
  vi.stubEnv('VITE_ROSTER_URL', value)
  const request = mockFetch().mockResolvedValueOnce(Response.json(tiny))
  expect(await load()).toEqual({ ...local, source: 'remote' })
  expect(request).toHaveBeenCalledExactlyOnceWith(expected, {
    signal: expect.any(AbortSignal),
    cache: 'no-cache',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })
})

it.each(['file:///tmp/list', 'javascript:void(0)', 'https://user:pwd@host/rosterFile', 'http://[bad'])(
  '忽略非法或含凭据的地址 %s',
  async (value) => {
    vi.stubEnv('VITE_ROSTER_URL', value)
    const request = mockFetch().mockResolvedValueOnce(Response.json(tiny))
    expect(await load()).toEqual(local)
    expect(request).toHaveBeenCalledExactlyOnceWith(plain + '.gz', expect.anything())
  },
)

it('坏响应不覆盖上次有效的名录文件缓存，命中缓存时不加载静态曲库', async () => {
  vi.stubEnv('VITE_ROSTER_URL', rosterFile)
  mockCaches()
  const request = mockFetch()
    .mockResolvedValueOnce(Response.json(tiny))
    .mockResolvedValueOnce(Response.json({ ...tiny, albums: data.albums }))
    .mockResolvedValueOnce(new Response('not json'))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockRejectedValueOnce(new TypeError('offline'))
  expect(await load()).toEqual({ ...local, source: 'remote' })
  for (let i = 0; i < 4; i++) expect(await load()).toEqual({ ...local, source: 'cache' })
  expect(request.mock.calls.map(([url]) => url)).toEqual(Array(5).fill(rosterFile))
})

it('按名录文件地址区分缓存，缓存损坏时依次回退静态 gzip 与 JSON', async () => {
  vi.stubEnv('VITE_ROSTER_URL', rosterFile)
  const { stores } = mockCaches()
  const request = mockFetch()
    .mockResolvedValueOnce(Response.json(tiny))
    .mockResolvedValueOnce(Response.json({ ...tiny, schemaVersion: 2 }))
    .mockRejectedValueOnce(new TypeError('gzip unavailable'))
    .mockResolvedValueOnce(Response.json(tiny))
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(gzipResponse(tiny))
  await load()
  const remote = [...stores.values()][0]
  vi.stubEnv('VITE_ROSTER_URL', rosterFile + '?v=2')
  expect(await load()).toEqual(local)
  remote.set(rosterFile, Response.json({ ...tiny, recordings: [] }))
  vi.stubEnv('VITE_ROSTER_URL', rosterFile)
  expect(await load()).toEqual(local)
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    rosterFile,
    rosterFile + '?v=2',
    plain + '.gz',
    plain,
    rosterFile,
    plain + '.gz',
  ])
})

it('静态曲库更新优先，双失败后才读取最近成功的静态缓存', async () => {
  mockCaches()
  const updated = { ...first, title: '修订标题' }
  const request = mockFetch()
    .mockResolvedValueOnce(Response.json(tiny))
    .mockResolvedValueOnce(gzipResponse({ ...tiny, recordings: [updated] }))
    .mockRejectedValue(new TypeError('offline'))
  expect(await load()).toEqual(local)
  expect(await load()).toEqual({ ...local, catalog: [updated] })
  expect(await load()).toEqual({ ...local, catalog: [updated], source: 'cache' })
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    plain + '.gz',
    plain + '.gz',
    plain + '.gz',
    plain,
  ])
})

it('禁用 Cache Storage 不影响名录文件成功或失败后的静态回退', async () => {
  vi.stubEnv('VITE_ROSTER_URL', rosterFile)
  vi.stubGlobal('caches', { open: vi.fn().mockRejectedValue(new DOMException('denied', 'SecurityError')) })
  mockFetch()
    .mockResolvedValueOnce(Response.json(tiny))
    .mockRejectedValueOnce(new TypeError('network'))
    .mockResolvedValueOnce(Response.json(tiny))
  expect(await load()).toEqual({ ...local, source: 'remote' })
  expect(await load()).toEqual(local)
})

it('名录文件超时 4 秒后主动终止并降级，即使网络未响应取消', async () => {
  vi.useFakeTimers()
  vi.stubEnv('VITE_ROSTER_URL', rosterFile)
  const request = mockFetch()
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce(Response.json(tiny))
  const pending = load()
  await vi.advanceTimersByTimeAsync(3999)
  expect(request).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true)
  expect(await pending).toEqual(local)
})

it('缓存读取超时也能降级，缓存写入不阻塞有效曲库返回', async () => {
  vi.useFakeTimers()
  vi.stubEnv('VITE_ROSTER_URL', rosterFile)
  vi.stubGlobal('caches', { open: () => new Promise(() => {}) })
  mockFetch().mockRejectedValueOnce(new TypeError('network')).mockResolvedValueOnce(Response.json(tiny))
  const pending = load()
  await vi.advanceTimersByTimeAsync(1000)
  expect(await pending).toEqual(local)
})

it('切换会话中断公共名录文件加载时，停止等待且不会再读取缓存或回退', async () => {
  vi.stubEnv('VITE_ROSTER_URL', rosterFile)
  const { open } = mockCaches()
  const request = mockFetch().mockImplementationOnce(() => new Promise(() => {}))
  const controller = new AbortController()
  const pending = loadCatalog(controller.signal)
  controller.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true)
  expect(open).not.toHaveBeenCalled()
  expect(request).toHaveBeenCalledTimes(1)
})

it('读取名录文件缓存期间取消时，不启动静态请求', async () => {
  vi.stubEnv('VITE_ROSTER_URL', rosterFile)
  const controller = new AbortController()
  const request = mockFetch().mockRejectedValueOnce(new TypeError('network'))
  const match = vi.fn(() => {
    controller.abort()
    return new Promise(() => {})
  })
  vi.stubGlobal('caches', { open: async () => ({ match }) })
  await expect(loadCatalog(controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(match).toHaveBeenCalledWith(rosterFile)
  expect(request).toHaveBeenCalledTimes(1)
})
it('内置版直接解析前端中的完整名录，不发出任何曲库请求', async () => {
  const request = mockFetch()
  vi.stubGlobal('__MUSIC_CATALOG__', JSON.stringify(data))
  vi.stubEnv('VITE_ROSTER_URL', rosterFile)
  expect(await load()).toEqual({ catalog: data.recordings, albums: data.albums, source: 'embedded' })
  expect(request).not.toHaveBeenCalled()
})
it('内置数据也必须通过校验，错误时不静默切换到另一个版本', async () => {
  const request = mockFetch()
  vi.stubGlobal('__MUSIC_CATALOG__', JSON.stringify({ schemaVersion: 2, recordings: [] }))
  await expect(load()).rejects.toThrow()
  expect(request).not.toHaveBeenCalled()
})
