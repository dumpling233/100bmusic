// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { addPlaylistItems, createPlaylist, removePlaylistItem } from './library'
import { BatchPlaylistDialog } from './PlaylistActions'
import { update, useSession } from './session'

vi.mock('./library', async (original) => ({
  ...(await original<typeof import('./library')>()),
  addPlaylistItems: vi.fn(async () => {}),
  createPlaylist: vi.fn(async () => 'new-id'),
  removePlaylistItem: vi.fn(),
}))

const studio = { recordingId: 'sunny-day-studio' }
const live = { recordingId: 'sunny-day-live' }
const melody = { seed: 0 }
const items = [studio, melody, live]
const list = { id: 'p1', name: '夜跑', createdAt: 1, items: [melody] }
const saved = vi.fn()
const close = vi.fn()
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
  act(() => root.render(
    <BatchPlaylistDialog items={items} title="本批全部 · 3 首" close={close} saved={saved} />,
  ))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  Object.assign(proto, original)
  update(useSession.getInitialState())
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

const destination = () => host.querySelector<HTMLButtonElement>('.mix-destinations button')!

function search(value: string) {
  const input = host.querySelector<HTMLInputElement>('[aria-label="搜索或新建歌单"]')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  return input
}

const five = ['夜跑', '通勤', 'City Pop', '放松', '旅行'].map((name, i) => ({ ...list, name, id: 'mix-' + i }))

it('超过四个目标时共用搜索输入框，规范化匹配后按 ID 追加，清空恢复焦点', async () => {
  act(() => update({ playlists: five.slice(0, 4) }))
  expect(host.querySelector('.mix-add form')).not.toBeNull()
  act(() => update({ playlists: five }))
  const input = search(' ｃｉｔｙ ')
  expect(destination().textContent).toContain('City Pop')
  expect(host.querySelectorAll('.mix-destinations button')).toHaveLength(1)
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="清空歌单搜索"]')!.click())
  expect(document.activeElement).toBe(input)
  expect(host.querySelectorAll('.mix-destinations button')).toHaveLength(5)
  search('旅行')
  await act(async () => destination().click())
  expect(addPlaylistItems).toHaveBeenCalledExactlyOnceWith('mix-4', items)
})

it('检索无结果时直接使用输入的名称新建，按回车或目的歌单减少不误提交', async () => {
  act(() => update({ playlists: five }))
  const input = search(' 测试名 ')
  act(() => {
    update({ playlists: five.slice(0, 3) })
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  })
  expect(host.querySelector('[role="status"]')?.textContent).toContain('没有匹配')
  expect(input.form).toBeNull()
  expect(createPlaylist).not.toHaveBeenCalled()
  await act(async () => host.querySelector<HTMLButtonElement>('.mix-add .primary')!.click())
  expect(createPlaylist).toHaveBeenCalledExactlyOnceWith('测试名', items)
  expect(saved).toHaveBeenCalledWith('new-id')
})

it('实时显示缺少的曲目数，已全部加入时禁止再次点击，绝不移除原有曲目', async () => {
  act(() => update({ playlists: [{ ...list, items }] }))
  expect(destination().textContent).toContain('全部已加入')
  expect(destination().disabled).toBe(true)
  act(() => destination().click())
  expect(addPlaylistItems).not.toHaveBeenCalled()
  act(() => update({ playlists: [list] }))
  expect(destination().textContent).toContain('加入 2 首')
  await act(async () => destination().click())
  expect(addPlaylistItems).toHaveBeenCalledWith(list.id, items)
  expect(removePlaylistItem).not.toHaveBeenCalled()
  expect(saved).toHaveBeenCalledWith(list.id)
})

it('没有现有歌单时可新建并按原顺序加入录音与旋律，连续提交只创建一次', async () => {
  expect(host.textContent).toContain('本批全部 · 3 首')
  expect(destination()).toBeNull()
  const input = host.querySelector('input')!
  const submit = host.querySelector('form button') as HTMLButtonElement
  expect(submit.disabled).toBe(true)
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, ' 今晚听 ')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    submit.click()
    submit.click()
  })
  expect(createPlaylist).toHaveBeenCalledTimes(1)
  expect(createPlaylist).toHaveBeenCalledWith('今晚听', items)
  expect(saved).toHaveBeenCalledWith('new-id')
})

it('保存期间锁定操作，失败后可原地重试', async () => {
  act(() => update({ playlists: [list] }))
  let reject!: (error: Error) => void
  vi.mocked(addPlaylistItems).mockImplementationOnce(() => new Promise((_, fail) => { reject = fail }))
  act(() => destination().click())
  expect(destination().disabled).toBe(true)
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="关闭"]')!.click())
  expect(close).not.toHaveBeenCalled()
  await act(async () => reject(new Error('写入失败')))
  expect(host.querySelector('[role="alert"]')?.textContent).toBe('写入失败')
  expect(saved).not.toHaveBeenCalled()
  await act(async () => destination().click())
  expect(host.querySelector('[role="alert"]')).toBeNull()
  expect(saved).toHaveBeenCalledTimes(1)
})
