// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import data from '../public/catalog.json'
import { loadCatalog } from './catalogLoader'
import { ChestFly3D } from './ChestFly3D'
import type { Melody } from './game'
import { describeMelody, melodyDuration, playMelody, renderMelody } from './melody'
import { Melodies, MelodyDetails } from './Melodies'
import * as packMesh3d from './packMesh3d'
import { QueuePlayer } from './QueuePlayer'
import { Sky } from './Sky'
import { chime } from './sound'
import type { Track } from './tracks'

const sampleMelodies: Melody[] = [
  { id: 1, seed: 20261, rarity: 'SR', favorite: false, collectedAt: 1000 },
  { id: 2, seed: 20262, rarity: 'N', favorite: true, collectedAt: 2000 },
]

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('melody 缓存同种子解码与波形缓冲并精确返回时长，stop 抛错时安全吞掉；chime 自愈 closed 上下文并释放节点', () => {
  const m1 = sampleMelodies[0]
  const m1Alias: Melody = { ...m1, favorite: true, collectedAt: 9999 }
  const d1 = describeMelody(m1)
  const d2 = describeMelody(m1Alias)
  expect(d2).toBe(d1)

  const buf1 = renderMelody(m1)
  const buf2 = renderMelody(m1Alias)
  expect(buf2).toBe(buf1)
  expect(melodyDuration(m1)).toBeCloseTo(buf1.length / 22050, 6)

  // playMelody 在 source.stop() 抛 InvalidStateError 时不向外泄漏异常
  const disconnect = vi.fn()
  let melodyCtx: { state: string } | undefined
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running'
      destination = {}
      constructor() {
        melodyCtx = this
      }
      createBuffer() {
        return { copyToChannel: vi.fn() }
      }
      createBufferSource() {
        return {
          connect: vi.fn(),
          disconnect,
          start: vi.fn(),
          stop: vi.fn(() => {
            throw new DOMException('already stopped', 'InvalidStateError')
          }),
        }
      }
    },
  )
  const onEnd = vi.fn()
  const stop = playMelody(m1, onEnd)
  expect(() => stop()).not.toThrow()
  expect(onEnd).toHaveBeenCalledWith(false, false)
  expect(disconnect).toHaveBeenCalledOnce()
  // 标记测试 1 的模拟上下文已关闭，确保后续测试可重新挂载新的 AudioContext stub
  melodyCtx!.state = 'closed'

  // chime 在 AudioContext 变为 closed 后自动重建，且音符结束时主动断开 osc 与 gain
  let contexts = 0
  let currentCtx: { state: string } | undefined
  const oscDisconnect = vi.fn()
  const gainDisconnect = vi.fn()
  const onEndedCallbacks: (() => void)[] = []
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running'
      currentTime = 0
      destination = {}
      constructor() {
        contexts++
        currentCtx = this
      }
      createOscillator() {
        const node: {
          type: string
          frequency: { value: number }
          onended: (() => void) | null
          connect: () => { connect: () => void }
          disconnect: () => void
          start: () => void
          stop: () => void
        } = {
          type: 'sine',
          frequency: { value: 0 },
          onended: null,
          connect: () => ({ connect: () => {} }),
          disconnect: oscDisconnect,
          start: () => {},
          stop: () => {
            if (node.onended) onEndedCallbacks.push(node.onended)
          },
        }
        return node
      }
      createGain() {
        return {
          gain: {
            setValueAtTime: () => {},
            linearRampToValueAtTime: () => {},
            exponentialRampToValueAtTime: () => {},
          },
          connect: () => {},
          disconnect: gainDisconnect,
        }
      }
    },
  )

  chime('select')
  expect(contexts).toBe(1)
  expect(onEndedCallbacks).toHaveLength(1)
  onEndedCallbacks.pop()!()
  expect(oscDisconnect).toHaveBeenCalledTimes(1)
  expect(gainDisconnect).toHaveBeenCalledTimes(1)

  currentCtx!.state = 'closed'
  chime('select')
  expect(contexts).toBe(2)
})

it('MelodyDetails 显示时长、Melodies 提供重置筛选按钮且不破坏喜欢按钮顺序，QueuePlayer 展示旋律播放进度条', () => {
  const host = document.createElement('div')
  document.body.append(host)
  const root: Root = createRoot(host)
  const proto = HTMLDialogElement.prototype
  const origShow = proto.showModal
  const origClose = proto.close
  proto.showModal = vi.fn()
  proto.close = vi.fn()

  let sourceOnEnded: (() => void) | null = null
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running'
      destination = {}
      createBuffer() {
        return { copyToChannel: vi.fn() }
      }
      createBufferSource() {
        const node = {
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
          set onended(fn: (() => void) | null) {
            sourceOnEnded = fn
          },
          get onended() {
            return sourceOnEnded
          },
        }
        return node
      }
    },
  )

  try {
    // 1) MelodyDetails 时长展示
    act(() => root.render(<MelodyDetails melody={sampleMelodies[0]} onFavorite={vi.fn()} />))
    const expectedSec = melodyDuration(sampleMelodies[0]).toFixed(1) + ' 秒'
    expect(host.textContent).toContain('时长')
    expect(host.textContent).toContain(expectedSec)

    // 2) Melodies 重置筛选按钮（默认隐藏，筛选后出现在喜欢按钮之后）
    act(() => root.render(<Melodies melodies={sampleMelodies} onFavorite={vi.fn()} />))
    expect(host.querySelector('.mel-reset')).toBeNull()
    const firstBtn = host.querySelector<HTMLButtonElement>('.mel-tools > button')!
    expect(firstBtn.textContent).toContain('喜欢')
    act(() => firstBtn.click())
    expect(host.querySelectorAll('article')).toHaveLength(1)
    const resetBtn = host.querySelector<HTMLButtonElement>('.mel-reset')!
    expect(resetBtn).toBeTruthy()
    expect(host.querySelector('.mel-tools > button')).toBe(firstBtn)
    act(() => resetBtn.click())
    expect(host.querySelectorAll('article')).toHaveLength(2)
    expect(host.querySelector('.mel-reset')).toBeNull()

    // 3) QueuePlayer 旋律播放进度条（自然播完到 100%，停止归零）
    const tracks: Track[] = [
      {
        item: { seed: sampleMelodies[0].seed },
        melody: sampleMelodies[0],
        title: describeMelody(sampleMelodies[0]).title,
        subtitle: '测试旋律',
        collectedAt: sampleMelodies[0].collectedAt,
        favorite: sampleMelodies[0].favorite,
      },
    ]
    act(() => root.render(<QueuePlayer tracks={tracks} start={0} close={vi.fn()} />))
    const progress = host.querySelector('.queue-melody-progress')!
    expect(progress).toBeTruthy()
    const fill = progress.querySelector<HTMLElement>('.queue-progress-fill')!
    expect(fill.style.width).toBe('0%')

    act(() => {
      sourceOnEnded?.()
    })
    expect(fill.style.width).toBe('100%')
    expect(host.textContent).toContain('播放完毕')

    // 重播后再停止，进度归零
    const replayBtn = host.querySelector<HTMLButtonElement>('.queue-play')!
    act(() => replayBtn.click())
    act(() => replayBtn.click())
    expect(fill.style.width).toBe('0%')
    expect(host.textContent).toContain('已停止播放')
  } finally {
    act(() => root.unmount())
    proto.showModal = origShow
    proto.close = origClose
    host.remove()
  }
})

it('catalogLoader 在缓存响应损坏时自动调用 cache.delete 清理脏缓存并正常降级', async () => {
  const rosterFile = 'https://music.example/public/music-roster.json'
  const first = data.recordings[0]
  const tiny = { schemaVersion: 1, recordings: [first] }
  vi.stubEnv('VITE_ROSTER_URL', rosterFile)
  vi.stubGlobal('location', { href: 'https://music.example/player/' })

  const entries = new Map<string, Response>([[rosterFile, new Response('corrupted-not-json')]])
  const del = vi.fn(async (url: string) => entries.delete(url))
  vi.stubGlobal('caches', {
    open: vi.fn(async () => ({
      match: async (url: string) => entries.get(url)?.clone(),
      put: async (url: string, res: Response) => entries.set(url, res),
      delete: del,
    })),
  })
  vi.stubGlobal(
    'fetch',
    vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('remote offline'))
      .mockResolvedValueOnce(Response.json(tiny)),
  )

  const res = await loadCatalog(new AbortController().signal)
  expect(res.source).toBe('static')
  expect(res.catalog).toEqual([first])
  expect(del).toHaveBeenCalledWith(rosterFile)
  expect(entries.has(rosterFile)).toBe(false)
})

it('Sky 在 [data-modal-open="true"] 详情浮层上跳过鼠标视差，ChestFly3D 在 webglcontextlost 后平滑降级完成回调', () => {
  // 1) Sky modal guard
  const ctx2d = { setTransform: vi.fn(), fillRect: vi.fn() }
  vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLCanvasElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx2d as unknown as CanvasRenderingContext2D)
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  let skyRaf: FrameRequestCallback | undefined
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn((cb: FrameRequestCallback) => {
      skyRaf = cb
      return 1
    }),
  )
  vi.stubGlobal('cancelAnimationFrame', vi.fn())

  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    act(() =>
      root.render(
        <div>
          <Sky />
          <div data-modal-open="true">
            <button className="inside-detail">detail</button>
          </div>
        </div>,
      ),
    )
    const inside = host.querySelector<HTMLElement>('.inside-detail')!
    inside.dispatchEvent(
      Object.assign(new MouseEvent('pointermove', { bubbles: true, clientX: 500, clientY: 120 }), {
        pointerType: 'mouse',
      }),
    )
    expect(skyRaf).toBeUndefined()

    window.dispatchEvent(
      Object.assign(new MouseEvent('pointermove', { clientX: 500, clientY: 120 }), {
        pointerType: 'mouse',
      }),
    )
    expect(skyRaf).toBeDefined()
  } finally {
    act(() => root.unmount())
    host.remove()
  }

  // 2) ChestFly3D webglcontextlost graceful DOM fallback
  vi.useFakeTimers()
  const glCanvas = document.createElement('canvas')
  vi.spyOn(packMesh3d, 'acquirePackRenderer').mockReturnValue({
    canvas: glCanvas,
    renderer: {
      beginFrame: vi.fn(),
      drawPack: vi.fn(),
      syncArtwork: vi.fn(),
      isContextLost: () => false,
    } as unknown as packMesh3d.PackWebGLRenderer,
  })
  vi.spyOn(packMesh3d, 'releasePackRenderer').mockImplementation(() => {})

  const flyHost = document.createElement('div')
  document.body.append(flyHost)
  const flyRoot = createRoot(flyHost)
  const onLand = vi.fn()
  const onComplete = vi.fn()
  try {
    act(() =>
      flyRoot.render(
        <ChestFly3D
          job={{ id: 42, packs: ['basic', 'gold'], fromX: 300, fromY: 80 }}
          onPackLand={onLand}
          onComplete={onComplete}
        />,
      ),
    )
    expect(document.body.querySelector('.chest-fly-pack')).toBeNull()

    const lost = new Event('webglcontextlost', { cancelable: true })
    act(() => {
      glCanvas.dispatchEvent(lost)
    })
    expect(lost.defaultPrevented).toBe(true)
    expect(document.body.querySelectorAll('.chest-fly-pack')).toHaveLength(2)

    act(() => {
      vi.advanceTimersByTime(1200)
    })
    expect(onLand).toHaveBeenCalledTimes(1)
    expect(onComplete).toHaveBeenCalledTimes(1)
  } finally {
    act(() => flyRoot.unmount())
    flyHost.remove()
  }
})
