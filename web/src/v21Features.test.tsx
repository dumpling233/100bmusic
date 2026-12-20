// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AlbumPreview } from './AlbumPreview'
import type { CatalogDirectory } from './catalogLoader'
import * as library from './library'
import { Modal } from './Modal'
import { SaveTrack } from './PlaylistActions'
import { RecordingRows } from './RecordingData'
import { update, useSession } from './session'

vi.mock('./library', async (original) => ({
  ...(await original<typeof import('./library')>()),
  addPlaylistItems: vi.fn(async () => {}),
  removePlaylistItem: vi.fn(async () => {}),
}))

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  update(useSession.getInitialState())
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

it('SaveTrack 跨渲染实时反映已入歌单数量，弹窗中点击已加入歌单可直接切换移出', async () => {
  const proto = HTMLDialogElement.prototype
  const original = { showModal: proto.showModal, close: proto.close }
  proto.showModal = vi.fn()
  proto.close = vi.fn()
  try {
    const item = { recordingId: 'rec-1' }
    update({
      playlists: [
        { id: 'p1', name: '通勤', createdAt: 1, items: [item] },
        { id: 'p2', name: '夜跑', createdAt: 2, items: [item] },
      ],
    })
    act(() => root.render(<SaveTrack item={item} title="测试曲目" />))
    const trigger = host.querySelector<HTMLButtonElement>('.add-song')!
    expect(trigger.getAttribute('aria-pressed')).toBe('true')
    expect(trigger.textContent).toContain('已入 2 个歌单')

    // 点开歌单选择弹窗，点击已加入的「通勤」直接调用 removePlaylistItem 移出
    act(() => trigger.click())
    const destBtns = document.querySelectorAll<HTMLButtonElement>('.mix-destinations button')
    expect(destBtns).toHaveLength(2)
    expect(destBtns[0].disabled).toBe(false)
    expect(destBtns[0].getAttribute('aria-pressed')).toBe('true')

    await act(async () => destBtns[0].click())
    expect(library.removePlaylistItem).toHaveBeenCalledWith('p1', item)
  } finally {
    act(() => root.render(null))
    Object.assign(proto, original)
  }
})

it('RecordingRows 在全部条目命中 directory.peek 热缓存时首帧同步直出，零异步请求与占位闪烁', () => {
  const rec: library.Recording = {
    recordingId: 'hot-1',
    songId: 's1',
    title: '热缓存曲目',
    artist: '测试歌手',
    album: '测试专辑',
    version: '录音室版',
    year: 2025,
    track: 1,
    themes: ['asia'],
  }
  const entry: library.RecordingIndex = {
    recordingId: rec.recordingId,
    songId: rec.songId,
    artist: rec.artist,
    year: rec.year,
    themes: rec.themes,
  }
  const resolve = vi.fn(async () => [rec])
  const peek = vi.fn((id: string) => (id === rec.recordingId ? rec : undefined))
  const directory: CatalogDirectory = {
    entries: [entry],
    initial: [],
    albums: [],
    source: 'shards',
    shardCount: 1,
    resolve,
    peek,
  }
  update({ directory })

  act(() =>
    root.render(
      <RecordingRows entries={[entry]}>
        {(records) => <div className="rendered-row">{records[0]?.title}</div>}
      </RecordingRows>,
    ),
  )
  expect(host.querySelector('.rendered-row')?.textContent).toBe('热缓存曲目')
  expect(host.querySelector('.recording-data')).toBeNull()
  expect(resolve).not.toHaveBeenCalled()
})

it('Modal 关闭卸载后自动将焦点恢复至原触发按钮', () => {
  const proto = HTMLDialogElement.prototype
  const original = { showModal: proto.showModal, close: proto.close }
  proto.showModal = vi.fn()
  proto.close = vi.fn()
  const trigger = document.createElement('button')
  trigger.textContent = '打开弹窗'
  document.body.append(trigger)
  trigger.focus()
  expect(document.activeElement).toBe(trigger)
  try {
    act(() =>
      root.render(
        <Modal title="测试弹窗" close={vi.fn()}>
          <button type="button" className="inner-btn">
            内部按钮
          </button>
        </Modal>,
      ),
    )
    host.querySelector<HTMLButtonElement>('.inner-btn')!.focus()
    expect(document.activeElement).not.toBe(trigger)

    act(() => root.render(null))
    expect(document.activeElement).toBe(trigger)
  } finally {
    trigger.remove()
    Object.assign(proto, original)
  }
})

it('AlbumPreview 播放器加载前显示加载占位，iframe onLoad 后自动隐藏占位', () => {
  const proto = HTMLDialogElement.prototype
  const original = { showModal: proto.showModal, close: proto.close }
  proto.showModal = vi.fn()
  proto.close = vi.fn()
  const album: library.Album = {
    albumId: 'apple-123456-2024',
    title: '星尘专辑',
    artist: '测试乐队',
    year: 2024,
    trackCount: 1,
    recordingIds: ['r1'],
  }
  const tracks: library.Recording[] = [
    {
      recordingId: 'r1',
      songId: 's1',
      title: '首曲',
      artist: '测试乐队',
      album: '星尘专辑',
      version: '录音室版',
      year: 2024,
      track: 1,
      themes: ['asia'],
      appleMusic: 'jp/987654',
    },
  ]
  try {
    act(() => root.render(<AlbumPreview album={album} tracks={tracks} />))
    act(() => host.querySelector<HTMLButtonElement>('.album-preview-link')!.click())
    expect(host.querySelector('.album-preview-frame .music-loading')).toBeTruthy()
    const iframe = host.querySelector('iframe')!
    act(() => {
      iframe.dispatchEvent(new Event('load'))
    })
    expect(host.querySelector('.album-preview-frame .music-loading')).toBeNull()
  } finally {
    act(() => root.render(null))
    Object.assign(proto, original)
  }
})
