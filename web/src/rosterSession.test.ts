import 'fake-indexeddb/auto'
import { expect, it, vi } from 'vitest'
import published from '../public/catalog.json'
import { createPlaylist, drawPacks, loadProfile, toggleFavorite } from './library'
import { startSession, update, useSession } from './session'
import { libraryTracks } from './tracks'

it('独立发布名录后按 ID 换用最新资料，本地喜欢、收藏和歌单不随名录上传或丢失', async () => {
  const [first, other] = published.recordings
  const item = { recordingId: first.recordingId }
  const edition = (...recordings: typeof published.recordings) =>
    Response.json({ schemaVersion: 1, recordings })
  const url = 'https://music.example/public/roster.json'
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(edition(first))
    .mockResolvedValueOnce(edition(other))
    .mockResolvedValueOnce(edition({ ...first, title: '更新后的标题' }, other))
  vi.stubGlobal('fetch', request)
  vi.stubGlobal('caches', undefined)
  vi.stubEnv('VITE_ROSTER_URL', url)
  const { getState, getInitialState } = useSession
  let close = () => {}
  async function visit() {
    close()
    update(getInitialState())
    close = startSession()
    await vi.waitFor(() => expect(getState().owned).not.toBeNull())
    const { catalog, owned, melodies } = getState()
    return libraryTracks(catalog, owned!, melodies)
  }
  try {
    await visit()
    expect(getState().catalogSource).toBe('remote')
    await drawPacks(getState().catalog, [], 'all', 'theme', 1)
    await toggleFavorite(first.recordingId)
    const id = await createPlaylist('留在本机', [item])
    await vi.waitFor(() => expect(getState().playlists[0]?.id).toBe(id))
    expect(request).toHaveBeenCalledTimes(1)
    const before = await loadProfile()
    expect((await visit()).tracks).toHaveLength(0)
    expect(getState().playlists[0].items).toEqual([item])
    const updated = await visit()
    expect(updated.tracks).toMatchObject([{ title: '更新后的标题', favorite: true, item }])
    expect(await loadProfile()).toEqual(before)
    expect(request).toHaveBeenCalledTimes(3)
    for (const [target, init] of request.mock.calls) {
      expect(target).toBe(url)
      expect(init?.method ?? 'GET').toBe('GET')
      expect(init?.body).toBeUndefined()
      expect(init?.credentials).toBe('omit')
    }
  } finally {
    close()
    update(getInitialState())
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
})
