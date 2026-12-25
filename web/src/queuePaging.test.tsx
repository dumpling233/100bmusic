// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { RecordingIndex } from './library'
import * as storage from './library'
import * as audio from './melody'
import { QueuePlayer } from './QueuePlayer'
import { update, useSession } from './session'
import { libraryTracks, type Track } from './tracks'

const host = document.createElement('div')
const dialog = HTMLDialogElement.prototype
const original = { showModal: dialog.showModal, close: dialog.close }
let root: Root
const play = vi.fn<typeof audio.playMelody>()
const stop = vi.fn()

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  dialog.showModal = vi.fn()
  dialog.close = vi.fn()
  play.mockReset().mockReturnValue(stop.mockReset())
  vi.spyOn(audio, 'playMelody').mockImplementation(play)
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  update(useSession.getInitialState())
  host.remove()
  Object.assign(dialog, original)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function melodies(count: number) {
  return libraryTracks([], [], Array.from({ length: count }, (_, i) => ({
    id: i + 1, seed: i + 1, rarity: 'N' as const, favorite: false, collectedAt: count - i,
  }))).tracks
}

const button = (selector: string) => host.querySelector<HTMLButtonElement>(selector)!
const click = (selector: string) => act(() => button(selector).click())
const items = () => host.querySelectorAll('.queue-drawer-item')
const active = () => host.querySelector('.queue-drawer-item[aria-current="true"] .queue-drawer-idx')?.textContent
const nextPage = '[aria-label="下一页"]'
const prevPage = '[aria-label="上一页"]'

function open(tracks: Track[], start: number) {
  act(() => root.render(<QueuePlayer tracks={tracks} start={start} close={vi.fn()} />))
  click('.queue-list-toggle')
}

const searchInput = () => host.querySelector<HTMLInputElement>('[aria-label="搜索队列"]')!
function search(value: string) {
  act(() => {
    const input = searchInput()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

it('按旋律编号跨页搜索，跳转沿用原序号，播放到未命中项后可以定位和清空', () => {
  const queue = melodies(94).reverse()
  open(queue, 4)
  search('#000')
  click(nextPage)
  expect(button('.queue-drawer-idx').textContent).toBe('31')
  search('#00031')
  expect(items()).toHaveLength(1)
  expect(button('.queue-drawer-idx').textContent).toBe('64')
  act(() => { searchInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
  expect(play).toHaveBeenCalledOnce()
  expect(stop).not.toHaveBeenCalled()
  click('.queue-drawer-item')
  expect(active()).toBe('64')
  expect(play.mock.calls[1][0].id).toBe(31)
  act(() => play.mock.calls[1][1](false, true))
  expect(play.mock.calls[2][0].id).toBe(30)
  expect(active()).toBeUndefined()
  expect(searchInput().value).toBe('#00031')
  search('不存在的曲目')
  expect(items()).toHaveLength(0)
  expect(host.textContent).toContain('没有匹配的曲目')
  click('.queue-pages button:last-child')
  expect(searchInput().value).toBe('')
  expect(active()).toBe('65')
  expect(host.querySelector('.queue-pages span')?.textContent).toBe('3 / 4 页')
  expect(play).toHaveBeenCalledTimes(3)
})

it('按搜索列的曲库位置识别同曲不同版本，展示匹配曲名，点击才读取该录音详情', async () => {
  const entries: RecordingIndex[] = ['studio', 'live'].map((recordingId) => ({
    recordingId, songId: 'same', artist: '海风', themes: ['asia'], year: 2023,
  }))
  const columns: [string, string, string][] = [['夜空', '归来', '原版'], ['夜空', '归来', 'Live']]
  const read = vi.fn(async () => columns)
  const resolve = vi.fn(async () => [{ ...entries[1], title: '夜空', album: '归来', version: 'Live', track: 1 }])
  update({ directory: { entries, initial: [], source: 'shards', shardCount: 2, albums: [], resolve, search: read } })
  const owned = entries.map(({ recordingId }, i) => ({ recordingId, favorite: false, collectedAt: i }))
  open([...melodies(32), ...libraryTracks(entries, owned, []).tracks], 0)
  expect(read).not.toHaveBeenCalled()
  await act(async () => search('海风'))
  expect(items()).toHaveLength(2)
  search(' 夜空  归来 ｌｉｖｅ ')
  expect(read).toHaveBeenCalledOnce()
  expect(items()).toHaveLength(1)
  expect(button('.queue-drawer-idx').textContent).toBe('33')
  expect(button('.queue-drawer-item strong').textContent).toBe('夜空')
  expect(button('.queue-drawer-item small').textContent).toBe('海风 · Live · 归来')
  expect(resolve).not.toHaveBeenCalled()
  await act(async () => button('.queue-drawer-item').click())
  expect(resolve).toHaveBeenCalledExactlyOnceWith(['live'])
  const player = host.querySelector('iframe')
  click('[aria-label="清空队列搜索"]')
  expect(active()).toBe('33')
  expect(searchInput().value).toBe('')
  expect(host.querySelector('iframe')).toBe(player)
})

it('旧索引不含搜索列时，仅解析队列内的候选录音，切换关键词复用结果', async () => {
  const entries: RecordingIndex[] = ['outside', 'inside'].map((recordingId) => ({
    recordingId, songId: recordingId, artist: '海风', themes: ['asia'], year: 2024,
  }))
  const resolve = vi.fn(async () => [
    { ...entries[1], title: '黎明', album: '海岸', version: '原版', track: 1 },
  ])
  update({ directory: { entries, initial: [], source: 'shards', shardCount: 2, albums: [], resolve } })
  const owned = [{ recordingId: 'inside', collectedAt: 0, favorite: false }]
  open([...melodies(1), ...libraryTracks(entries, owned, []).tracks], 0)
  expect(resolve).not.toHaveBeenCalled()
  await act(async () => search('黎明'))
  search('海岸 原版')
  expect(button('.queue-drawer-item strong').textContent).toBe('黎明')
  expect(button('.queue-drawer-idx').textContent).toBe('02')
  expect(resolve).toHaveBeenCalledExactlyOnceWith(['inside'])
  expect(stop).not.toHaveBeenCalled()
})

it('队列检索失败可重试，旧请求迟到不会覆盖已清空的列表', async () => {
  const entry: RecordingIndex = { recordingId: 'r1', songId: 's', artist: '海风', themes: ['asia'], year: 2023 }
  let finish!: (rows: [string, string, string][]) => void
  const read = vi.fn<() => Promise<[string, string, string][]>>()
    .mockRejectedValueOnce(new Error('offline'))
    .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
  const resolve = vi.fn(async () => [])
  update({ directory: { entries: [entry], initial: [], source: 'shards', shardCount: 1, albums: [], resolve, search: read } })
  open([...melodies(1), ...libraryTracks([entry], [{ recordingId: 'r1', collectedAt: 1, favorite: false }], []).tracks], 0)
  await act(async () => search('海风'))
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('检索数据加载失败')
  click('.recording-data button')
  expect(read).toHaveBeenCalledTimes(2)
  click('[aria-label="清空队列搜索"]')
  await act(async () => finish([['夜空', '归来', 'Live']]))
  expect(items()).toHaveLength(2)
  expect(active()).toBe('01')
  expect(resolve).not.toHaveBeenCalled()
  expect(play).toHaveBeenCalledOnce()
  expect(stop).not.toHaveBeenCalled()
})

it('搜索期间保存整个随机队列，按实际顺序新建歌单且保留暂停位置', async () => {
  const create = vi.spyOn(storage, 'createPlaylist').mockResolvedValue('saved')
  const tracks = melodies(38).reverse()
  open(tracks, 33)
  click('.queue-pause')
  search('#00022')
  expect(items()).toHaveLength(1)
  click('.queue-save')
  expect(document.querySelector('.mix-batch p')?.textContent).toContain('完整队列 · 38 首')
  const input = document.querySelector<HTMLInputElement>('.mix-batch input')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '星夜')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => document.querySelector<HTMLButtonElement>('.mix-batch form button')!.click())
  expect(create).toHaveBeenCalledExactlyOnceWith('星夜', tracks.map((t) => t.item))
  expect(host.querySelector('.queue-saved')).toBeNull()
  act(() => update({ playlists: [{ name: '星夜', id: 'saved', createdAt: 1, items: [] }] }))
  expect(host.querySelector('.queue-saved')?.textContent).toContain('星夜')
  expect(host.querySelector('.queue-position span')?.textContent).toBe('34 / 38')
  expect(button('.queue-pause').textContent).toContain('继续')
  expect(searchInput().value).toBe('#00022')
  expect(play).toHaveBeenCalledOnce()
  act(() => update({ playlists: [] }))
  expect(host.querySelector('.queue-saved')).toBeNull()
})

it('完整混合队列按版本和种子去重，不下载分片，已有歌单仅追加缺失项，失败可重试', async () => {
  const add = vi.spyOn(storage, 'addPlaylistItems').mockRejectedValueOnce(new Error('稍后再试')).mockResolvedValue()
  const entries: RecordingIndex[] = ['a', 'b'].map((recordingId) => ({
    recordingId, songId: 'song', artist: '海风', themes: ['asia'], year: 2024,
  }))
  const owned = entries.map(({ recordingId }, i) => ({ recordingId, favorite: false, collectedAt: i }))
  const resolve = vi.fn(async () => [])
  const read = vi.fn(async () => [])
  const saved = { id: 'one', name: '拾音', createdAt: 1, items: [{ recordingId: 'b' }] }
  const all = [{ seed: 1 }, { recordingId: 'b' }, { seed: 2 }, { recordingId: 'a' }]
  update({
    directory: { entries, initial: [], source: 'shards', shardCount: 1, albums: [], resolve, search: read },
    playlists: [saved, { ...saved, id: 'two', items: all }],
  })
  const [a, b] = melodies(2)
  const [live, studio] = libraryTracks(entries, owned, []).tracks
  open([a, live, b, studio, live, a], 0)
  click('.queue-save')
  const buttons = document.querySelectorAll<HTMLButtonElement>('.mix-batch .mix-destinations button')
  expect(buttons[0].textContent).toContain('加入 3 首')
  expect(buttons[1].disabled).toBe(true)
  await act(async () => buttons[0].click())
  expect(document.querySelector('.mix-error')?.textContent).toContain('稍后再试')
  await act(async () => buttons[0].click())
  expect(add).toHaveBeenLastCalledWith('one', all)
  expect(host.querySelector('.queue-saved')?.textContent).toContain('拾音')
  expect(resolve).not.toHaveBeenCalled()
  expect(read).not.toHaveBeenCalled()
  expect(stop).not.toHaveBeenCalled()
})

it('浏览、定位和收起长队列不打断播放，直跳末页只读取点击的录音', async () => {
  const entries: RecordingIndex[] = Array.from({ length: 60 }, (_, i) => ({
    recordingId: 'rec-' + i, songId: 'song-' + i, artist: '歌手' + i, themes: ['asia'], year: 2024,
  }))
  const resolve = vi.fn(async () => [
    { ...entries[59], title: '末页曲目', album: '专辑', version: '原版', track: 1 },
  ])
  update({ directory: { entries, initial: [], source: 'shards', shardCount: 2, albums: [], resolve } })
  const owned = entries.map(({ recordingId }, i) => ({ recordingId, favorite: false, collectedAt: 100 - i }))
  open([...melodies(1), ...libraryTracks(entries, owned, []).tracks], 0)
  expect(items()).toHaveLength(30)
  expect(button(prevPage).disabled).toBe(true)
  click(nextPage)
  expect(active()).toBeUndefined()
  expect(host.querySelector('.queue-drawer-idx')?.textContent).toBe('31')
  click('.queue-pages button:last-child')
  expect(active()).toBe('01')
  click(nextPage)
  click('.queue-list-toggle')
  click('.queue-list-toggle')
  expect(active()).toBe('01')
  click(nextPage)
  click(nextPage)
  expect(items()).toHaveLength(1)
  expect(button(nextPage).disabled).toBe(true)
  expect(host.querySelector('.queue-drawer-idx')?.textContent).toBe('61')
  expect(resolve).not.toHaveBeenCalled()
  expect(play).toHaveBeenCalledOnce()
  expect(stop).not.toHaveBeenCalled()
  await act(async () => button('.queue-drawer-item').click())
  expect(active()).toBe('61')
  expect(stop).toHaveBeenCalledOnce()
  expect(resolve).toHaveBeenCalledExactlyOnceWith(['rec-59'])
  expect(host.querySelector('h2')?.textContent).toBe('末页曲目')
  expect(host.querySelector('.queue-drawer-item.is-active strong')?.textContent).toBe('末页曲目')
  click(prevPage)
  expect(items()).toHaveLength(30)
  expect(resolve).toHaveBeenCalledOnce()
})

it('从指定页开始，连播和键盘切歌跨页后清单自动跟随当前曲目', () => {
  open(melodies(61), 59)
  expect(active()).toBe('60')
  expect(host.querySelector('.queue-pages span')?.textContent).toBe('2 / 3 页')
  act(() => play.mock.calls[0][1](false, true))
  expect(active()).toBe('61')
  expect(items()).toHaveLength(1)
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' })) })
  expect(active()).toBe('60')
  expect(items()).toHaveLength(30)
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })) })
  expect(active()).toBe('61')
})

it('30 首以内保留原清单，进度条帧更新不重新读取列表条目', () => {
  const frame = vi.fn<(callback: FrameRequestCallback) => number>().mockReturnValue(1)
  vi.stubGlobal('requestAnimationFrame', frame)
  const tracks = melodies(30)
  const readTitle = vi.fn(() => '队尾曲目')
  Object.defineProperty(tracks[29], 'title', { get: readTitle })
  open(tracks, 0)
  expect(host.querySelector('.queue-pages')).toBeNull()
  expect(items()).toHaveLength(30)
  expect(readTitle).toHaveBeenCalled()
  readTitle.mockClear()
  act(() => frame.mock.calls[0][0](performance.now() + 1300))
  expect(host.querySelector('.queue-progress-times span')?.textContent).toBe('0:01')
  expect(readTitle).not.toHaveBeenCalled()
})
