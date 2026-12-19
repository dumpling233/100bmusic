// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Melody } from './game'
import type { Album, Recording } from './library'
import * as audio from './melody'
import { update, useSession } from './session'
import { Showcase } from './Showcase'

const catalog: Recording[] = Array.from({ length: 10 }, (_, i) => ({
  recordingId: 'r' + i,
  songId: 's' + (i === 2 ? 0 : i),
  title: i === 2 ? '曲目0' : '曲目' + i,
  artist: i < 3 ? '星河' : '远山',
  album: i === 2 ? '巡演' : '夜空',
  version: i === 2 ? '现场版' : '录音室版',
  year: 2010,
  track: i + 1,
  themes: ['asia'],
}))
const album: Album = {
  albumId: 'night',
  title: '夜空',
  artist: '星河',
  year: 2010,
  trackCount: 2,
  recordingIds: ['r0', 'r1'],
}
const melody: Melody = { id: 1, seed: 75, rarity: 'SR', favorite: true, collectedAt: 3 }
const item = (index: number) => ({
  recordingId: 'r' + index,
  collectedAt: index + 10,
  favorite: index === 0,
})
let host: HTMLDivElement
let root: Root
const show = vi.fn()
const showAlbum = vi.fn()
const render = () => act(() => root.render(<Showcase show={show} showAlbum={showAlbum} />))
const click = (selector: string) => act(() => host.querySelector<HTMLButtonElement>(selector)!.click())
function select(label: string, value: string) {
  const input = host.querySelector<HTMLSelectElement>('select[aria-label="' + label + '"]')!
  act(() => {
    input.value = value
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
const wall = () => host.querySelectorAll('.showcase-wall > li')
const awards = () => host.querySelectorAll('.showcase-awards > li')

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  root = createRoot(host)
  update({ ...useSession.getInitialState(), catalog, albums: [album], owned: [] })
})

afterEach(() => {
  act(() => root.unmount())
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('无收藏时展示真实零值和指引，不发放任何纪念卡', () => {
  render()
  expect(host.querySelector('.showcase-count')?.textContent).toContain('0 / 9 首歌')
  expect(host.textContent).toContain('第一张收藏')
  expect(host.textContent).toContain('还没有纪念卡')
  expect(awards()).toHaveLength(0)
})

it('同歌两版按一首计，排除下架的录音，喜欢优先于新获得的录音和旋律', () => {
  update({ owned: [0, 2, 4, 5, 6, 77].map(item), melodies: [melody] })
  render()
  expect(host.querySelector('.showcase-count')?.textContent).toContain('4 / 9 首歌')
  expect(Array.from(host.querySelectorAll('.showcase-summary dd'), (n) => n.textContent)).toEqual([
    '5',
    '1',
    '2',
  ])
  expect(host.querySelector('.showcase-charts li')?.textContent).toContain('远山3 张')
  expect(wall()[0].textContent).toContain('曲目0')
  expect(wall()[1].textContent).toContain(audio.describeMelody(melody).title)
  expect(wall()[2].textContent).toContain('曲目6')
  select('展示墙筛选', 'liked')
  expect(wall()).toHaveLength(2)
  select('展示墙筛选', 'tune')
  expect(wall()).toHaveLength(1)
  expect(host.querySelector('.mel-play')).toBeTruthy()
  select('展示墙筛选', 'record')
  expect(wall()).toHaveLength(5)
})

it('展示墙只渲染本页，跳页回看指定版本，筛选后重回首页', () => {
  update({ owned: catalog.map((_, i) => item(i)) })
  render()
  expect(wall()).toHaveLength(6)
  select('展示墙跳页', '2')
  expect(wall()).toHaveLength(4)
  click('button[aria-label="查看 曲目0 星河 现场版"]')
  expect(show).toHaveBeenCalledWith(catalog[2])
  select('展示墙筛选', 'record')
  expect(wall()).toHaveLength(6)
  act(() => update({ owned: [item(1)] }))
  expect(wall()).toHaveLength(1)
  expect(host.querySelector('[aria-label="展示墙分页"]')).toBeNull()
})

it('可试听原创旋律，打开录音详情前停止播放', () => {
  const stop = vi.fn()
  const play = vi.spyOn(audio, 'playMelody').mockReturnValue(stop)
  const stopAll = vi.spyOn(audio, 'stopMelody')
  update({ owned: [item(1)], melodies: [melody] })
  render()
  expect(play).not.toHaveBeenCalled()
  click('.mel-play')
  expect(play.mock.calls[0][0]).toEqual(melody)
  click('.showcase-wall .catalog-item')
  expect(stopAll).toHaveBeenCalled()
  expect(show).toHaveBeenCalledWith(catalog[1])
})

it('纪念卡按指定录音判定，专辑跳转和歌手曲目可用，更新曲库后实时重算', () => {
  const original = useSession.getState().game
  update({ owned: [item(1), item(2)] })
  render()
  expect(awards()).toHaveLength(0)
  act(() => update({ owned: [item(0), item(1)] }))
  expect(awards()).toHaveLength(1)
  click('[data-kind="album"]')
  expect(showAlbum).toHaveBeenCalledWith('night')
  select('纪念卡筛选', 'artist')
  expect(awards()).toHaveLength(0)
  act(() => update({ owned: [item(0), item(1), item(2)] }))
  expect(awards()).toHaveLength(1)
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value() {
        this.open = true
      },
    },
    close: {
      configurable: true,
      value() {
        this.open = false
      },
    },
  })
  click('[data-kind="artist"]')
  expect(host.querySelectorAll('.showcase-tracks button')).toHaveLength(3)
  click('.showcase-tracks button:last-child')
  expect(show).toHaveBeenCalledWith(catalog[2])
  expect(host.querySelector('.showcase-tracks')).toBeNull()
  act(() => update({ catalog: [...catalog, { ...catalog[0], recordingId: 'new' }] }))
  expect(awards()).toHaveLength(0)
  select('纪念卡筛选', 'all')
  expect(awards()).toHaveLength(1)
  expect(useSession.getState().game).toBe(original)
})

it('集齐多位歌手后，纪念卡可翻页且收藏减少后自动校正页码', () => {
  update({
    catalog: catalog.map((r, i) => ({ ...r, artist: '歌手' + i })),
    owned: catalog.map((_, i) => item(i)),
  })
  render()
  expect(awards()).toHaveLength(6)
  select('纪念卡跳页', '2')
  expect(awards()).toHaveLength(5)
  act(() => update({ owned: [item(0)] }))
  expect(awards()).toHaveLength(1)
  expect(host.textContent).toContain('歌手0')
  expect(host.querySelector('[aria-label="纪念卡分页"]')).toBeNull()
})
