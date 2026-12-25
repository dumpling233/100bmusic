// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import Dexie from 'dexie'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import data from '../public/catalog.json'
import { getCatalogMeta } from './catalogIndex'
import { Details } from './Collection'
import { Explorer } from './Explorer'
import { newGame, type Melody } from './game'
import { parseCatalog, type Owned, type Recording } from './library'
import { PackExchange } from './PackExchange'
import { QueuePlayer } from './QueuePlayer'
import * as session from './session'
import { Showcase } from './Showcase'
import { Topics } from './TopicBrowser'
import { libraryTracks } from './tracks'

const catalog: Recording[] = parseCatalog(data)
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  session.update(session.useSession.getInitialState())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('catalogIndex 缓存基础组合筛选与推荐组合，卡片详情分类可直达组合专题且受控条件跨切换保留', () => {
  const sample = catalog.filter((r) => r.region && r.genre).slice(0, 12)
  const meta = getCatalogMeta(sample)
  expect(meta.baseFacets()).toBe(meta.baseFacets())
  expect(meta.topicCombos()).toBe(meta.topicCombos())
  expect(meta.topicCombos().length).toBeGreaterThan(0)

  const target = sample[0]
  const owned = new Map<string, Owned>()
  session.update({ catalog: sample, owned: [], albums: [], wishes: [] })

  const showTopic = vi.fn()
  act(() =>
    root.render(
      <Details
        record={target}
        owned={owned}
        show={vi.fn()}
        showAlbum={vi.fn()}
        showTopic={showTopic}
      />,
    ),
  )
  const topicBtn = host.querySelector<HTMLButtonElement>('.detail-topic-link')
  expect(topicBtn?.textContent).toContain(`${target.region} · ${target.genre}`)
  act(() => topicBtn!.click())
  expect(showTopic).toHaveBeenCalledWith({ region: target.region, genre: target.genre })

  // 受控模式传入 facets，Topics 应直接呈现对应地区与流派并通知 onFacetsChange
  const onFacetsChange = vi.fn()
  act(() =>
    root.render(
      <Topics
        show={vi.fn()}
        target={vi.fn()}
        facets={{ region: target.region, genre: target.genre }}
        onFacetsChange={onFacetsChange}
      />,
    ),
  )
  expect(host.querySelector<HTMLSelectElement>('select[aria-label="地区"]')?.value).toBe(target.region)
  expect(host.querySelector<HTMLSelectElement>('select[aria-label="流派"]')?.value).toBe(target.genre)
  const resetBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('重置'))!
  act(() => resetBtn.click())
  expect(onFacetsChange).toHaveBeenCalledWith({})
})

it('收藏报告 Top 3 热门歌手与歌手纪念卡弹窗均可直达歌手图鉴', () => {
  const mini: Recording[] = [
    {
      recordingId: 'a1',
      songId: 's1',
      title: '曲1',
      artist: '星光乐队',
      album: '首专',
      version: '录音室版',
      year: 2022,
      track: 1,
      themes: ['asia'],
    },
    {
      recordingId: 'a2',
      songId: 's2',
      title: '曲2',
      artist: '星光乐队',
      album: '首专',
      version: '录音室版',
      year: 2022,
      track: 2,
      themes: ['asia'],
    },
  ]
  session.update({
    catalog: mini,
    albums: [],
    owned: mini.map((r, i) => ({ recordingId: r.recordingId, collectedAt: 10 + i, favorite: false })),
    melodies: [],
  })
  const showArtist = vi.fn()
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value() { this.open = true } },
    close: { configurable: true, value() { this.open = false } },
  })
  try {
    act(() => root.render(<Showcase show={vi.fn()} showAlbum={vi.fn()} showArtist={showArtist} />))
    const topBtn = host.querySelector<HTMLButtonElement>('.showcase-artist-row')
    expect(topBtn?.textContent).toContain('星光乐队')
    act(() => topBtn!.click())
    expect(showArtist).toHaveBeenCalledWith('星光乐队')

    // 点开歌手纪念卡后点击「前往歌手图鉴」
    act(() => host.querySelector<HTMLButtonElement>('[data-kind="artist"]')!.click())
    const jumpBtn = host.querySelector<HTMLButtonElement>('.showcase-memento-jump')
    expect(jumpBtn?.textContent).toContain('前往歌手图鉴')
    act(() => jumpBtn!.click())
    expect(showArtist).toHaveBeenCalledTimes(2)
  } finally {
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
  }
})

it('播放队列支持展开可折叠曲目清单直跳任意曲目，并支持左右方向键切歌', () => {
  const melodies: Melody[] = [
    { id: 1, seed: 11, rarity: 'N', collectedAt: 3, favorite: false },
    { id: 2, seed: 22, rarity: 'R', collectedAt: 2, favorite: false },
    { id: 3, seed: 33, rarity: 'SR', collectedAt: 1, favorite: false },
  ]
  const tracks = libraryTracks([], [], melodies).tracks
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running'
      createBuffer() {
        return { copyToChannel: vi.fn() }
      }
      createBufferSource() {
        return { connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() }
      }
    },
  )
  const original = { showModal: HTMLDialogElement.prototype.showModal, close: HTMLDialogElement.prototype.close }
  HTMLDialogElement.prototype.showModal = vi.fn()
  HTMLDialogElement.prototype.close = vi.fn()
  try {
    act(() => root.render(<QueuePlayer tracks={tracks} start={0} close={vi.fn()} />))
    expect(host.querySelector('.queue-position span')?.textContent).toBe('1 / 3')

    // 右方向键切至第 2 首，左方向键切回第 1 首
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    })
    expect(host.querySelector('.queue-position span')?.textContent).toBe('2 / 3')
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    })
    expect(host.querySelector('.queue-position span')?.textContent).toBe('1 / 3')

    // 展开队列清单并直跳第 3 首
    const toggle = host.querySelector<HTMLButtonElement>('.queue-list-toggle')!
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    act(() => toggle.click())
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    const drawerItems = host.querySelectorAll<HTMLButtonElement>('.queue-drawer-item')
    expect(drawerItems).toHaveLength(3)
    act(() => drawerItems[2].click())
    expect(host.querySelector('.queue-position span')?.textContent).toBe('3 / 3')
    expect(drawerItems[2].getAttribute('aria-current')).toBe('true')
  } finally {
    act(() => root.render(null))
    Object.assign(HTMLDialogElement.prototype, original)
  }
})

it('卡包兑换页展示实时持有库存徽标，兑换券充足时提供快捷「换 5 包」按钮', () => {
  const game = newGame()
  game.tickets = 30
  game.stock.jpop = 4
  session.update({ game, sound: false })
  act(() => root.render(<PackExchange onSelectPack={vi.fn()} />))

  const badges = [...host.querySelectorAll('.exchange-owned-badge')].map((el) => el.textContent)
  expect(badges).toContain('持有 ×10')
  expect(badges).toContain('持有 ×4')

  act(() => host.querySelectorAll<HTMLButtonElement>('.exchange-modes button')[1].click())
  const midButtons = host.querySelectorAll<HTMLButtonElement>('.exchange-mid')
  expect(midButtons.length).toBeGreaterThan(0)
  expect(midButtons[0].textContent?.trim()).toBe('换 5 包')
})

it('主页持有多种卡包且当前包种数量大于 1 时显示「仅开此类 ×N」并可单独批量拆完该类', async () => {
  const originalIdb = Dexie.dependencies.indexedDB
  Dexie.dependencies.indexedDB = new IDBFactory()
  const openSpy = vi.spyOn(session, 'openPack').mockResolvedValue(undefined)
  try {
    // 单一包种（仅基础包 ×10）时不展示重复的「仅开此类」按钮
    session.update({ ...session.useSession.getInitialState(), game: newGame(), owned: [], sound: false })
    act(() => root.render(<Explorer viewLibrary={vi.fn()} viewTopics={vi.fn()} onMarket={vi.fn()} />))
    expect(host.querySelector('.open-kind')).toBeNull()

    // 多种包且选中日音专场包 ×4 时显示「仅开此类 ×4」，点击传入数量 4 而非 'all'
    const game = newGame()
    game.stock.jpop = 4
    act(() => session.update({ game, pack: 'jpop' }))
    const kindBtn = host.querySelector<HTMLButtonElement>('.open-kind')
    expect(kindBtn?.textContent).toContain('仅开此类 ×4')
    act(() => kindBtn!.click())
    expect(openSpy).toHaveBeenCalledWith(660, 4)
  } finally {
    Dexie.dependencies.indexedDB = originalIdb
  }
})
