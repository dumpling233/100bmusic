// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { shardDirectory } from './catalogShards'
import { Albums } from './Albums'
import { Collection } from './Collection'
import { Explorer } from './Explorer'
import { SaveManager } from './SaveManager'
import { getProgress } from './progress'
import { update, useSession } from './session'
import type { CatalogDirectory } from './catalogLoader'
import type { Recording, RecordingIndex } from './library'

const catalog: Recording[] = Array.from({ length: 205 }, (_, i) => ({
  recordingId: 'r' + i,
  songId: 's' + i,
  artist: '星空乐团',
  year: 2015,
  themes: ['asia'],
  title: i === 204 ? '归来' : '夏夜 ' + i,
  album: '远方',
  track: i + 1,
  version: '录音室版',
}))
const index: RecordingIndex[] = catalog.map(({ recordingId, songId, artist, year, themes }) => ({
  recordingId,
  songId,
  artist,
  year,
  themes,
}))
const albums = [
  {
    albumId: 'b',
    artist: '星空乐团',
    title: '远方',
    year: 2015,
    trackCount: 3,
    recordingIds: ['r204', 'r15', 'r120'],
  },
]
const makeDirectory = () => {
  const resolve = vi.fn(async (ids: string[]) => ids.map((id) => catalog[Number(id.slice(1))]))
  const search = vi.fn(async () =>
    catalog.map((r) => [r.title, r.album, r.version] as [string, string, string]),
  )
  return {
    entries: index,
    initial: [],
    source: 'shards',
    shardCount: 3,
    resolve,
    search,
    albums,
  } satisfies CatalogDirectory
}
const host = document.createElement('div')
const props = { show: vi.fn(), explore: vi.fn() }
const empty = new Map()
let root: Root
let directory: ReturnType<typeof makeDirectory>
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  document.body.append(host)
  root = createRoot(host)
  directory = makeDirectory()
  update({ directory, owned: [], catalog: [], albums, catalogSource: 'shards' })
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  update(useSession.getInitialState())
  vi.unstubAllGlobals()
})
const gallery = () =>
  act(async () =>
    root.render(<Collection {...props} owned={empty} melodiesMode={false} setMode={vi.fn()} />),
  )
const cards = () => Array.from(host.querySelectorAll<HTMLButtonElement>('.catalog-item'))
const page = async (value: string) => {
  const select = host.querySelector<HTMLSelectElement>('[aria-label="跳转至录音页"]')!
  await act(async () => {
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
const search = async (text: string) => {
  const input = host.querySelector('input')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

it('本期上新按录音 ID 过滤并回到首页，保留检索和收藏筛选，无清单时隐藏', async () => {
  await gallery()
  expect(host.querySelector('.arrivals')).toBeNull()
  await page('4')
  await act(async () => update({ latest: new Set(['r204', 'r101']) }))
  const latest = host.querySelector<HTMLButtonElement>('.arrivals')!
  expect(latest.textContent).toContain('2')
  await act(async () => latest.click())
  expect(directory.resolve).toHaveBeenLastCalledWith(['r101', 'r204'])
  expect(directory.search).not.toHaveBeenCalled()
  expect(cards()).toHaveLength(2)
  await search('归来')
  expect(cards()).toHaveLength(1)
  expect(cards()[0].ariaLabel).toContain('归来')
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="收藏筛选"] button:nth-child(2)')!.click())
  expect(cards()).toHaveLength(0)
  await act(async () => host.querySelector<HTMLButtonElement>('.lib-switch button')!.click())
  expect(latest.getAttribute('aria-pressed')).toBe('false')
  expect(cards()).toHaveLength(0)
})

it('主页和存档管理均只依赖索引，进入图鉴才取首屏所需的 20 条录音', async () => {
  await act(async () => root.render(<Explorer viewLibrary={vi.fn()} viewTopics={vi.fn()} onMarket={vi.fn()} />))
  expect(host.textContent).toContain('205')
  await act(async () => root.render(<SaveManager />))
  expect(host.textContent).toContain('共 3 个分片')
  expect(directory.resolve).not.toHaveBeenCalled()
  await gallery()
  expect(directory.search).not.toHaveBeenCalled()
  expect(directory.resolve).toHaveBeenCalledExactlyOnceWith(index.slice(0, 20).map((r) => r.recordingId))
  expect(cards()).toHaveLength(20)
})

it('全局检索只取当前页的命中详情，无匹配时不请求新分片', async () => {
  await gallery()
  await search('归来  ２０１５ 星空')
  expect(directory.search).toHaveBeenCalledTimes(1)
  expect(directory.resolve).toHaveBeenLastCalledWith(['r204'])
  expect(cards()).toHaveLength(1)
  expect(cards()[0].ariaLabel).toContain('归来')
  await search('找不到这首录音')
  expect(directory.resolve).toHaveBeenCalledTimes(2)
  expect(host.textContent).toContain('没有找到相关歌曲')
  await search('')
  expect(cards()).toHaveLength(20)
})

it('翻页后迟到的旧结果不替换新页面，错误重试只补当前页', async () => {
  let finish!: (rows: Recording[]) => void
  directory.resolve.mockImplementationOnce(
    () =>
      new Promise((done) => {
        finish = done
      }),
  )
  await gallery()
  await page('11')
  expect(cards()).toHaveLength(5)
  await act(async () => finish(catalog.slice(0, 20)))
  expect(cards()).toHaveLength(5)
  expect(cards()[4].ariaLabel).toContain('归来')
  directory.resolve.mockRejectedValueOnce(new Error('bad'))
  await page('2')
  expect(host.querySelector('[role="alert"]')).toBeTruthy()
  expect(cards()).toHaveLength(0)
  await act(async () => host.querySelector<HTMLButtonElement>('[role="alert"] button')!.click())
  expect(cards()).toHaveLength(20)
  expect(directory.resolve).toHaveBeenLastCalledWith(index.slice(20, 40).map((r) => r.recordingId))
})

it('录音与搜索加载独立，检索文件失败仍可清除搜索、重新检索和翻页', async () => {
  directory.search.mockRejectedValueOnce(new Error('bad search'))
  await gallery()
  await search('归来')
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('检索数据加载失败')
  expect(directory.resolve).toHaveBeenCalledTimes(1)
  await search('')
  expect(cards()).toHaveLength(20)
  await search('归来')
  expect(cards()[0].ariaLabel).toContain('归来')
  await search('')
  await page('11')
  expect(cards()).toHaveLength(5)
})

it('专辑跨分片按目标曲序读取，不提前请求其他录音或搜索文件', async () => {
  const progress = getProgress(albums, empty, [])
  await act(async () =>
    root.render(<Albums {...props} progress={progress} selected="b" select={vi.fn()} />),
  )
  expect(directory.resolve).toHaveBeenCalledExactlyOnceWith(albums[0].recordingIds)
  expect(directory.search).not.toHaveBeenCalled()
  expect(host.textContent).toContain('归来')
})
it('十万条模拟索引只读首尾两片，跳到第 5000 页无需创建 5000 个下拉选项', async () => {
  const entries = Array.from({ length: 100000 }, (_, i) => ({
    ...index[0],
    recordingId: 'r' + i,
    songId: 's' + i,
  }))
  const shards = Array.from({ length: 1000 }, (_, i) => ({
    hash: i.toString(16).padStart(64, '0'),
    count: 100,
  }))
  const requested: number[] = []
  const partial = shardDirectory(
    { schemaVersion: 2, entries, shards },
    new AbortController().signal,
    async (hash, parse) => {
      const part = parseInt(hash, 16)
      requested.push(part)
      return parse({
        schemaVersion: 1,
        recordings: entries
          .slice(part * 100, part * 100 + 100)
          .map((entry) => ({ ...catalog[0], ...entry, title: '测试' + entry.recordingId })),
      })
    },
  )
  update({ directory: { ...partial, source: 'shards' }, albums: [] })
  await gallery()
  expect(requested).toEqual([0])
  expect(host.querySelectorAll('option').length).toBeLessThan(100)
  const input = host.querySelector<HTMLInputElement>('input[aria-label="跳转至录音页"]')!
  expect(input.max).toBe('5000')
  await act(async () => {
    input.value = '5000'
    input.form!.requestSubmit()
  })
  expect(cards()).toHaveLength(20)
  expect(cards()[19].ariaLabel).toContain('测试r99999')
  expect(requested).toEqual([0, 999])
}, 15000)
