// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Recording } from './library'
import { update } from './session'
import { Topics } from './TopicBrowser'

const catalog: Recording[] = [1998, 1999, 1993, 1990, 2000, 1989].map((year, i) => ({
  artist: '组合' + (i < 2 ? 0 : i),
  songId: 'song-' + (i < 2 ? 0 : i),
  recordingId: 'r' + i,
  title: i < 2 ? '远方' : '新声' + i,
  album: '合辑' + i,
  version: i === 1 ? '现场版' : '录音室版',
  year,
  track: 1,
  themes: ['global'],
  region: i === 5 ? undefined : i === 2 ? '欧洲' : '北美',
  genre: i === 5 ? undefined : i === 3 ? '摇滚' : '流行',
}))

let host: HTMLDivElement
let root: ReturnType<typeof createRoot>
const show = vi.fn()
const target = vi.fn()
const acquired = (i: number) => ({ recordingId: 'r' + i, collectedAt: 1, favorite: false })
const control = (label: string) =>
  host.querySelector<HTMLSelectElement>('select[aria-label="' + label + '"]')!
const button = (text: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!
const open = () => host.querySelector<HTMLButtonElement>('.topic-panel .cta')!
const tracks = () => host.querySelectorAll<HTMLButtonElement>('.topic-tracks button')

function select(label: string, value: string) {
  const el = control(label)
  act(() => {
    el.value = value
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  update({ catalog, owned: [acquired(0)], busy: false })
  act(() => root.render(<Topics show={show} target={target} />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  update({ catalog: [], owned: null, busy: false })
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

it('三个条件取交集，进度按录音计算，只把实际选择的条件传给定向收集', () => {
  expect(open().disabled).toBe(true)
  expect(tracks()).toHaveLength(6)
  expect(host.textContent).toContain('5 首歌')
  select('流派', '流行')
  expect(open().textContent).toContain('3 张')
  act(() => open().click())
  expect(target).toHaveBeenCalledWith({ kind: 'topic', facets: { genre: '流行' } })
  select('年代', '1990')
  select('地区', '北美')
  expect(tracks()).toHaveLength(2)
  expect(host.textContent).toContain('1 首歌')
  expect(host.textContent).toContain('已收集 1 / 2 张录音')
  expect(open().textContent).toContain('1 张')
  act(() => button('未收集 1').click())
  expect(tracks()).toHaveLength(1)
  act(() => tracks()[0].click())
  expect(show).toHaveBeenCalledWith(catalog[1])
  act(() => open().click())
  expect(target).toHaveBeenLastCalledWith({
    kind: 'topic',
    facets: { genre: '流行', region: '北美', decade: 1990 },
  })
  act(() => update({ owned: [acquired(0), acquired(1)] }))
  expect(open().disabled).toBe(true)
  expect(open().textContent).toContain('已集齐')
  act(() => button('查看全部录音').click())
  expect(tracks()).toHaveLength(2)
})

it('条件随曲库联动，禁用零命中组合，清空选项或重置后恢复缺少标签的旧录音', () => {
  expect(Array.from(control('年代').options, (o) => o.value)).toEqual(['', '2000', '1990', '1980'])
  select('地区', '欧洲')
  const option = (label: string, value: string) =>
    Array.from(control(label).options).find((o) => o.value === value)!
  expect(option('流派', '摇滚').disabled).toBe(true)
  expect(option('流派', '流行').textContent).toContain('1')
  expect(option('年代', '2000').disabled).toBe(true)
  select('地区', '')
  expect(open().disabled).toBe(true)
  select('年代', '1980')
  expect(tracks()).toHaveLength(1)
  expect(tracks()[0].textContent).toContain('新声5')
  act(() => button('重置').click())
  expect(tracks()).toHaveLength(6)
  expect(open().disabled).toBe(true)
})

it('轮换推荐只选仍有缺卡的组合，操作忙时不允许重复开启', () => {
  act(() => update({ owned: [0, 1, 3].map(acquired) }))
  act(() => button('试试推荐').click())
  expect(control('地区').value).toBe('欧洲')
  expect(control('年代').value).toBe('1990')
  act(() => button('换个专题').click())
  expect(control('地区').value).toBe('北美')
  expect(control('年代').value).toBe('2000')
  act(() => update({ busy: true }))
  act(() => open().click())
  expect(target).not.toHaveBeenCalled()
  act(() => update({ busy: false, owned: catalog.map((_, i) => acquired(i)) }))
  expect(open().disabled).toBe(true)
  expect(button('换个专题')).toBeUndefined()
})

it('长清单分页跳转，改变任意条件均回到第一页', () => {
  act(() =>
    update({
      catalog: Array.from({ length: 33 }, (_, i) => ({
        ...catalog[0],
        title: '音轨' + i,
        recordingId: 'r' + i,
      })),
    }),
  )
  expect(tracks()).toHaveLength(16)
  act(() => button('下一页').click())
  expect(tracks()[0].textContent).toContain('音轨16')
  select('跳转至专题页', '3')
  expect(tracks()).toHaveLength(1)
  expect(button('下一页').disabled).toBe(true)
  select('流派', '流行')
  expect(tracks()[0].textContent).toContain('音轨0')
  expect(button('上一页').disabled).toBe(true)
})

it('视觉 Bento 分类卡片展示实时收集进度，点选流派或地区即联动筛选并呈现中文音乐导赏横幅', () => {
  const genreCards = [...host.querySelectorAll<HTMLButtonElement>('.topic-bento-card[data-dim="genre"]')]
  const regionCards = [...host.querySelectorAll<HTMLButtonElement>('.topic-bento-card[data-dim="region"]')]
  expect(genreCards.length).toBeGreaterThanOrEqual(2)
  expect(regionCards.length).toBeGreaterThanOrEqual(2)
  expect(host.querySelector('.topic-editorial-card')).toBeNull()

  const popCard = genreCards.find((c) => c.textContent?.includes('流行'))!
  expect(popCard.textContent).toContain('已收 1 / 4')
  act(() => popCard.click())
  expect(control('流派').value).toBe('流行')
  expect(popCard.getAttribute('aria-pressed')).toBe('true')
  expect(host.querySelectorAll('.topic-editorial-card')).toHaveLength(1)
  expect(host.querySelector('.topic-editorial-card')?.textContent).toContain('流行')

  const naCard = regionCards.find((c) => c.textContent?.includes('北美'))!
  act(() => naCard.click())
  expect(control('地区').value).toBe('北美')
  expect(host.querySelectorAll('.topic-editorial-card')).toHaveLength(2)

  // 再次点击同一 Bento 卡取消选中该维度
  act(() => popCard.click())
  expect(control('流派').value).toBe('')
  expect(host.querySelectorAll('.topic-editorial-card')).toHaveLength(1)
})
