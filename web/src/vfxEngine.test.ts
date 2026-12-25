// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rarities } from './game'
import {
  clearRevealFx,
  RevealFx,
  RevealFxStage,
  setRevealAmbient,
  triggerRarityBurst,
  type RevealFxHandle,
} from './RevealFx'
import {
  clampVfxDpr,
  getRarityVfxPreset,
  getTrophyVfxPreset,
  RARITY_VFX_PRESETS,
  RevealVfxEngine,
  TROPHY_VFX_PRESETS,
  TrophyVfxScene,
  VFX_MAX_DPR,
} from './vfxEngine'

function makeMock2dContext() {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    drawImage: vi.fn(),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#fff',
    strokeStyle: '#fff',
    lineWidth: 1,
    lineCap: 'butt',
  } as unknown as CanvasRenderingContext2D
}

describe('vfxEngine — 统一体积光效引擎（4 档奖杯 + 9 档稀有度）', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('提供全部 4 档已获奖杯与未达成灰雾预设，且强度逐档递增', () => {
    const locked = getTrophyVfxPreset(4, false)
    const bronze = getTrophyVfxPreset(1, true)
    const silver = getTrophyVfxPreset(2, true)
    const gold = getTrophyVfxPreset(3, true)
    const prismatic = getTrophyVfxPreset(4, true)

    expect(Object.keys(TROPHY_VFX_PRESETS)).toEqual(['locked', 'bronze', 'silver', 'gold', 'prismatic'])
    expect(locked.key).toBe('locked')
    expect(locked.burstCount).toBe(0)
    expect(bronze.key).toBe('bronze')
    expect(silver.key).toBe('silver')
    expect(gold.key).toBe('gold')
    expect(prismatic.key).toBe('prismatic')
    expect(prismatic.iridescent).toBe(true)

    expect(locked.ambientCount).toBeLessThan(bronze.ambientCount)
    expect(bronze.ambientCount).toBeLessThan(silver.ambientCount)
    expect(silver.ambientCount).toBeLessThan(gold.ambientCount)
    expect(gold.ambientCount).toBeLessThan(prismatic.ambientCount)
    expect(bronze.burstCount).toBeLessThan(gold.burstCount)
    expect(gold.burstCount).toBeLessThan(prismatic.burstCount)
  })

  it('提供全部 9 档卡片稀有度预设（N → SEC），粒子量与光效层级单调递增', () => {
    let prevBurst = 0
    let prevIntensity = 0
    for (const rarity of rarities) {
      const preset = getRarityVfxPreset(rarity)
      expect(preset).toBe(RARITY_VFX_PRESETS[rarity])
      expect(preset.rarity).toBe(rarity)
      expect(preset.palette.length).toBeGreaterThanOrEqual(3)
      expect(preset.burstCount).toBeGreaterThan(prevBurst)
      expect(preset.intensity).toBeGreaterThan(prevIntensity)
      prevBurst = preset.burstCount
      prevIntensity = preset.intensity
    }

    expect(getRarityVfxPreset('R').style).toBe('gleam')
    expect(getRarityVfxPreset('SR').style).toBe('ribbon')
    expect(getRarityVfxPreset('SSR').style).toBe('halo')
    expect(getRarityVfxPreset('UR').constellation).toBe(true)
    expect(getRarityVfxPreset('SP').style).toBe('bloom')
    expect(getRarityVfxPreset('SSP').style).toBe('nebula')
    expect(getRarityVfxPreset('SEC').eclipse).toBe(true)
  })

  it('DPR 严格限制在 <= 2 以保障移动端与高分屏 60fps 性能', () => {
    expect(VFX_MAX_DPR).toBe(2)
    expect(clampVfxDpr(1)).toBe(1)
    expect(clampVfxDpr(1.5)).toBe(1.5)
    expect(clampVfxDpr(2)).toBe(2)
    expect(clampVfxDpr(3)).toBe(2)
    expect(clampVfxDpr(4)).toBe(2)
    expect(clampVfxDpr(0.5)).toBe(1)
  })

  it('TrophyVfxScene 渲染体积光幕背景与前景粒子，爆发随时间自然衰减归零', () => {
    const bgCtx = makeMock2dContext()
    const fgCtx = makeMock2dContext()
    const scene = new TrophyVfxScene(4, true, '#dfb8ff', 1)

    expect(scene.activeAmbientCount()).toBeGreaterThan(20)
    expect(scene.hasActiveBurst()).toBe(false)

    expect(scene.triggerBurst(0.5, 0.5, 1)).toBe(true)
    expect(scene.hasActiveBurst()).toBe(true)
    expect(scene.activeBurstCount()).toBe(TROPHY_VFX_PRESETS.prismatic.burstCount)

    scene.step(0.016, 0.016)
    scene.renderBackdrop(bgCtx, 512, 512, { yaw: 0.2, pitch: 0.05, pointerX: 0.1, pointerY: -0.1 }, 0.016, 2)
    scene.renderForeground(fgCtx, 512, 512, 0.016, 2)

    expect(bgCtx.clearRect).toHaveBeenCalledWith(0, 0, 512, 512)
    expect(fgCtx.clearRect).toHaveBeenCalledWith(0, 0, 512, 512)
    expect(bgCtx.save).toHaveBeenCalled()
    expect(fgCtx.save).toHaveBeenCalled()

    // 推进 2.2 秒后所有爆发粒子与脉冲归零，背景常驻光尘保持运行
    for (let i = 0; i < 60; i++) scene.step(0.04, 0.04 * (i + 1))
    expect(scene.hasActiveBurst()).toBe(false)
    expect(scene.activeBurstCount()).toBe(0)
    expect(scene.activeAmbientCount()).toBeGreaterThan(20)

    // 未达成奖杯不触发庆祝爆发
    scene.setProfile(3, false)
    expect(scene.triggerBurst(0.5, 0.5, 1)).toBe(false)
    expect(scene.hasActiveBurst()).toBe(false)
  })

  it('RevealVfxEngine 爆发完整生命周期并在空闲后自动停止 requestAnimationFrame', () => {
    const rafQueue: FrameRequestCallback[] = []
    let nextId = 1
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafQueue.push(cb)
      return nextId++
    })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())

    const ctx = makeMock2dContext()
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getContext').mockReturnValue(ctx)

    const engine = new RevealVfxEngine()
    engine.attach(canvas)
    engine.resize(800, 600, 3)

    // 3x DPR 被收敛到 2x（1600×1200）
    expect(canvas.width).toBe(1600)
    expect(canvas.height).toBe(1200)
    expect(engine.isRunning()).toBe(false)

    // 触发 SEC 黑金日蚀爆发
    expect(engine.triggerBurst('SEC', 0.5, 0.48, 160)).toBe(true)
    expect(engine.isRunning()).toBe(true)
    const afterBurst = engine.getStats()
    expect(afterBurst.burstParticles).toBe(RARITY_VFX_PRESETS.SEC.burstCount)
    expect(afterBurst.rings).toBe(RARITY_VFX_PRESETS.SEC.ringCount)
    expect(afterBurst.ribbons).toBe(RARITY_VFX_PRESETS.SEC.ribbonCount)

    // 逐步推进帧直至所有特效完成
    let t = performance.now()
    let guard = 0
    while (rafQueue.length > 0 && guard < 120) {
      t += 35
      const cb = rafQueue.shift()!
      cb(t)
      guard++
    }

    expect(guard).toBeGreaterThan(8)
    expect(guard).toBeLessThan(80)
    expect(engine.isRunning()).toBe(false)
    expect(engine.getStats().burstParticles).toBe(0)
    expect(engine.getStats().rings).toBe(0)
    expect(engine.getStats().ribbons).toBe(0)
    expect(ctx.clearRect).toHaveBeenCalled()

    engine.dispose()
  })

  it('连续高频爆发时合并重叠闪光并限制并发光环/丝带上限，杜绝纯白过曝堆叠并在 1.2s 内收束', () => {
    const rafQueue: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())

    const ctx = makeMock2dContext()
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getContext').mockReturnValue(ctx)

    const engine = new RevealVfxEngine()
    engine.attach(canvas)
    engine.resize(1280, 800, 2)

    // 模拟全部翻开 / 连续高阶翻卡：触发 8 次高阶爆发（包含重叠同位与网格不同位置）
    for (let i = 0; i < 4; i++) engine.triggerBurst('UR', 0.5, 0.46, 260)
    for (let i = 0; i < 4; i++) engine.triggerBurst('SEC', 0.2 + i * 0.2, 0.5, 220)

    const peak = engine.getStats()
    expect(peak.rings).toBeLessThanOrEqual(3)
    expect(peak.ribbons).toBeLessThanOrEqual(4)
    expect(peak.flashes).toBeLessThanOrEqual(3)
    expect(peak.burstParticles).toBeLessThanOrEqual(96)

    // 推进 1.25 秒模拟时间后所有爆发元素自然清空，RAF 停止
    let elapsed = 0
    while (elapsed < 1.25) {
      engine.step(0.04, elapsed)
      elapsed += 0.04
    }
    const after = engine.getStats()
    expect(after.burstParticles).toBe(0)
    expect(after.rings).toBe(0)
    expect(after.ribbons).toBe(0)
    expect(after.flashes).toBe(0)

    engine.dispose()
  })

  it('prefers-reduced-motion 下优雅跳过动画循环，不注册 RAF 且不抛错', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const rafSpy = vi.fn(() => 1)
    vi.stubGlobal('requestAnimationFrame', rafSpy)

    const ctx = makeMock2dContext()
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getContext').mockReturnValue(ctx)

    const engine = new RevealVfxEngine()
    engine.attach(canvas)
    expect(engine.triggerBurst('UR', 0.5, 0.5, 140)).toBe(false)
    engine.setAmbient('SEC', 0.5, 0.5, 140)
    expect(engine.isRunning()).toBe(false)
    expect(rafSpy).not.toHaveBeenCalled()
    expect(engine.getStats().burstParticles).toBe(0)
    expect(engine.getStats().ambientRarity).toBeNull()

    const trophyScene = new TrophyVfxScene(3, true)
    expect(trophyScene.triggerBurst(0.5, 0.5)).toBe(false)
    trophyScene.renderReducedStatic(ctx, 400, 400, 1)
    expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 400, 400)

    engine.dispose()
  })

  it('document.hidden 时暂停 RAF，恢复可见且仍有特效时平滑续播', () => {
    const rafQueue: FrameRequestCallback[] = []
    const cancelSpy = vi.fn()
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    vi.stubGlobal('cancelAnimationFrame', cancelSpy)

    const ctx = makeMock2dContext()
    const canvas = document.createElement('canvas')
    vi.spyOn(canvas, 'getContext').mockReturnValue(ctx)

    const engine = new RevealVfxEngine()
    engine.attach(canvas)
    engine.triggerBurst('SSR', 0.5, 0.5, 120)
    expect(engine.isRunning()).toBe(true)

    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(cancelSpy).toHaveBeenCalled()
    expect(engine.isRunning()).toBe(false)

    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(engine.isRunning()).toBe(true)

    engine.dispose()
  })
})

describe('RevealFxStage 与声明式 RevealFx 协同', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('挂载单个共享 Canvas 舞台，支持命令式 triggerRarityBurst、setRevealAmbient 与声明式 RevealFx', () => {
    const rafQueue: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(makeMock2dContext())

    const stageRef: { current: RevealFxHandle | null } = { current: null }

    act(() =>
      root.render(
        createElement(
          'div',
          null,
          createElement(RevealFxStage, { ref: stageRef }),
          createElement('div', { className: 'card-wrap' }, createElement(RevealFx, { rarity: 'UR' })),
        ),
      ),
    )

    // 整个揭示舞台仅使用一个共享 Canvas，不含旧版 SVG path 节点
    expect(host.querySelectorAll('canvas.reveal-fx-stage')).toHaveLength(1)
    expect(host.querySelectorAll('svg')).toHaveLength(0)
    expect(host.querySelector('.reveal-fx')?.getAttribute('data-grade')).toBe('UR')
    expect(host.querySelector('.reveal-fx')?.getAttribute('aria-hidden')).toBe('true')

    // 命令式 API 正常工作
    expect(triggerRarityBurst('SEC', 0.5, 0.45, 160)).toBe(true)
    expect(stageRef.current?.triggerBurst('SSR', { clientX: 200, clientY: 300 })).toBe(true)
    setRevealAmbient('SP', 0.5, 0.5)
    clearRevealFx()
    expect(rafQueue.length).toBeGreaterThan(0)
  })
})
