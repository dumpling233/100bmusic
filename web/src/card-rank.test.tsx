// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { Card, CardBack } from './Card'
import { MelodyCard } from './Melodies'
import type { Recording } from './library'

const record: Recording = {
  songId: 'test',
  recordingId: 'test-live',
  title: '晚风',
  artist: '实验室乐队与交响乐团联合演奏',
  album: '巡演',
  track: 1,
  year: 2026,
  themes: ['mandarin'],
  version: '现场版',
}

it.each(['N', 'R', 'SR', 'SSR', 'UR'] as const)('%s 录音与旋律使用相同的等级徽标，保留卡面信息', (rarity) => {
  const melody = { id: 7, seed: 15, favorite: false, collectedAt: 1, rarity }
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(
    <>
      <Card record={record} rarity={rarity} />
      <MelodyCard melody={melody} />
    </>,
  )
  const badges = host.querySelectorAll('[data-grade="' + rarity + '"] .card-rank')
  expect(Array.from(badges, (b) => b.textContent)).toEqual([rarity, rarity])
  expect(host.querySelector('.card-text')?.textContent).toContain(record.artist)
  expect(host.querySelector('.mel-code')?.textContent).toContain('#00007')
  expect(host.querySelectorAll('.card-laminate[aria-hidden="true"]')).toHaveLength(2)
})

it('卡背、未获得的录音和未评级的旧卡不显示稀有度', () => {
  const html = renderToStaticMarkup(
    <>
      <CardBack index={0} />
      <Card record={record} locked rarity="UR" />
      <Card record={record} />
    </>,
  )
  expect(html).not.toContain('data-grade')
  expect(html).not.toContain('card-rank')
})

it('已翻开卡片、未翻卡背、图鉴与详情场景统一跟随鼠标，隐藏卡面、触屏与减少动态效果不启用，离开和取消时复位', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const motion = vi.fn().mockReturnValue({ matches: true })
  vi.stubGlobal('matchMedia', motion)
  const host = document.createElement('div')
  const root = createRoot(host)
  const move = (card: HTMLElement, pointerType = 'mouse') =>
    card.dispatchEvent(
      Object.assign(new MouseEvent('pointermove', { bubbles: true, clientX: 170, clientY: 95 }), {
        pointerType,
      }),
    )
  try {
    act(() =>
      root.render(
        <>
          <div className="face" aria-hidden={false}>
            <MelodyCard melody={{ id: 7, seed: 15, rarity: 'N', favorite: false, collectedAt: 1 }} />
          </div>
          <div className="detail-card">
            <Card record={record} rarity="SR" />
          </div>
          <div className="face" aria-hidden={true}>
            <Card record={record} rarity="SSR" />
          </div>
          <div className="catalog-item">
            <Card record={record} rarity="UR" />
          </div>
          <button className="back" type="button">
            <CardBack index={0} />
          </button>
        </>,
      ),
    )
    const [melody, detail, hidden, gallery] = host.querySelectorAll<HTMLElement>('[data-grade]')
    const back = host.querySelector<HTMLElement>('.card-back')!
    for (const card of [melody, detail, hidden, gallery, back]) {
      card.parentElement!.getBoundingClientRect = () => new DOMRect(20, 20, 200, 300)
      move(card, 'touch')
      expect(card.hasAttribute('data-inspecting')).toBe(false)
      move(card)
    }
    expect(hidden.hasAttribute('data-inspecting')).toBe(false)
    for (const card of [melody, detail, gallery, back]) {
      expect(card.hasAttribute('data-inspecting')).toBe(true)
      expect(Number(card.style.getPropertyValue('--light-x'))).toBe(0.75)
      expect(Number(card.style.getPropertyValue('--light-y'))).toBe(0.25)
      card.dispatchEvent(new Event(card === melody ? 'pointerout' : 'pointercancel', { bubbles: true }))
      expect(card.hasAttribute('data-inspecting')).toBe(false)
      expect(card.style.getPropertyValue('--light-x')).toBe('')
    }
    motion.mockReturnValue({ matches: false })
    move(detail)
    expect(detail.hasAttribute('data-inspecting')).toBe(false)
    expect(motion).toHaveBeenCalledWith(expect.stringContaining('prefers-reduced-motion: no-preference'))

    // 翻卡区 .face-content 支持桌面悬停倾斜，但拖拽中或非聚焦扇形侧卡不触发倾斜抖动
    motion.mockReturnValue({ matches: true })
    act(() =>
      root.render(
        <>
          <div className="dealt-slot" data-fan-rel="0">
            <div className="face" aria-hidden={false}>
              <button className="face-content" type="button">
                <Card record={record} rarity="SSR" />
              </button>
            </div>
          </div>
          <div className="dealt-slot" data-fan-rel="1">
            <div className="face" aria-hidden={false}>
              <button className="face-content" type="button">
                <Card record={record} rarity="UR" />
              </button>
            </div>
          </div>
          <div className="dealt-slot" data-fan-rel="0" data-dragging="true">
            <div className="face" aria-hidden={false}>
              <button className="face-content" type="button">
                <Card record={record} rarity="SEC" />
              </button>
            </div>
          </div>
        </>,
      ),
    )
    const [activeCard, sideCard, draggedCard] = host.querySelectorAll<HTMLElement>('[data-grade]')
    for (const card of [activeCard, sideCard, draggedCard]) {
      card.parentElement!.getBoundingClientRect = () => new DOMRect(20, 20, 200, 300)
      move(card)
    }
    expect(activeCard.hasAttribute('data-inspecting')).toBe(true)
    expect(sideCard.hasAttribute('data-inspecting')).toBe(false)
    expect(draggedCard.hasAttribute('data-inspecting')).toBe(false)
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
