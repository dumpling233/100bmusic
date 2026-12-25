// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import catalog from '../public/catalog.json'
import { Albums } from './Albums'
import { collect, loadLibrary, loadRewards, parseAlbums, parseCatalog, type Owned } from './library'
import { getProgress } from './progress'
import { update } from './session'
import { songCount } from './themes'

const records = parseCatalog(catalog)
const albums = parseAlbums(catalog, records)
const jay = albums.find((a) => a.albumId === 'jay-ye-hui-mei-2003')!
const iu = albums.find((a) => a.albumId === 'iu-palette-2017')!

it('两张目标专辑按曲序匹配指定录音，同曲现场版不会增加整专收集进度', () => {
  expect(jay.trackCount).toBe(11)
  expect(iu.trackCount).toBe(10)
  for (const album of [jay, iu]) {
    album.recordingIds.forEach((recordingId, index) => {
      expect(records.find((r) => r.recordingId === recordingId)).toMatchObject({
        track: index + 1,
        album: album.title,
        version: '录音室版',
      })
    })
  }
  const ids = new Set(albums.flatMap((a) => a.recordingIds))
  expect(songCount(records.filter((r) => ids.has(r.recordingId)))).toBeGreaterThanOrEqual(600)
  const owned = new Map<string, Owned>()
  for (const recordingId of [
    ...jay.recordingIds.filter((id) => id !== 'jay-sunny-day-studio'),
    'jay-sunny-day-live-2004',
  ]) {
    owned.set(recordingId, { recordingId, collectedAt: 1, favorite: false })
  }
  expect(getProgress([jay], owned, [{ albumId: jay.albumId, unlockedAt: 1 }])[0]).toMatchObject({
    count: 10,
    complete: false,
    missing: ['jay-sunny-day-studio'],
    canChoose: true,
  })
})

it('在可自选筛选内允许稍后再选，确认后保留成功弹窗和原专辑，不再提供第二次机会', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const selected = iu.recordingIds[8]
  const button = (name: string) =>
    Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes(name))!
  const click = (name: string) => act(() => button(name).click())
  const render = async () => {
    const owned = new Map((await loadLibrary()).map((o) => [o.recordingId, o]))
    const progress = getProgress(albums, owned, await loadRewards())
    act(() =>
      root.render(
        <Albums
          progress={progress}
          selected={iu.albumId}
          select={vi.fn()}
          explore={vi.fn()}
          show={vi.fn()}
        />,
      ),
    )
  }
  const modal = HTMLDialogElement.prototype
  const original = { showModal: modal.showModal, close: modal.close }
  modal.showModal = vi.fn()
  modal.close = vi.fn()
  try {
    update({ catalog: records, albums, sound: false })
    const first = records.filter((r) => iu.recordingIds.slice(0, 7).includes(r.recordingId))
    await collect(first, 'all', 7, albums)
    await render()
    act(() => host.querySelector<HTMLButtonElement>('.album-filter-pill.is-choose')!.click())
    click('未收集 3')
    click('自选 1 张')
    expect(host.querySelectorAll('.pick-tracks button')).toHaveLength(3)
    click('稍后再选')
    expect(host.querySelectorAll('.track-row')).toHaveLength(3)
    expect(host.querySelector('.album-filter-pill.is-choose')?.getAttribute('aria-pressed')).toBe('true')
    expect((await loadRewards())[0].claimedRecordingId).toBeUndefined()
    click('自选 1 张')
    act(() => host.querySelectorAll<HTMLButtonElement>('.pick-tracks button')[1].click())
    await act(async () => {
      button('确认收下').click()
      await vi.waitFor(async () => expect((await loadRewards())[0].claimedRecordingId).toBe(selected))
    })
    await render()
    expect(host.querySelector('dialog')?.textContent).toContain('已收入图鉴')
    click('返回专辑')
    expect(host.querySelector('dialog')).toBeNull()
    expect(host.querySelector('.album-title h2')?.textContent).toBe(iu.title)
    expect(host.querySelector('.album-filter-pill[aria-pressed=true]')?.textContent).toContain('全部')
    expect(host.querySelectorAll('.track-row')).toHaveLength(10)
    expect(host.textContent).toContain('自选获得')
    expect(button('自选 1 张')).toBeUndefined()
    click('未收集 2')
    expect(host.querySelectorAll('.track-row')).toHaveLength(2)
  } finally {
    act(() => root.unmount())
    Object.assign(modal, original)
    vi.unstubAllGlobals()
  }
})
