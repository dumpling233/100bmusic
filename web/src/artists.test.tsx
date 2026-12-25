// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Artists } from './Artists'
import type { Recording } from './library'
import * as session from './session'

const catalog: Recording[] = ['Echo', 'Echo', 'Echo', 'Echo', 'Echo', 'Echo Duo', '和音'].map(
  (artist, i) => ({
    artist,
    recordingId: 'record-' + i,
    songId: 'song-' + (i === 1 ? 0 : i),
    title: i < 2 ? '海岸' : '纸船' + i,
    version: i === 1 ? '现场版' : '录音室版',
    album: i === 1 ? '巡演' : '漫游',
    track: i + 1,
    year: 2026,
    themes: ['asia'],
  }),
)
const acquired = (i: number) => ({ recordingId: catalog[i].recordingId, collectedAt: 10, favorite: false })
const requested = (i: number) => ({ recordingId: catalog[i].recordingId, addedAt: 10 + i })
const show = vi.fn()
const target = vi.fn()
let host: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(session, 'wish').mockResolvedValue(undefined)
  session.update({ catalog, owned: [], wishes: [], busy: false })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  session.update({ catalog: [], owned: null, wishes: [], busy: false })
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function render(mode: 'artists' | 'wishes' = 'artists') {
  act(() => root.render(<Artists mode={mode} show={show} target={target} />))
}
const button = (selector: string) => host.querySelector<HTMLButtonElement>(selector)!
const tracks = () => host.querySelectorAll<HTMLButtonElement>('.artist-track')
const goals = () => host.querySelectorAll('.artist-goals li[data-done="true"]')

it('按完整署名分组，首张解锁，半程向上取整，集齐后停止定向', () => {
  render()
  expect(host.querySelectorAll('.artist-roster button')).toHaveLength(3)
  expect(tracks()).toHaveLength(5)
  expect(button('.cta').disabled).toBe(true)
  act(() => session.update({ owned: [0, 1].map(acquired) }))
  expect(goals()).toHaveLength(1)
  expect(button('.cta').textContent).toContain('3 张')
  act(() => button('.cta').click())
  expect(target).toHaveBeenCalledWith({ kind: 'artist', artist: 'Echo' })
  act(() => session.update({ owned: [0, 1, 2].map(acquired) }))
  expect(goals()).toHaveLength(2)
  expect(button('.cta').textContent).toContain('2 张')
  act(() => button('.artist-switch button:last-child').click())
  expect(tracks()).toHaveLength(2)
  act(() => button('.artist-roster button').click())
  act(() => session.update({ owned: [0, 1, 2, 3, 4].map(acquired) }))
  expect(goals()).toHaveLength(3)
  expect(button('.cta').disabled).toBe(true)
  expect(tracks()).toHaveLength(5)
})

it('支持全角歌手搜索、进度筛选、清空空结果，单曲歌手里程碑去重', () => {
  session.update({ owned: [acquired(6)] })
  render()
  const search = host.querySelector('input')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, ' ＤＵＯ ')
    search.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(host.querySelector('h2')?.textContent).toBe('Echo Duo')
  const select = host.querySelector('select')!
  act(() => {
    select.value = '3'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(host.textContent).toContain('没有符合条件')
  expect(button('.artist-empty button').textContent).toBe('在全部歌手中搜索')
  act(() => button('.artist-empty button').click())
  expect(search.value).toBe(' ＤＵＯ ')
  expect(host.querySelector('h2')?.textContent).toBe('Echo Duo')
  act(() => {
    select.value = '3'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  act(() => button('[aria-label="清空歌手搜索"]').click())
  expect(document.activeElement).toBe(search)
  expect(host.querySelector('h2')?.textContent).toBe('和音')
  expect(goals()).toHaveLength(1)
  expect(button('.cta').disabled).toBe(true)
})

it('未收集版本可查看和切换心愿，已收集录音不可加入', () => {
  session.update({ owned: [acquired(0)] })
  render()
  expect(tracks()[0].closest('li')?.querySelector('.artist-star')).toBeNull()
  act(() => tracks()[1].click())
  expect(show).toHaveBeenCalledWith(catalog[1])
  act(() => button('[aria-label^="加入心愿单 Echo 海岸 现场版"]').click())
  expect(session.wish).toHaveBeenCalledWith('record-1')
  act(() => session.update({ wishes: [requested(1)] }))
  expect(button('.artist-star').ariaPressed).toBe('true')
})

it('心愿单按时间倒序，排除下架和已拥有录音，忙碌和空单不允许发起定向', () => {
  session.update({
    owned: [acquired(0)],
    wishes: [requested(0), requested(1), requested(2), { recordingId: 'missing', addedAt: 99 }],
  })
  render('wishes')
  expect(tracks()).toHaveLength(2)
  act(() => tracks()[0].click())
  expect(show).toHaveBeenCalledWith(catalog[2])
  act(() => button('.cta').click())
  expect(target).toHaveBeenCalledWith({ kind: 'wishes' })
  act(() => button('.artist-star').click())
  expect(session.wish).toHaveBeenCalledWith('record-2')
  act(() => session.update({ busy: true }))
  expect(button('.cta').disabled).toBe(true)
  expect(button('.artist-star').disabled).toBe(true)
  act(() => session.update({ busy: false, wishes: [] }))
  expect(host.querySelector('.cta')).toBeNull()
  expect(host.textContent).toContain('心愿单还是空的')
})

it('心愿单为空时直接前往歌手图鉴，不触发定向收集', () => {
  const browseArtists = vi.fn()
  act(() => root.render(<Artists mode="wishes" show={show} target={target} browseArtists={browseArtists} />))
  const browse = button('.artist-empty button')
  expect(browse.textContent).toBe('去歌手图鉴')
  act(() => browse.click())
  expect(browseArtists).toHaveBeenCalledOnce()
  expect(target).not.toHaveBeenCalled()
})

it('心愿单翻页后移出录音保留页码，移空末页时才退回上页', () => {
  const rows = Array.from({ length: 62 }, (_, i) => ({ ...catalog[0], recordingId: 'wish-' + i }))
  const wishes = rows.map(({ recordingId }, i) => ({ recordingId, addedAt: i }))
  session.update({ catalog: rows, wishes })
  render('wishes')
  const next = button('.artist-pages button:last-child')
  act(() => next.click())
  expect(document.activeElement).toBe(host.querySelector('.artist-track-list'))
  act(() => next.click())
  expect(tracks()).toHaveLength(2)
  act(() => session.update({ wishes: wishes.slice(1) }))
  expect(tracks()).toHaveLength(1)
  expect(tracks()[0].textContent).toContain('61')
  act(() => session.update({ wishes: wishes.slice(2) }))
  expect(tracks()).toHaveLength(30)
  expect(tracks()[0].textContent).toContain('31')
  act(() => session.update({ wishes }))
  expect(tracks()[0].textContent).toContain('31')
})
