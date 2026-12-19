// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { collectionAchievements, newAchievements, type Achievement } from './achievements'
import type { Melody } from './game'
import type { Album, Drawn, Recording } from './library'
import { Showcase } from './Showcase'
import { update, useSession } from './session'

const recordings: Recording[] = Array.from({ length: 5 }, (_, i) => ({
  recordingId: 'r' + i,
  songId: 's' + i,
  title: '曲目' + i,
  artist: '歌手' + i,
  album: '夜曲',
  version: '录音室版',
  year: 1970 + i * 10,
  track: i + 1,
  themes: ['mandarin'],
  region: '地区' + i,
  genre: '流派' + i,
}))
const live: Recording = { ...recordings[0], recordingId: 'live', version: '现场版' }
const album: Album = {
  albumId: 'night',
  artist: '歌手0',
  title: '夜曲',
  year: 1970,
  recordingIds: ['r0', 'r1'],
  trackCount: 2,
}
function melody(id: number): Melody {
  return { id, seed: id, collectedAt: id, favorite: true, rarity: 'N' }
}
function card(record: Recording): Drawn {
  return { record, rarity: 'N' }
}
function completed(items: Achievement[]) {
  return items.filter((a) => a.complete).map((a) => a.id)
}

it('空存档不点亮勋章，旧录音的空分类不参与计数', () => {
  const empty = collectionAchievements([], [album], 0, 0)
  expect(empty).toHaveLength(12)
  expect(empty.every((a) => a.current === 0 && !a.complete)).toBe(true)
  const legacy = recordings.map((record) => ({ ...record, region: undefined, genre: undefined }))
  const progress = collectionAchievements(legacy, [], 0, 0)
  expect(completed(progress)).toEqual(['firstSong', 'decades'])
  expect(progress.find((a) => a.id === 'artists')?.current).toBe(5)
})

it('多版算一首，重复主键不累加，完整专辑只认可指定录音', () => {
  const one = collectionAchievements([live, live, recordings[1]], [album], 0, 0)
  expect(completed(one)).toEqual(['firstSong'])
  const both = collectionAchievements([live, ...recordings], [album], 0, 0)
  expect(completed(both)).toEqual(['firstSong', 'versions', 'genres', 'regions', 'decades', 'album'])
  expect(both.find((a) => a.id === 'hundred')?.current).toBe(5)
  expect(both.find((a) => a.id === 'decades')?.current).toBe(4)
})

it('纯旋律批次在数量跨过门槛时点亮，不重复提示', () => {
  const batch: Drawn[] = [{ melody: melody(1), rarity: 'N' }]
  const before = new Set(['r0', 'r1'])
  expect(completed(newAchievements(recordings, [album], before, 1, batch))).toEqual(['firstMelody'])
  expect(newAchievements(recordings, [album], before, 2, batch)).toEqual([])
  expect(completed(newAchievements(recordings, [], before, 50, batch))).toEqual(['melodies'])
  expect(newAchievements(recordings, [], before, 50, [])).toEqual([])
})

it('混合批次只提示本批新增勋章，旧的歌曲进度和其他页面的结果不混入', () => {
  const seen = new Set(['r0', 'r1', 'live', 'old'])
  const batch: Drawn[] = [card(live), card(recordings[1]), { melody: melody(1), rarity: 'N' }]
  const result = newAchievements([...recordings, live], [album], seen, 1, batch)
  expect(completed(result)).toEqual(['firstMelody', 'versions', 'album'])
  expect([...seen]).toEqual(['r0', 'r1', 'live', 'old'])
  expect(completed(newAchievements(recordings, [album], seen, 1, [card(recordings[2])]))).toEqual([])
})

it('按不同歌曲累积到千首，达标进度不超过目标值', () => {
  const catalog = Array.from({ length: 1000 }, (_, i) => ({
    ...recordings[i % 5],
    recordingId: 'r' + i,
    songId: 's' + i,
    artist: '歌手' + i,
  }))
  const progress = collectionAchievements([...catalog, live], [album], 55, 11)
  expect(completed(progress)).toHaveLength(12)
  expect(progress.every((a) => a.current === a.goal)).toBe(true)
  const seen = new Set(catalog.map((r) => r.recordingId))
  expect(completed(newAchievements(catalog, [album], seen, 55, [card(catalog[999])]))).toEqual(['thousand'])
})

it('从收藏报告进入勋章册，筛选、取消喜欢、移除下架曲目和关闭均同步生效', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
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
  const host = document.createElement('div')
  const root = createRoot(host)
  const button = (selector: string) => host.querySelector<HTMLButtonElement>(selector)!
  const items = () => host.querySelectorAll('.medal-list li')
  const click = (selector: string) => act(() => button(selector).click())
  try {
    const initial = useSession.getInitialState()
    update({ ...initial, catalog: recordings, albums: [album], owned: [] })
    act(() => root.render(<Showcase show={vi.fn()} showAlbum={vi.fn()} />))
    expect(button('.medal-entry').textContent).toContain('0 / 12')
    click('.medal-entry')
    expect(items()).toHaveLength(12)
    expect(host.querySelector('dialog[open]')?.getAttribute('aria-label')).toBe('收藏成就')
    click('.medal-filters button:last-child')
    expect(host.textContent).toContain('第一枚勋章')
    const owned = ['r0', 'old'].map((recordingId) => ({ recordingId, collectedAt: 1, favorite: true }))
    act(() => update({ owned, melodies: Array.from({ length: 9 }, (_, i) => melody(i + 1)) }))
    expect(items()).toHaveLength(3)
    expect(host.querySelector('.medal-list')?.textContent).toContain('心选歌单')
    act(() => update({ owned: [{ ...owned[0], favorite: false }, owned[1]] }))
    expect(items()).toHaveLength(2)
    expect(host.querySelector('.medal-list')?.textContent).not.toContain('心选歌单')
    act(() => update({ catalog: recordings.slice(1), albums: [] }))
    expect(items()).toHaveLength(1)
    click('.medal-filters button:nth-child(2)')
    expect(items()).toHaveLength(11)
    expect(host.querySelector('progress[aria-label="心选歌单"]')?.getAttribute('value')).toBe('9')
    click('.medal-filters button:first-child')
    expect(items()).toHaveLength(12)
    click('button[aria-label="关闭"]')
    expect(host.querySelector('dialog')).toBeNull()
    expect(useSession.getState().game).toBe(initial.game)
  } finally {
    act(() => root.unmount())
    update(useSession.getInitialState())
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
    vi.unstubAllGlobals()
  }
})
