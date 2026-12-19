// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import catalog from '../public/catalog.json'
import { SaveManager } from './SaveManager'
import { createPlaylist, loadProfile, parseAlbums, parseCatalog, restoreBackup } from './library'
import { serializeBackup } from './backup'
import { update, useSession } from './session'

const records = parseCatalog(catalog)
const albums = parseAlbums(catalog, records)
const initial = await loadProfile()
let host: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value() {
        this.open = true
      },
    },
    close: {
      configurable: true,
      value() {
        this.open = false
      },
    },
  })
  await restoreBackup(serializeBackup(initial), 'overwrite', records, albums)
  host = document.createElement('div')
  root = createRoot(host)
  update({ catalog: records, albums, ...initial })
  act(() => root.render(<SaveManager />))
})

afterEach(() => {
  act(() => root.unmount())
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
  vi.unstubAllGlobals()
})

async function choose(json: string) {
  const input = host.querySelector('input')!
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: [{ name: 'test.json', text: async () => json }],
  })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

async function press(label: string) {
  const button = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.trim() === label)!
  await act(async () => {
    button.click()
    await vi.waitFor(() => expect(useSession.getState().busy).toBe(false))
  })
}

const file = serializeBackup({
  ...initial,
  wishes: [{ recordingId: records[0].recordingId, addedAt: 100 }],
})

it('预览、取消和覆盖确认分离，覆盖前可以退出', async () => {
  await choose(file)
  await press('覆盖本机')
  expect(host.querySelector('dialog[open]')).toBeTruthy()
  await press('取消')
  expect(host.querySelector('dialog')).toBeNull()
  expect(await loadProfile()).toEqual(initial)
  await press('覆盖本机')
  await press('确认覆盖')
  expect((await loadProfile()).wishes).toHaveLength(1)
  expect(host.textContent).toContain('下载导入前的存档')
})

it('无效文件不显示导入按钮，重新选文件后可以合并', async () => {
  await choose('bad json')
  expect(host.querySelector('[role=alert]')?.textContent).toContain('无法解析')
  expect(host.textContent).not.toContain('合并收藏')
  await choose(file)
  expect(host.querySelector('[role=alert]')).toBeNull()
  await press('合并收藏')
  expect((await loadProfile()).wishes).toHaveLength(1)
  expect(host.querySelector('[role=status]')?.textContent).toContain('已合并收藏')
})

it('旧备份覆盖前提示清空歌单，在确认框内可以先下载且不会改动进度', async () => {
  await createPlaylist('本机歌单')
  const before = await loadProfile()
  act(() => update(before))
  const old = JSON.parse(file)
  old.version = 1
  delete old.snapshot.playlists
  await choose(JSON.stringify(old))
  expect(host.textContent).toContain('合并会保留本机歌单')
  await press('覆盖本机')
  expect(host.querySelector('dialog')?.textContent).toContain('覆盖会清空本机歌单')
  const createObjectURL = vi.fn(() => 'blob:test')
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL: vi.fn() })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  try {
    await press('先下载本机存档')
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(click).toHaveBeenCalledTimes(1)
    expect(await loadProfile()).toEqual(before)
  } finally {
    click.mockRestore()
  }
  await press('取消')
  await press('合并收藏')
  expect((await loadProfile()).playlists).toEqual(before.playlists)
})
