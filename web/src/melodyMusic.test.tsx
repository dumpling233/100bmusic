// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Melody } from './game'
import * as storage from './library'
import * as audio from './melody'
import { Melodies } from './Melodies'
import { update, useSession } from './session'

const songs: Melody[] = Array.from({ length: 23 }, (_, i) => ({
  id: 23 - i, seed: i, collectedAt: 100 - i, favorite: i === 0, rarity: i === 1 ? 'SR' : 'N',
}))
const host = document.createElement('div')
const proto = HTMLDialogElement.prototype
const original = { showModal: proto.showModal, close: proto.close }
const stop = vi.fn()
const play = vi.fn<typeof audio.playMelody>()
const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!
const click = (selector: string) => act(() => button(selector).click())
let root: Root

function Gallery() {
  const melodies = useSession((s) => s.melodies)
  return <Melodies melodies={melodies} onFavorite={vi.fn()} />
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  proto.showModal = function () { this.open = true }
  proto.close = function () { this.open = false }
  play.mockReset().mockReturnValue(stop.mockReset())
  vi.spyOn(audio, 'playMelody').mockImplementation(play)
  update({ melodies: songs, playlists: [{ id: 'p1', name: '公路', createdAt: 1, items: [] }] })
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Gallery />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  update(useSession.getInitialState())
  Object.assign(proto, original)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function select(index: number, value: string) {
  const field = host.querySelectorAll('select')[index]
  act(() => {
    field.value = value
    field.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

it('旋律编号在筛选范围外时可一键放宽限制，保留排序和编号，清空搜索后聚焦输入框', () => {
  select(0, 'N')
  select(1, 'id')
  click('.mel-tools > button[aria-pressed]')
  const input = host.querySelector<HTMLInputElement>('input[type="search"]')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '#00022')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(host.querySelector('.library-music')).toBeNull()
  expect(button('.mel-empty button').textContent).toBe('在全部旋律中搜索')
  click('.mel-empty button')
  expect(input.value).toBe('#00022')
  expect(button('.mel-tools > button[aria-pressed]').getAttribute('aria-pressed')).toBe('false')
  expect(Array.from(host.querySelectorAll<HTMLSelectElement>('.mel-tools select'), (select) => select.value)).toEqual(['', 'id'])
  expect(host.querySelector('.library-music')?.ariaLabel).toBe('旋律，已收集 1 首')
  expect(host.querySelector('.mel-code')?.textContent).toContain('#00022')
  click('[aria-label="清空搜索"]')
  expect(document.activeElement).toBe(input)
  expect(host.querySelector('.mel-code')?.textContent).toContain('#00001')
  expect(host.querySelector('.library-music')?.ariaLabel).toBe('旋律，已收集 23 首')
})

it('第二页按编号保存所有匹配旋律，种子 0 有效，切换筛选清除上次提示', async () => {
  const save = vi.spyOn(storage, 'addPlaylistItems').mockResolvedValue()
  select(0, 'N')
  select(1, 'id')
  click('[aria-label="下一页"]')
  expect(host.querySelectorAll('article')).toHaveLength(2)
  click('.library-music .batch-save')
  await act(async () => button('.mix-batch .mix-destinations button').click())
  const expected = songs.filter((m) => m.rarity === 'N').reverse().map(({ seed }) => ({ seed }))
  expect(save).toHaveBeenCalledExactlyOnceWith('p1', expected)
  expect(play).not.toHaveBeenCalled()
  expect(host.querySelector('.batch-saved')?.textContent).toContain('公路')
  select(0, 'SR')
  expect(host.querySelector('.batch-saved')).toBeNull()
  expect(host.querySelector('.library-shuffle')).toBeNull()
})

it('随机试听不改变图鉴排序，关闭后顺序试听仍从第一首开始', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0)
  click('.library-shuffle')
  expect(play.mock.calls[0][0].seed).toBe(1)
  expect(document.querySelector('.queue-position span')?.textContent).toBe('1 / 23')
  click('dialog .close')
  expect(stop).toHaveBeenCalledOnce()
  click('.library-music .batch-listen')
  expect(play.mock.calls[1][0].seed).toBe(0)
  act(() => play.mock.calls[1][1](false, true))
  expect(play.mock.calls[2][0].seed).toBe(1)
})

it('取消最后一首喜欢后保留已经打开的队列，关闭后空筛选没有批量操作', () => {
  click('.mel-tools > button')
  click('.library-music .batch-listen')
  act(() => update({ melodies: songs.map((m) => ({ ...m, favorite: false })) }))
  expect(host.querySelector('.library-music')).toBeNull()
  expect(document.querySelector('.queue-position span')?.textContent).toBe('1 / 1')
  expect(stop).not.toHaveBeenCalled()
  click('dialog .close')
  expect(host.querySelector('.mel-empty')).not.toBeNull()
  expect(stop).toHaveBeenCalledOnce()
})
