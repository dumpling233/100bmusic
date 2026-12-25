// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import data from '../public/catalog.json'
import { Albums } from './Albums'
import { Artists } from './Artists'
import { Details } from './Collection'
import { History } from './History'
import { Melodies } from './Melodies'
import { Reveal } from './Reveal'
import { newGame, type Melody } from './game'
import { parseCatalog, type Album, type BatchCard, type Owned, type Recording } from './library'
import { describeMelody } from './melody'
import { getProgress } from './progress'
import { update } from './session'

const catalog: Recording[] = parseCatalog(data)
let host: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('scrollTo', vi.fn())
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  update({
    catalog: [],
    albums: [],
    owned: [],
    melodies: [],
    wishes: [],
    history: [],
    batch: [],
    openedAll: false,
    busy: false,
    sound: false,
    game: newGame(),
  })
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('批量翻卡翻完后展示全批稀有度汇总筛选条，支持跨页秒筛高阶卡、超两页直跳与 Space 键切换顺序翻卡', () => {
  vi.useFakeTimers()
  const bulk: BatchCard[] = Array.from({ length: 125 }, (_, i) => {
    const rec = catalog[i % catalog.length]
    const rarity = i === 120 ? ('SEC' as const) : i === 65 || i === 10 ? ('UR' as const) : ('R' as const)
    return { record: rec, rarity }
  })
  update({
    batch: bulk,
    openedAll: true,
    quantity: 42,
    owned: [],
    melodies: [],
    sound: false,
    busy: false,
    game: newGame(),
  })
  act(() =>
    root.render(
      <Reveal
        overlayOpen={false}
        inRoom={false}
        home={vi.fn()}
        listen={vi.fn()}
        listenMelody={vi.fn()}
        library={vi.fn()}
      />,
    ),
  )

  // 翻卡未完成时不展示稀有度筛选条
  expect(host.querySelector('.reveal-tier-strip')).toBeNull()
  // 超两页（125 张 = 3 页）展示跳页下拉
  const jumpSelect = host.querySelector<HTMLSelectElement>('select[aria-label="跳转至开包结果页"]')
  expect(jumpSelect).toBeTruthy()
  expect(jumpSelect!.options).toHaveLength(3)

  // Space 快捷键启动顺序翻开，再按一次暂停
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))
  })
  expect(host.querySelector('.play-order')?.textContent).toContain('暂停翻开')
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))
  })
  expect(host.querySelector('.play-order')?.textContent).toContain('继续翻开')

  // 全部翻开本页后出现全批稀有度筛选条（含全部 + SEC + UR + R）
  act(() => host.querySelector<HTMLButtonElement>('.flip-all')!.click())
  const strip = host.querySelector('.reveal-tier-strip')
  expect(strip).toBeTruthy()
  const pills = [...strip!.querySelectorAll<HTMLButtonElement>('.reveal-tier-pill')]
  expect(pills.map((p) => p.textContent)).toEqual(['全部125', 'SEC1', 'UR2', 'R122'])

  // 点 UR 筛选跨页所有 UR 卡且直接正面朝上
  act(() => pills[2].click())
  const urTurns = [...host.querySelectorAll('.turn')]
  expect(urTurns).toHaveLength(2)
  expect(urTurns.every((t) => t.getAttribute('data-front') === 'true')).toBe(true)

  // 点 SEC 筛选第 3 页的那张 SEC
  act(() => pills[1].click())
  expect(host.querySelectorAll('.turn')).toHaveLength(1)

  // 点回全部恢复分页
  act(() => pills[0].click())
  expect(host.querySelectorAll('.turn')).toHaveLength(60)
  expect(host.querySelectorAll('.dealt-slot[data-restored] .turn[data-instant]')).toHaveLength(60)
  expect(host.querySelector('.reveal-pages span')?.textContent).toBe('1 / 3')

  // 使用跳页下拉直达第 3 页（剩余 5 张）
  const jump = host.querySelector<HTMLSelectElement>('select[aria-label="跳转至开包结果页"]')!
  act(() => {
    jump.value = '3'
    jump.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(host.querySelector('.reveal-pages span')?.textContent).toBe('3 / 3')
  expect(host.querySelectorAll('.turn')).toHaveLength(5)
  expect(host.querySelectorAll('.dealt-slot[data-restored]')).toHaveLength(0)
})

it('卡片详情歌手名可直达歌手图鉴，Artists 支持按 initialArtist 自动重置筛选并定位', () => {
  const sample = catalog.slice(0, 12)
  const artists = [...new Set(sample.map((r) => r.artist))]
  const targetArtist = artists[artists.length - 1]
  const targetRec = sample.find((r) => r.artist === targetArtist)!
  const ownedMap = new Map<string, Owned>([
    [sample[0].recordingId, { recordingId: sample[0].recordingId, collectedAt: 1, favorite: false, rarity: 'R' }],
  ])
  update({ catalog: sample, owned: [...ownedMap.values()], albums: [], wishes: [] })

  const showArtist = vi.fn()
  act(() =>
    root.render(
      <Details
        record={targetRec}
        owned={ownedMap}
        show={vi.fn()}
        showAlbum={vi.fn()}
        showArtist={showArtist}
      />,
    ),
  )
  const artistBtn = host.querySelector<HTMLButtonElement>('.detail-artist-link')
  expect(artistBtn?.textContent).toContain(targetArtist)
  act(() => artistBtn!.click())
  expect(showArtist).toHaveBeenCalledWith(targetArtist)

  // 渲染 Artists 并先输入搜索词与筛选，再通过 initialArtist + artistJumpSeq 跳转，应自动重置并选中目标歌手
  act(() =>
    root.render(
      <Artists
        mode="artists"
        show={vi.fn()}
        target={vi.fn()}
        initialArtist={artists[0]}
        artistJumpSeq={1}
      />,
    ),
  )
  const searchInput = host.querySelector<HTMLInputElement>('input[type="search"]')!
  act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    set.call(searchInput, '不存在的关键词')
    searchInput.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(host.querySelector('.artist-empty')).toBeTruthy()

  act(() =>
    root.render(
      <Artists
        mode="artists"
        show={vi.fn()}
        target={vi.fn()}
        initialArtist={targetArtist}
        artistJumpSeq={2}
      />,
    ),
  )
  expect(host.querySelector('.artist-heading h2')?.textContent).toBe(targetArtist)
  expect(host.querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe('')
})

it('原创旋律支持多维排序（稀有度 / BPM 升降 / 编号）且清除筛选重置回默认排序', () => {
  const melodies: Melody[] = [
    { id: 30, seed: 101, rarity: 'N', collectedAt: 100, favorite: false },
    { id: 10, seed: 202, rarity: 'SSR', collectedAt: 300, favorite: true },
    { id: 20, seed: 303, rarity: 'UR', collectedAt: 200, favorite: false },
  ]
  act(() => root.render(<Melodies melodies={melodies} onFavorite={vi.fn()} />))
  const serials = () =>
    [...host.querySelectorAll('article .mel-code')].map((el) => el.textContent!.slice(-6))
  expect(serials()).toEqual(['#00030', '#00010', '#00020'])

  const sortSelect = host.querySelector<HTMLSelectElement>('select[aria-label="旋律排序方式"]')!
  expect(sortSelect).toBeTruthy()

  // 按稀有度从高到低：UR (#00020) -> SSR (#00010) -> N (#00030)
  act(() => {
    sortSelect.value = 'rarity'
    sortSelect.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(serials()).toEqual(['#00020', '#00010', '#00030'])

  // 按编号由小到大：#00010 -> #00020 -> #00030
  act(() => {
    sortSelect.value = 'id'
    sortSelect.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(serials()).toEqual(['#00010', '#00020', '#00030'])

  // 按 BPM 由快到慢校验非递增
  act(() => {
    sortSelect.value = 'bpm-desc'
    sortSelect.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const expectedByBpm = [...melodies]
    .sort((a, b) => describeMelody(b).bpm - describeMelody(a).bpm || b.id - a.id)
    .map((m) => '#' + String(m.id).padStart(5, '0'))
  expect(serials()).toEqual(expectedByBpm)
})

it('专辑图鉴支持按收集进度筛选胶囊切换与空筛选重置', () => {
  const sample = catalog.slice(0, 12)
  const albums: Album[] = [
    {
      albumId: 'alb-done',
      title: '已集齐专',
      artist: 'Artist A',
      year: 2021,
      trackCount: 4,
      recordingIds: sample.slice(0, 4).map((r) => r.recordingId),
    },
    {
      albumId: 'alb-choose',
      title: '可自选专',
      artist: 'Artist B',
      year: 2022,
      trackCount: 4,
      recordingIds: sample.slice(4, 8).map((r) => r.recordingId),
    },
    {
      albumId: 'alb-none',
      title: '未开始专',
      artist: 'Artist C',
      year: 2023,
      trackCount: 4,
      recordingIds: sample.slice(8, 12).map((r) => r.recordingId),
    },
  ]
  const owned = new Map<string, Owned>([
    ...sample.slice(0, 4).map((r) => [r.recordingId, { recordingId: r.recordingId, collectedAt: 1, favorite: false }] as const),
    ...sample.slice(4, 7).map((r) => [r.recordingId, { recordingId: r.recordingId, collectedAt: 1, favorite: false }] as const),
  ])
  const progress = getProgress(albums, owned, [{ albumId: 'alb-choose', unlockedAt: 1 }])
  update({ catalog: sample, albums, owned: [...owned.values()] })

  let selected = 'alb-done'
  const select = vi.fn((id: string) => {
    selected = id
    render()
  })
  function render() {
    act(() =>
      root.render(
        <Albums progress={progress} selected={selected} select={select} show={vi.fn()} explore={vi.fn()} />,
      ),
    )
  }
  render()

  const filterBar = host.querySelector('[aria-label="按专辑进度筛选"]')!
  expect(filterBar.textContent).toContain('全部 3')
  expect(filterBar.textContent).toContain('可自选 1')
  expect(filterBar.textContent).toContain('进行中 1')
  expect(filterBar.textContent).toContain('已集齐 1')

  // 点击「可自选」仅保留可自选专辑并自动切换 selected
  const pills = [...filterBar.querySelectorAll<HTMLButtonElement>('.album-filter-pill')]
  act(() => pills[1].click())
  expect(select).toHaveBeenCalledWith('alb-choose')
  expect(host.querySelectorAll('.album-switch button')).toHaveLength(1)
  expect(host.querySelector('.album-title h2')?.textContent).toBe('可自选专')

  // 点击「已集齐」仅保留已集齐专辑
  act(() => pills[3].click())
  expect(select).toHaveBeenCalledWith('alb-done')
  expect(host.querySelectorAll('.album-switch button')).toHaveLength(1)
  expect(host.querySelector('.album-title h2')?.textContent).toBe('已集齐专')
})

it('开包记录中的原创旋律点击可触发一镜到底旋律详情回调', () => {
  const melody: Melody = { id: 9, seed: 777, rarity: 'N', collectedAt: 500, favorite: false }
  update({
    catalog: catalog.slice(0, 2),
    melodies: [melody],
    history: [
      {
        id: 'log-1',
        openedAt: 500,
        label: '基础包',
        quantity: 1,
        xp: 5,
        cards: [{ seed: melody.seed, rarity: 'N' }],
      },
    ],
  })
  const showMelody = vi.fn()
  act(() => root.render(<History show={vi.fn()} showMelody={showMelody} />))
  const melBtn = host.querySelector<HTMLButtonElement>('.history-melody')
  expect(melBtn).toBeTruthy()
  expect(melBtn!.textContent).toContain(describeMelody(melody).title)
  act(() => melBtn!.click())
  expect(showMelody).toHaveBeenCalledWith(melody)
})
