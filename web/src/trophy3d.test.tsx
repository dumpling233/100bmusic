// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newGame } from './game'
import { update, useSession } from './session'
import { trophies } from './trophies'
import { Trophy3D } from './Trophy3D'
import { TrophyArt } from './TrophyArt'
import * as trophyMesh3d from './trophyMesh3d'
import { TrophyPage } from './TrophyPage'

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  update({ ...useSession.getInitialState(), game: newGame(), owned: [], sound: false })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('TrophyArt 使用实体 3D 雕塑 WebP 贴图与金属档位样式，彻底移除旧版几何矢量 SVG', () => {
  const gold = trophies.find((t) => t.tier === 3)!
  const prismatic = trophies.find((t) => t.tier === 4)!
  act(() => root.render(<TrophyArt item={gold} won large />))
  expect(host.querySelector('svg')).toBeNull()
  const img = host.querySelector<HTMLImageElement>('img.trophy-art-img')!
  expect(img).toBeTruthy()
  expect(img.getAttribute('src')).toContain('trophies/trophy-')
  expect(host.querySelector('.trophy-art')?.classList.contains('tier-3')).toBe(true)
  expect(host.querySelector('.trophy-art')?.classList.contains('is-won')).toBe(true)
  expect(host.querySelectorAll('.trophy-art-gems i')).toHaveLength(3)
  expect(host.querySelectorAll('.trophy-art-orbit')).toHaveLength(1)

  act(() => root.render(<TrophyArt item={prismatic} won={false} />))
  expect(host.querySelector('.trophy-art')?.classList.contains('is-locked')).toBe(true)
  expect(host.querySelectorAll('.trophy-art-orbit')).toHaveLength(0)
  expect(host.querySelectorAll('.trophy-art-gems i')).toHaveLength(4)
})

it('TrophyPage 展示四档金属统计条、聚焦 3D 展台与 64 枚壁龛卡片悬停倾斜交互', () => {
  const game = newGame()
  game.trophies = ['warmup', 'obsidian']
  update({ game })
  vi.stubGlobal('matchMedia', () => ({ matches: true }))

  act(() => root.render(<TrophyPage />))
  const tierStats = host.querySelectorAll('.trophy-tier-stat')
  expect(tierStats).toHaveLength(4)
  const totalCount = Array.from(tierStats).reduce(
    (sum, el) => sum + Number(el.querySelector('b')?.textContent?.split('/')[1] ?? 0),
    0,
  )
  expect(totalCount).toBe(trophies.length)
  expect(tierStats[0].textContent).toContain('青铜')
  expect(tierStats[3].textContent).toContain('虹彩')

  // 聚焦展台挂载 Trophy3D（减少动态模式下优雅降级为实体 3D 贴图）
  const focus = host.querySelector('.trophy-focus')!
  expect(focus.querySelector('.trophy3d')).toBeTruthy()
  expect(focus.textContent).toContain('3D 全景检视')

  // 壁龛支持鼠标指针倾斜 CSS 变量并在离开时复位
  const piece = host.querySelector<HTMLButtonElement>('.trophy-piece')!
  vi.spyOn(piece, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 100,
    height: 160,
    right: 100,
    bottom: 160,
    x: 0,
    y: 0,
    toJSON: () => {},
  })
  piece.dispatchEvent(
    Object.assign(new MouseEvent('pointermove', { bubbles: true, clientX: 80, clientY: 40 }), {
      pointerType: 'mouse',
    }),
  )
  expect(piece.style.getPropertyValue('--ry')).not.toBe('')
  act(() => {
    piece.dispatchEvent(new MouseEvent('pointerout', { bubbles: true }))
  })
  expect(piece.style.getPropertyValue('--ry')).toBe('')
})

it('Trophy3D 首帧直接渲染无限制 360° 拖拽交互，webglcontextlost 平滑降级且卸载释放池槽', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const rafQueue: FrameRequestCallback[] = []
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    rafQueue.push(cb)
    return rafQueue.length
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const glCanvas = document.createElement('canvas')
  const beginFrame = vi.fn()
  const drawTrophy = vi.fn()
  const acquireSpy = vi.spyOn(trophyMesh3d, 'acquireTrophyRenderer').mockReturnValue({
    canvas: glCanvas,
    renderer: {
      beginFrame,
      drawTrophy,
      renderTrophySnapshot: vi.fn(),
      isContextLost: () => false,
    } as unknown as trophyMesh3d.TrophyWebGLRenderer,
  })
  const releaseSpy = vi.spyOn(trophyMesh3d, 'releaseTrophyRenderer').mockImplementation(() => {})
  const onInteract = vi.fn()

  act(() =>
    root.render(
      <Trophy3D item={trophies[0]} won slot="trophy-stage" interactive onInteract={onInteract} />,
    ),
  )
  expect(acquireSpy).toHaveBeenCalledWith('trophy-stage', 'trophy3d-gl')
  const wrapper = host.querySelector<HTMLElement>('.trophy3d')!
  expect(wrapper.dataset.gl).toBe('ready')

  // Frame 0 renders real 3D geometry immediately with zero image wait
  const t0 = performance.now()
  act(() => rafQueue.shift()!(t0))
  expect(drawTrophy).toHaveBeenCalledTimes(1)

  // Drag continuously across > 240 deg (unrestricted 360° turntable)
  act(() => {
    wrapper.dispatchEvent(
      Object.assign(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 100, clientY: 100 }), {
        isPrimary: true,
        pointerId: 1,
      }),
    )
  })
  expect(onInteract).toHaveBeenCalledOnce()
  expect(wrapper.classList.contains('is-dragging')).toBe(true)

  act(() => {
    wrapper.dispatchEvent(
      Object.assign(new MouseEvent('pointermove', { bubbles: true, clientX: 360, clientY: 140 }), {
        isPrimary: true,
        pointerId: 1,
      }),
    )
  })
  // Advance several frames during drag to verify live 3D rotation changes model matrix
  for (let i = 1; i <= 4; i++) {
    act(() => rafQueue.shift()!(t0 + i * 20))
  }
  const latestModel = (drawTrophy.mock.calls.at(-1)![0] as { model: Float32Array }).model
  // m[0] = cos(yaw)*cos(roll) shifts far from 1.0 as sculpture rotates freely in 3D
  expect(latestModel[0]).toBeLessThan(0.6)

  act(() => {
    wrapper.dispatchEvent(
      Object.assign(new MouseEvent('pointerup', { bubbles: true, clientX: 360, clientY: 140 }), {
        isPrimary: true,
        pointerId: 1,
      }),
    )
  })
  expect(wrapper.classList.contains('is-dragging')).toBe(false)

  // WebGL 上下文丢失时阻止默认并无缝降级为 fallback 静态 3D 雕塑图
  const lost = new Event('webglcontextlost', { cancelable: true })
  act(() => {
    glCanvas.dispatchEvent(lost)
  })
  expect(lost.defaultPrevented).toBe(true)
  expect(wrapper.dataset.gl).toBe('fallback')

  act(() => root.unmount())
  expect(releaseSpy).toHaveBeenCalledWith('trophy-stage')
})

it('Trophy3D 按布局尺寸与最高 3x DPR 计算 WebGL 缓冲，免疫 WAAPI 进场 scale 缩放模糊并保持 1:1 透视对齐', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const rafQueue: FrameRequestCallback[] = []
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    rafQueue.push(cb)
    return rafQueue.length
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(3)

  const glCanvas = document.createElement('canvas')
  const beginFrame = vi.fn()
  const drawTrophy = vi.fn()
  vi.spyOn(trophyMesh3d, 'acquireTrophyRenderer').mockReturnValue({
    canvas: glCanvas,
    renderer: {
      beginFrame,
      drawTrophy,
      renderTrophySnapshot: vi.fn(),
      isContextLost: () => false,
    } as unknown as trophyMesh3d.TrophyWebGLRenderer,
  })
  vi.spyOn(trophyMesh3d, 'releaseTrophyRenderer').mockImplementation(() => {})

  act(() => root.render(<Trophy3D item={trophies[0]} won slot="trophy-stage" interactive />))

  const wrapper = host.querySelector<HTMLElement>('.trophy3d')!
  const glHost = host.querySelector<HTMLElement>('.trophy3d-gl-host')!
  const bgFx = host.querySelector<HTMLCanvasElement>('.trophy3d-backdrop')!
  const fgFx = host.querySelector<HTMLCanvasElement>('.trophy3d-fx')!
  expect(bgFx).toBeTruthy()
  expect(fgFx).toBeTruthy()

  // Mock real CSS layout size (200px wrapper, 248px glHost = 1.24x bleed) while getBoundingClientRect()
  // is shrunk to 0.35x by AwardStage's WAAPI enter animation
  Object.defineProperty(wrapper, 'clientWidth', { configurable: true, get: () => 200 })
  Object.defineProperty(wrapper, 'clientHeight', { configurable: true, get: () => 200 })
  Object.defineProperty(glHost, 'clientWidth', { configurable: true, get: () => 248 })
  Object.defineProperty(glHost, 'clientHeight', { configurable: true, get: () => 248 })
  vi.spyOn(glHost, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 86.8,
    height: 86.8,
    right: 86.8,
    bottom: 86.8,
    x: 0,
    y: 0,
    toJSON: () => {},
  })

  // Trigger a single render tick — render() re-reads clientWidth/clientHeight & 3x DPR
  const tick = rafQueue.shift()!
  act(() => tick(performance.now()))

  // 248px * 3x DPR = 744px (NOT 86.8 * 2 = 174px!)
  expect(beginFrame).toHaveBeenCalledWith(744, 744)
  expect(drawTrophy).toHaveBeenCalledTimes(1)

  // Verify 1:1 subpixel projection lock against 1.0x baked shelf thumbnail at real 3D front depth z = +0.30
  const call = drawTrophy.mock.calls[0][0] as { proj: Float32Array; model: Float32Array }
  const bakeProj = trophyMesh3d.trophyProjectionMatrix(1, 1)
  const bakeModel = trophyMesh3d.trophyModelMatrix()
  const ptLive = trophyMesh3d.projectLocalPoint(0.32, 0.42, 0.3, call.proj, call.model)
  const ptBake = trophyMesh3d.projectLocalPoint(0.32, 0.42, 0.3, bakeProj, bakeModel)
  expect(ptLive.ndcX).toBeCloseTo(ptBake.ndcX / 1.24, 2)
  expect(ptLive.ndcY).toBeCloseTo(ptBake.ndcY / 1.24, 2)

  // Verify DPR is capped cleanly at 3 even on 4x screens
  vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(4)
  const tick2 = rafQueue.shift()!
  act(() => tick2(performance.now() + 16))
  expect(beginFrame).toHaveBeenLastCalledWith(744, 744)
})

it('列表中已达成奖杯共用单个 trophy-shelf WebGL 实例实时 3D 晃动，未达成保持静态', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const rafQueue: FrameRequestCallback[] = []
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    rafQueue.push(cb)
    return rafQueue.length
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.stubGlobal('IntersectionObserver', undefined)

  const clearRect = vi.fn()
  const drawImage = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((type) => {
    if (type === '2d') {
      return { clearRect, drawImage } as unknown as CanvasRenderingContext2D
    }
    return null
  })

  const shelfCanvas = document.createElement('canvas')
  const focusCanvas = document.createElement('canvas')
  const shelfDraw = vi.fn()
  const focusDraw = vi.fn()
  const acquireSpy = vi
    .spyOn(trophyMesh3d, 'acquireTrophyRenderer')
    .mockImplementation((slot: trophyMesh3d.TrophyPoolSlot) => {
      if (slot === 'trophy-shelf') {
        return {
          canvas: shelfCanvas,
          renderer: {
            beginFrame: vi.fn(),
            drawTrophy: shelfDraw,
            renderTrophySnapshot: vi.fn(),
            isContextLost: () => false,
          } as unknown as trophyMesh3d.TrophyWebGLRenderer,
        }
      }
      return {
        canvas: focusCanvas,
        renderer: {
          beginFrame: vi.fn(),
          drawTrophy: focusDraw,
          renderTrophySnapshot: vi.fn(),
          isContextLost: () => false,
        } as unknown as trophyMesh3d.TrophyWebGLRenderer,
      }
    })
  const releaseSpy = vi.spyOn(trophyMesh3d, 'releaseTrophyRenderer').mockImplementation(() => {})

  const game = newGame()
  game.trophies = ['warmup', 'ten', 'obsidian']
  update({ game })

  act(() => root.render(<TrophyPage />))

  // 仅已达成的 3 枚挂载 .trophy-shelf-live，未达成保持静态 TrophyArt
  const liveNodes = host.querySelectorAll<HTMLElement>('.trophy-list .trophy-shelf-live')
  expect(liveNodes).toHaveLength(3)
  expect(host.querySelectorAll('.trophy-list .trophy-piece:not(.won) .trophy-shelf-live')).toHaveLength(0)

  // 共用同一个 'trophy-shelf' WebGL 池槽，不随已达成数量创建多个 WebGL 上下文
  const shelfCalls = acquireSpy.mock.calls.filter(([slot]) => slot === 'trophy-shelf')
  expect(shelfCalls).toHaveLength(1)

  // 推进一帧，3 枚已达成奖杯全部绘制并切换 data-gl="ready"
  const pending = rafQueue.splice(0, rafQueue.length)
  const now = performance.now()
  act(() => {
    for (const cb of pending) cb(now)
  })
  expect(shelfDraw).toHaveBeenCalledTimes(3)
  expect(drawImage).toHaveBeenCalledTimes(3)
  for (const node of liveNodes) {
    expect(node.dataset.gl).toBe('ready')
  }

  // 每枚奖杯相位错落（非机械同步）且在共享时钟下平滑摆动
  const p0 = trophyMesh3d.trophyPhaseOffset('warmup')
  const p1 = trophyMesh3d.trophyPhaseOffset('ten')
  expect(p0).not.toBe(p1)
  const yaws = [0, 1.8, 3.6, 5.4].map((t) => trophyMesh3d.trophyIdlePose(t, p0).yaw)
  expect(Math.max(...yaws) - Math.min(...yaws)).toBeGreaterThan(0.35)

  act(() => root.unmount())
  expect(releaseSpy).toHaveBeenCalledWith('trophy-shelf')
})
