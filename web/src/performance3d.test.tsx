// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCatalogMeta, fastThemeProgress } from './catalogIndex'
import { coverThumbnail } from './covers'
import { Explorer } from './Explorer'
import { newGame } from './game'
import type { RecordingIndex } from './library'
import { recordArrivedPacks, update, useSession } from './session'

describe('V0.13 曲库预索引、封面分级与持久化 3D 卡包舞台', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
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
    update(useSession.getInitialState())
    vi.unstubAllGlobals()
  })

  it('曲库预索引缓存复用同一对象，主题进度按已拥有数量增量统计', () => {
    const entries: RecordingIndex[] = [
      {
        recordingId: 'r1',
        songId: 's1',
        artist: 'YOASOBI',
        year: 2023,
        genre: '流行',
        region: '日本',
        themes: ['asia'],
        popularity: 185,
        tier: 'UR',
      },
      {
        recordingId: 'r2',
        songId: 's2',
        artist: '周杰伦',
        year: 2004,
        genre: '流行',
        region: '中国台湾',
        themes: ['mandarin'],
        popularity: 195,
        tier: 'SEC',
      },
      {
        recordingId: 'r3',
        songId: 's2',
        artist: '周杰伦',
        year: 2004,
        genre: '流行',
        region: '中国台湾',
        themes: ['mandarin', 'scores'],
        popularity: 120,
        tier: 'R',
      },
    ]
    const metaA = getCatalogMeta(entries)
    const metaB = getCatalogMeta(entries)
    expect(metaA).toBe(metaB)
    expect(metaA.songCount).toBe(2)
    expect(metaA.packBuckets('jpop', []).scoped.total).toBe(1)
    expect(metaA.packBuckets('jpop', []).other.total).toBe(2)
    const prog = fastThemeProgress(entries, [{ recordingId: 'r1' }, { recordingId: 'r3' }])
    expect(prog).toEqual([
      { count: 2, total: 3 },
      { count: 1, total: 2 },
      { count: 0, total: 0 },
      { count: 1, total: 1 },
      { count: 1, total: 1 },
    ])
  })

  it('Apple Music 封面按展示场景自适应 160px 缩略图与 300px 标准图', () => {
    const ref = 'apple/Music126/v4/aa/bb/cc/cover.jpg'
    expect(coverThumbnail(ref, 'thumb')).toBe(
      'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/aa/bb/cc/cover.jpg/160x160bb.jpg',
    )
    expect(coverThumbnail(ref, 'full')).toBe(
      'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/aa/bb/cc/cover.jpg/300x300bb.jpg',
    )
  })

  it('切换卡包不销毁重建 Pack3D 节点，市场/兑换新入库卡包返回主页触发到达反馈', () => {
    const game = newGame()
    game.stock.jpop = 2
    game.stock.gold = 1
    update({ ...useSession.getInitialState(), game, owned: [], sound: false, pack: 'basic' })
    act(() => root.render(<Explorer viewLibrary={vi.fn()} viewTopics={vi.fn()} onMarket={vi.fn()} />))

    const initialBtn = host.querySelector<HTMLButtonElement>('.pack3d-btn')!
    expect(initialBtn).toBeTruthy()
    expect(initialBtn.ariaLabel).toBe('打开基础包')

    const jpopSlot = host.querySelector<HTMLButtonElement>('[data-pack-slot="jpop"]')!
    act(() => jpopSlot.click())
    const afterSwitchBtn = host.querySelector<HTMLButtonElement>('.pack3d-btn')!
    expect(afterSwitchBtn).toBe(initialBtn)
    expect(afterSwitchBtn.ariaLabel).toBe('打开日音专场包')

    act(() => recordArrivedPacks('gold', 2))
    expect(host.querySelector('.pack-arrive-badge')?.textContent).toContain('+2 包')
    expect(host.querySelector('[data-pack-slot="gold"]')?.classList.contains('slot-pulse')).toBe(true)
  })
})
