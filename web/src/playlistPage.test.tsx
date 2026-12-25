// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CatalogDirectory } from './catalogLoader'
import { addPlaylistItems, movePlaylistItem, type Recording } from './library'
import { Playlists } from './Playlists'
import { update, useSession } from './session'

vi.mock('./library', async (original) => ({
  ...(await original<typeof import('./library')>()),
  addPlaylistItems: vi.fn(async () => {}),
  movePlaylistItem: vi.fn(async () => {}),
}))

const ref = (i: number) => ({ recordingId: 'r' + i })
const ids = (from: number, count: number) => Array.from({ length: count }, (_, i) => 'r' + (from + i))
const list = {
  id: 'a'.repeat(32), name: '旅行', createdAt: 1,
  items: [...Array.from({ length: 35 }, (_, i) => ref(104 - i)), ref(999)],
}
const melody = { seed: 42, id: 12, rarity: 'R' as const, collectedAt: 500, favorite: false }

function fixture(count = 105) {
  const rows: Recording[] = Array.from({ length: count }, (_, i) => ({
    ...ref(i), songId: 's' + i, artist: '云朵', year: 2021, themes: ['asia'],
    title: '夜曲' + i, album: '夏夜', version: i === 89 ? '现场版' : '录音室版',
    track: i + 1, appleMusic: 'us/' + (i + 101),
  }))
  // File order intentionally differs from both storage order and the custom playlist.
  const order = rows.slice().reverse()
  const entries = order.map(({ recordingId, songId, artist, year, themes }) => ({
    recordingId, songId, artist, year, themes,
  }))
  const resolve = vi.fn(async (values: string[]) => values.map((v) => rows[Number(v.slice(1))]))
  const search = vi.fn(async () =>
    order.map((r) => [r.title, r.album, r.version] as [string, string, string]),
  )
  const directory = {
    entries, initial: [], albums: [], source: 'shards', shardCount: Math.ceil(count / 100), resolve, search,
  } satisfies CatalogDirectory
  const owned = rows.map(({ recordingId }, i) => ({
    recordingId, collectedAt: count - i, favorite: i === 99,
  }))
  return { directory, owned, resolve, search, rows }
}

const host = document.createElement('div')
const proto = HTMLDialogElement.prototype
const original = { showModal: proto.showModal, close: proto.close }
let root: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  proto.showModal = vi.fn()
  proto.close = vi.fn()
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  Object.assign(proto, original)
  update(useSession.getInitialState())
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})
const show = () => act(async () => root.render(<Playlists />))
const button = (s: string, scope: ParentNode = host) =>
  Array.from(scope.querySelectorAll('button')).find(
    (b) => b.textContent?.includes(s) || b.getAttribute('aria-label') === s,
  )!
const click = (s: string, scope?: ParentNode) => act(async () => button(s, scope).click())
const query = (value: string, scope: ParentNode = host) =>
  act(async () => {
    const input = scope.querySelector<HTMLInputElement>('[aria-label="搜索曲目"]')!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
const visible = () => [...host.querySelectorAll('.mix-track strong')].map((e) => e.textContent)

it('一万条收藏首屏只读取 30 条，直达第 334 页不经过中间页，喜欢也按当前筛选读取', async () => {
  const { directory, owned, search, resolve } = fixture(10000)
  update({ directory, owned })
  await show()
  expect(resolve).toHaveBeenCalledExactlyOnceWith(ids(0, 30))
  expect(visible()).toHaveLength(30)
  const field = host.querySelector<HTMLInputElement>('[aria-label="跳转至曲目页"]')!
  expect(field.max).toBe('334')
  await act(async () => {
    field.value = '334'
    field.form!.requestSubmit()
  })
  expect(resolve).toHaveBeenCalledTimes(2)
  expect(resolve).toHaveBeenLastCalledWith(ids(9990, 10))
  expect(visible().at(-1)).toBe('夜曲9999')
  await click('我的喜欢')
  expect(resolve).toHaveBeenLastCalledWith(['r99'])
  expect(visible()).toEqual(['夜曲99'])
  expect(search).not.toHaveBeenCalled()
}, 15000)

it('个人歌单依照原曲序加载，跨页移动使用全局位置，失效条目可清理且不入队', async () => {
  const { directory, owned, resolve } = fixture()
  update({ directory, owned, playlists: [list] })
  await show()
  await click('旅行')
  expect(resolve).toHaveBeenLastCalledWith(ids(75, 30).reverse())
  expect(host.querySelector('.mix-missing')?.textContent).toContain('r999')
  expect(button('下移 夜曲75')).toBeUndefined()
  await click('整理')
  expect(button('下移 夜曲75').disabled).toBe(false)
  await click('下移 夜曲75')
  expect(movePlaylistItem).toHaveBeenCalledWith(list.id, ref(75), 1)
  await click('下一页')
  expect(resolve).toHaveBeenLastCalledWith(ids(70, 5).reverse())
  expect(button('上移 夜曲74').disabled).toBe(false)
  expect(button('下移 夜曲70').disabled).toBe(true)
  await click('夜曲74')
  expect(host.querySelector('.queue-position span')?.textContent).toBe('31 / 35')
  expect(resolve).toHaveBeenCalledTimes(3)
  await click('上一首')
  expect(resolve).toHaveBeenLastCalledWith(['r75'])
  expect(host.querySelector('.queue-track h2')?.textContent).toBe('夜曲75')
  await click('关闭')
  await click('真实录音')
  expect(visible()[0]).toBe('夜曲104')
  expect(button('上移 夜曲104')).toBeUndefined()
  expect(host.querySelector('.mix-results')?.textContent).toContain('清除筛选后可排序')
  await click('清除筛选')
  expect(button('上移 夜曲104').disabled).toBe(true)
}, 15000)

it('分类和关键词叠加时显示匹配首数，无结果可清除筛选，恢复焦点及首屏', async () => {
  const { directory, owned } = fixture()
  update({ directory, owned, melodies: [melody] })
  await show()
  await click('真实录音')
  await query('现场版')
  expect(host.querySelector('.mix-results')?.textContent).toContain('匹配 1 首')
  await query('不存在')
  expect(host.querySelector('.mix-empty')?.textContent).toContain('没有符合条件')
  await click('清除筛选')
  expect(document.activeElement).toBe(host.querySelector('[aria-label="搜索曲目"]'))
  expect(host.querySelector('.mix-filters [aria-pressed="true"]')?.textContent).toBe('全部')
  expect(visible()).toHaveLength(30)
  expect(host.querySelector('.mix-results')).toBeNull()
})

it('跨页和分类勾选按选择顺序添加，单独查旋律不读取检索文件', async () => {
  const { directory, owned, resolve, search } = fixture()
  update({ directory, owned, playlists: [list], melodies: [melody] })
  await show()
  await click('旅行')
  resolve.mockClear()
  await click('添加曲目')
  const dialog = host.querySelector('dialog')!
  expect(resolve).toHaveBeenCalledExactlyOnceWith(ids(0, 29))
  await click('夜曲7', dialog)
  await click('下一页', dialog)
  expect(resolve).toHaveBeenLastCalledWith(ids(29, 30))
  await click('夜曲35', dialog)
  await click('原创旋律', dialog)
  await query('#00012', dialog)
  await click('#00012', dialog)
  expect(search).not.toHaveBeenCalled()
  expect(resolve).toHaveBeenCalledTimes(2)
  await click('添加所选 · 3 首', dialog)
  expect(addPlaylistItems).toHaveBeenCalledWith(list.id, [ref(7), ref(35), { seed: melody.seed }])
}, 15000)

it('检索按曲库顺序匹配全歌单，失败可重试，未命中不读取录音', async () => {
  const { directory, owned, resolve, search } = fixture()
  update({ directory, owned })
  await show()
  search.mockRejectedValueOnce(new Error('search'))
  await query('云朵 现场版 ８９ 夏夜')
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('检索数据加载失败')
  expect(resolve).toHaveBeenCalledTimes(1)
  expect(button('顺序试听').disabled).toBe(true)
  await click('重新读取')
  expect(resolve).toHaveBeenLastCalledWith(['r89'])
  expect(visible()).toEqual(['夜曲89'])
  await query('不存在')
  expect(search).toHaveBeenCalledTimes(2)
  expect(resolve).toHaveBeenCalledTimes(2)
  expect(visible()).toHaveLength(0)
  await query('')
  expect(visible()).toHaveLength(30)
}, 15000)

it('跨页试听到当前项才读取详情，失败可重试，迟到的旧详情不挂载错误播放器', async () => {
  const { directory, owned, resolve, rows } = fixture()
  update({ directory, owned })
  await show()
  await click('夜曲29')
  expect(resolve).toHaveBeenCalledTimes(1)
  const player = host.querySelector('iframe')!
  expect(player.src).toContain('/song/130')
  resolve.mockRejectedValueOnce(new Error('detail'))
  await click('下一首')
  expect(player.isConnected).toBe(false)
  expect(host.querySelector('dialog [role="alert"]')).toBeTruthy()
  expect(resolve).toHaveBeenLastCalledWith(['r30'])
  await click('重新读取')
  expect(host.querySelector('iframe')?.src).toContain('/song/131')
  let finish!: (rows: Recording[]) => void
  resolve.mockImplementationOnce(() => new Promise((done) => { finish = done }))
  await click('下一首')
  expect(host.querySelector('iframe')).toBeNull()
  await click('下一首')
  await act(async () => finish([rows[31]]))
  expect(host.querySelector('iframe')?.src).toContain('/song/133')
  expect(host.querySelector('.queue-position span')?.textContent).toBe('33 / 105')
  await click('关闭')
  expect(host.querySelector('iframe')).toBeNull()
}, 15000)

it('旧分片目录没有检索文件时，仅回读已选歌单内的可用录音', async () => {
  const { directory, owned, resolve } = fixture()
  update({ directory: { ...directory, search: undefined }, owned, playlists: [list] })
  await show()
  await click('旅行')
  resolve.mockClear()
  await query('现场版')
  expect(resolve).toHaveBeenCalledExactlyOnceWith(ids(70, 35).reverse())
  expect(visible()).toEqual(['夜曲89'])
}, 15000)

it('迟到的页面响应不覆盖新选择，详情失败时可在原页重试且不会误判下架', async () => {
  const { directory, owned, resolve, rows } = fixture()
  let finish!: (rows: Recording[]) => void
  resolve.mockImplementationOnce(() => new Promise((done) => { finish = done }))
  update({ directory, owned, playlists: [list] })
  await show()
  resolve.mockRejectedValueOnce(new Error('load'))
  await click('旅行')
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('录音详情加载失败')
  expect(host.querySelectorAll('.mix-missing')).toHaveLength(1)
  await click('重新读取')
  await act(async () => finish(rows.slice(0, 30)))
  expect(visible()[0]).toBe('夜曲104')
  await act(async () => update({ sound: true }))
  expect(resolve).toHaveBeenCalledTimes(3)
}, 15000)
