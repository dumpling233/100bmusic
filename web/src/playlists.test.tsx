// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import data from '../public/catalog.json'
import { parseCatalog, addPlaylistItems, deletePlaylist, removePlaylistItem } from './library'
import { useSession, update } from './session'
import { filterTracks, libraryTracks, shuffleTracks } from './tracks'
import { Playlists } from './Playlists'
import { itemKey } from './playlist'

vi.mock('./library', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./library')>()),
  addPlaylistItems: vi.fn(async () => {}),
  deletePlaylist: vi.fn(async () => {}),
  removePlaylistItem: vi.fn(async () => {}),
}))
const catalog = parseCatalog(data)
const studio = { recordingId: 'jay-sunny-day-studio' }
const live = { recordingId: 'jay-sunny-day-live-2004' }
const melody = { seed: 12 }
const list = { name: '通勤', id: 'a'.repeat(32), createdAt: 10, items: [studio] }
const owned = [
  { ...studio, collectedAt: 2, favorite: false },
  { ...live, collectedAt: 1, favorite: true },
]
const melodies = [{ id: 7, ...melody, collectedAt: 3, favorite: true, rarity: 'N' as const }]
const host = document.createElement('div')
const proto = HTMLDialogElement.prototype
const original = { showModal: proto.showModal, close: proto.close }
let root: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  proto.showModal = vi.fn()
  proto.close = vi.fn()
  document.body.append(host)
  root = createRoot(host)
  update({ catalog, owned, melodies, playlists: [list] })
  act(() => root.render(<Playlists />))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  Object.assign(proto, original)
  update(useSession.getInitialState())
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})
const btn = (s: string, scope: ParentNode = host) =>
  Array.from(scope.querySelectorAll('button')).find(
    (b) => b.textContent?.includes(s) || b.getAttribute('aria-label') === s,
  )!
function click(s: string, scope?: ParentNode) {
  act(() => btn(s, scope).click())
}
const rows = () => Array.from(host.querySelectorAll('.mix-track')).map((r) => r.textContent)

it('按 ID 直达同名歌单，之后手动切换或普通重入时不再套用跳转目标', () => {
  const target = { ...list, id: 'b'.repeat(32), items: [melody] }
  act(() => {
    update({ playlists: [list, target] })
    root.render(<Playlists key="jump" initialId={target.id} />)
  })
  expect(rows()).toHaveLength(1)
  expect(rows()[0]).toContain('#00007')
  click('我的喜欢')
  act(() => update({ playlists: [target, list] }))
  expect(rows()).toHaveLength(2)
  act(() => root.render(<Playlists />))
  expect(host.querySelector('.mix-heading h2')?.textContent).toBe('全部收藏')
})

it('同一页面响应歌单直达与再次直达，手动切歌单不会被存档更新打断', () => {
  const target = { ...list, id: 'b'.repeat(32), items: [melody] }
  const jump = (initialId: string, initialSeq: number) => act(() => root.render(
    <Playlists initialId={initialId} initialSeq={initialSeq} returnAction={<button>返回图鉴</button>} />,
  ))
  const scroll = vi.fn()
  const original = HTMLElement.prototype.scrollIntoView
  HTMLElement.prototype.scrollIntoView = scroll
  try {
    act(() => update({ playlists: [list, target] }))
    jump(list.id, 1)
    expect(rows()[0]).toContain('晴天')
    expect(scroll.mock.instances.at(-1)).toBe(host.querySelector('.mix-title-block'))
    expect(host.querySelector('.mix-title-block')?.textContent).toContain('返回图鉴')
    jump(target.id, 1)
    expect(rows()[0]).toContain('#00007')
    click('我的喜欢')
    act(() => update({ playlists: [target, list] }))
    jump(target.id, 1)
    expect(rows()).toHaveLength(2)
    jump(target.id, 2)
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toContain('#00007')
    click('整理')
    jump(target.id, 3)
    expect(btn('整理').getAttribute('aria-pressed')).toBe('false')
  } finally {
    HTMLElement.prototype.scrollIntoView = original
  }
})

it('整理模式集中管理改名、删除和移出，退出后保留试听与详情入口', async () => {
  act(() => root.render(<Playlists show={vi.fn()} />))
  click('通勤')
  expect(btn('删除歌单')).toBeUndefined()
  expect(host.querySelector('.mix-row-tools')).toBeNull()
  expect(host.querySelector('.mix-info-btn')).toBeTruthy()
  click('整理')
  expect(btn('重命名歌单')).toBeTruthy()
  expect(btn('删除歌单')).toBeTruthy()
  expect(host.querySelector('.mix-info-btn')).toBeNull()
  await act(async () => btn('移出').click())
  expect(removePlaylistItem).toHaveBeenCalledExactlyOnceWith(list.id, studio)
  click('完成')
  expect(host.querySelector('.mix-row-tools')).toBeNull()
  expect(host.querySelector('.mix-info-btn')).toBeTruthy()
  expect(btn('顺序试听').disabled).toBe(false)
})

it('空歌单直达添加曲目，全部已加入后隐藏无效入口', async () => {
  act(() => update({ playlists: [{ ...list, items: [] }] }))
  click('通勤')
  expect(btn('顺序试听')).toBeUndefined()
  expect(btn('随机试听')).toBeUndefined()
  click('添加曲目', host.querySelector('.mix-empty-wrap')!)
  const dialog = host.querySelector('dialog')!
  click('全选本页', dialog)
  await act(async () => btn('添加所选 · 3 首', dialog).click())
  expect(host.querySelector('.mix-added')?.textContent).toContain('已添加')
  act(() => update({ playlists: [{ ...list, items: [melody, studio, live] }] }))
  expect(rows()).toHaveLength(3)
  expect(btn('添加曲目')).toBeUndefined()
})

it('喜欢列表为空时可直接返回全部收藏', () => {
  act(() => update({ owned: [owned[0]], melodies: [] }))
  click('我的喜欢')
  click('查看全部收藏')
  expect(host.querySelector('.mix-heading h2')?.textContent).toBe('全部收藏')
  expect(rows()[0]).toContain('晴天')
})

it('按收藏时间生成队列，跨字段搜索，随机顺序保留稳定身份且不改原数组', () => {
  const { tracks } = libraryTracks(catalog, owned, melodies)
  const keys = tracks.map((t) => itemKey(t.item))
  expect(keys).toEqual([melody, studio, live].map(itemKey))
  expect(filterTracks(tracks, '  周杰伦   晴天  ', '喜欢').map((t) => t.item)).toEqual([live])
  expect(filterTracks(tracks, '#00007', '原创旋律').map((t) => t.item)).toEqual([melody])
  expect(
    shuffleTracks(tracks)
      .map((t) => itemKey(t.item))
      .sort(),
  ).toEqual([...keys].sort())
  expect(tracks.map((t) => itemKey(t.item))).toEqual(keys)
})
it('我的喜欢随收藏变化，录音过滤后的试听队列不多播也不提前联网', () => {
  click('我的喜欢')
  expect(rows()).toHaveLength(2)
  click('真实录音')
  expect(rows()).toHaveLength(1)
  expect(host.querySelector('iframe')).toBeNull()
  click('顺序试听')
  expect(host.querySelector('iframe')?.src).toContain('535913714')
  expect(btn('下一首').disabled).toBe(true)
  click('关闭')
  expect(host.querySelector('iframe')).toBeNull()
  act(() => update({ owned: [owned[0]] }))
  expect(rows()).toHaveLength(0)
})
it('批量添加排除已有条目，跨分类按勾选顺序提交，保留同歌不同版本', async () => {
  click('通勤')
  click('添加曲目')
  const dialog = host.querySelector('dialog')!
  expect(dialog.querySelectorAll('.pick-track')).toHaveLength(2)
  click('真实录音', dialog)
  click('晴天', dialog)
  click('原创旋律', dialog)
  click('#00007', dialog)
  await act(async () => btn('添加所选 · 2 首', dialog).click())
  expect(addPlaylistItems).toHaveBeenCalledWith(list.id, [live, melody])
  expect(host.querySelector('dialog')).toBeNull()
})
it('在另一个页面移除曲库条目后仍可清理失效引用，取消删除歌单不改收藏', () => {
  click('通勤')
  act(() => update({ catalog: catalog.filter((r) => r.recordingId !== studio.recordingId) }))
  expect(host.querySelector('.mix-missing')?.textContent).toContain(studio.recordingId)
  expect(btn('顺序试听')).toBeUndefined()
  expect(btn('移出歌单')).toBeUndefined()
  click('整理')
  expect(btn('移出歌单')).toBeTruthy()
  click('删除歌单')
  expect(deletePlaylist).not.toHaveBeenCalled()
  click('关闭')
  expect(deletePlaylist).not.toHaveBeenCalled()
  expect(useSession.getState().owned).toEqual(owned)
})
