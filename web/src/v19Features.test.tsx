// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import Dexie from 'dexie'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import data from '../public/catalog.json'
import { collectionAchievements } from './achievements'
import { serializeBackup } from './backup'
import { newGame, type Melody } from './game'
import { parseAlbums, parseCatalog, type Recording } from './library'
import { MedalBook } from './MedalBook'
import { PlayerBar, TrophyPage } from './PlayerPanel'
import { Playlists } from './Playlists'
import { SaveManager } from './SaveManager'
import { update, useSession } from './session'
import { trophies } from './trophies'

const catalog: Recording[] = parseCatalog(data)
const albums = parseAlbums(data, catalog)
let host: HTMLDivElement
let root: Root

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
  update(useSession.getInitialState())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('存档管理支持拖入 JSON 备份预览，并实时计算预计合并新增的录音、旋律与歌单数量', async () => {
  const originalIdb = Dexie.dependencies.indexedDB
  Dexie.dependencies.indexedDB = new IDBFactory()
  try {
    const localRec = catalog[0]
    const extraRec = catalog[1]
    const localMelody: Melody = { id: 1, seed: 101, rarity: 'N', collectedAt: 10, favorite: false }
    const extraMelody: Melody = { id: 2, seed: 202, rarity: 'R', collectedAt: 20, favorite: false }
    const backup = serializeBackup({
      game: { ...newGame(), xp: 50, melodyCount: 2 },
      owned: [
        { recordingId: localRec.recordingId, collectedAt: 10, favorite: false },
        { recordingId: extraRec.recordingId, collectedAt: 20, favorite: true },
      ],
      melodies: [localMelody, extraMelody],
      rewards: [],
      wishes: [],
      history: [],
      playlists: [
        { id: 'b'.repeat(32), name: '新歌单', createdAt: 30, items: [{ recordingId: extraRec.recordingId }] },
      ],
    })

    update({
      catalog,
      albums,
      game: newGame(),
      owned: [{ recordingId: localRec.recordingId, collectedAt: 10, favorite: false }],
      melodies: [localMelody],
      playlists: [],
      wishes: [],
      history: [],
      busy: false,
    })
    act(() => root.render(<SaveManager />))

    const dropBtn = host.querySelector<HTMLButtonElement>('.save-pick')!
    const dropEvent = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(dropEvent, 'dataTransfer', {
      value: { files: [{ name: 'backup.json', text: async () => backup }] },
    })
    await act(async () => {
      dropBtn.dispatchEvent(dropEvent)
      await vi.waitFor(() => expect(host.querySelector('.save-merge-diff')).toBeTruthy())
    })
    const diffText = host.querySelector('.save-merge-diff')?.textContent
    expect(diffText).toContain('+1 录音')
    expect(diffText).toContain('+1 旋律')
    expect(diffText).toContain('+1 歌单')
  } finally {
    Dexie.dependencies.indexedDB = originalIdb
  }
})

it('我的歌单支持曲目行直开卡片详情，添加曲目弹窗支持全选本页与清空已选', () => {
  const sample = catalog.slice(0, 3)
  const melody: Melody = { id: 5, seed: 55, rarity: 'SR', collectedAt: 99, favorite: false }
  const customList = { id: 'c'.repeat(32), name: '测试歌单', createdAt: 1, items: [] }
  update({
    catalog: sample,
    owned: sample.map((r, i) => ({ recordingId: r.recordingId, collectedAt: 10 + i, favorite: false })),
    melodies: [melody],
    playlists: [customList],
  })
  const show = vi.fn()
  const showMelody = vi.fn()
  const proto = HTMLDialogElement.prototype
  const original = { showModal: proto.showModal, close: proto.close }
  proto.showModal = vi.fn()
  proto.close = vi.fn()
  try {
    act(() => root.render(<Playlists show={show} showMelody={showMelody} />))
    const infoBtns = host.querySelectorAll<HTMLButtonElement>('.mix-info-btn')
    expect(infoBtns).toHaveLength(4)
    // 第一条为时间最新的原创旋律，第二条为真实录音
    act(() => infoBtns[0].click())
    expect(showMelody).toHaveBeenCalledWith(melody)
    act(() => infoBtns[1].click())
    expect(show).toHaveBeenCalledWith(sample[2])

    // 切到个人歌单并打开「添加曲目」弹窗测试全选本页与清空已选
    const listBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('测试歌单'))!
    act(() => listBtn.click())
    const addBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('添加曲目'))!
    act(() => addBtn.click())

    const dialog = host.querySelector('dialog')!
    const bulkAll = dialog.querySelector<HTMLButtonElement>('.mix-bulk-btn')!
    expect(bulkAll.textContent).toContain('全选本页 (4)')
    act(() => bulkAll.click())
    expect(dialog.textContent).toContain('添加所选 · 4 首')
    expect(bulkAll.textContent).toContain('取消本页选中 (4)')

    const clearBtn = dialog.querySelector<HTMLButtonElement>('.mix-bulk-btn.is-clear')!
    act(() => clearBtn.click())
    expect(dialog.textContent).toContain('添加所选 · 0 首')
  } finally {
    act(() => root.render(null))
    Object.assign(proto, original)
  }
})

it('奖杯页按达成状态筛选并展示剩余奖杯经验总额，概率面板展示九档可视化概率条', () => {
  const game = newGame()
  game.trophies = [trophies[0].id, trophies[1].id]
  update({ game, owned: [], catalog: catalog.slice(0, 5), pack: 'basic', busy: false })
  act(() => root.render(<TrophyPage />))

  const expectedRemainingXp = trophies
    .filter((t) => !game.trophies.includes(t.id))
    .reduce((sum, t) => sum + t.xp, 0)
  expect(host.querySelector('.trophy-heading')?.textContent).toContain(`剩余奖杯共 +${expectedRemainingXp} XP`)
  const counts = host.querySelector<HTMLDetailsElement>('.trophy-breakdown')!
  expect(counts.open).toBe(false)
  counts.querySelector('summary')!.click()
  expect(counts.open).toBe(true)
  expect(counts.querySelectorAll('.rank-counts span')).toHaveLength(9)

  const pills = [...host.querySelectorAll<HTMLButtonElement>('.trophy-filter-pill')]
  expect(pills.map((p) => p.textContent?.trim())).toEqual([
    `全部 ${trophies.length}`,
    `进行中 ${trophies.length - 2}`,
    '已达成 2',
  ])
  expect(host.querySelectorAll('.trophy-list > button')).toHaveLength(trophies.length)

  // 切到「已达成」仅显示 2 项
  act(() => pills[2].click())
  expect(host.querySelectorAll('.trophy-list > button')).toHaveLength(2)

  // 切到「进行中」仅显示剩余未达成项
  act(() => pills[1].click())
  expect(host.querySelectorAll('.trophy-list > button')).toHaveLength(trophies.length - 2)

  // 验证概率面板 9 档概率条正常渲染且不破坏文本数值
  const proto = HTMLDialogElement.prototype
  const original = { showModal: proto.showModal, close: proto.close }
  proto.showModal = vi.fn()
  proto.close = vi.fn()
  try {
    act(() => root.render(<PlayerBar />))
    act(() => host.querySelector<HTMLButtonElement>('.game-tools button')!.click())
    const bars = host.querySelectorAll('.chance-bar i')
    expect(bars).toHaveLength(9)
    expect(host.querySelector('.chance-next-cell')?.textContent).toBe('100.000%')
  } finally {
    act(() => root.render(null))
    Object.assign(proto, original)
  }
})

it('勋章册展示总进度条及全部/进行中/已点亮实时筛选计数', () => {
  const achievements = collectionAchievements([catalog[0]], [], 1, 0)
  const lit = achievements.filter((a) => a.complete).length
  const proto = HTMLDialogElement.prototype
  const original = { showModal: proto.showModal, close: proto.close }
  proto.showModal = vi.fn()
  proto.close = vi.fn()
  try {
    act(() => root.render(<MedalBook achievements={achievements} />))
    act(() => host.querySelector<HTMLButtonElement>('.medal-entry')!.click())
    const totalProgress = host.querySelector<HTMLProgressElement>('progress[aria-label="勋章总进度"]')
    expect(totalProgress?.value).toBe(lit)
    expect(totalProgress?.max).toBe(achievements.length)
    const filterTexts = [...host.querySelectorAll('.medal-filters button')].map((b) => b.textContent?.trim())
    expect(filterTexts).toEqual([`全部 ${achievements.length}`, `进行中 ${achievements.length - lit}`, `已点亮 ${lit}`])
  } finally {
    act(() => root.render(null))
    Object.assign(proto, original)
  }
})
