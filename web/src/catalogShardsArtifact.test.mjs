import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { afterEach, expect, it, vi } from 'vitest'
import { loadDirectory } from './catalogLoader'

const asset = (name) => readFile(new URL('../public/' + name, import.meta.url))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('Go 发布物按需读取，全部分片与搜索逐项还原 v1 曲库及专辑', async () => {
  const published = JSON.parse(await asset('catalog.json'))
  const base = import.meta.env.BASE_URL
  const request = vi.fn(async (url) => {
    const path = url.slice(base.length)
    if (!/^(catalog\.index|catalog-parts\/[a-f0-9]{64})\.json\.gz$/.test(path))
      throw new Error('意外的曲库请求 ' + path)
    const [gz, plain] = await Promise.all([asset(path), asset(path.slice(0, -3))])
    if (!gunzipSync(gz).equals(plain)) throw new Error('标准版与压缩版内容不符 ' + path)
    return new Response(gz)
  })
  vi.stubEnv('VITE_ROSTER_URL', '')
  vi.stubGlobal('caches', undefined)
  vi.stubGlobal('fetch', request)

  const directory = await loadDirectory(new AbortController().signal)
  expect(directory.source).toBe('shards')
  expect(directory.initial).toEqual([])
  expect(request).toHaveBeenCalledTimes(1)
  expect(directory.shardCount).toBeGreaterThan(1)
  expect(directory.albums).toEqual(published.albums)
  expect(directory.entries.map((r) => r.recordingId)).toEqual(
    published.recordings.map((r) => r.recordingId),
  )

  const search = await directory.search()
  expect(search).toEqual(published.recordings.map((r) => [r.title, r.album, r.version]))
  expect(request).toHaveBeenCalledTimes(2)
  const ids = directory.entries.map((r) => r.recordingId)
  expect(await directory.resolve(ids.slice(0, 1))).toEqual(published.recordings.slice(0, 1))
  expect(request).toHaveBeenCalledTimes(3)
  expect(await directory.resolve(ids)).toEqual(published.recordings)
  expect(request).toHaveBeenCalledTimes(directory.shardCount + 2)
})
