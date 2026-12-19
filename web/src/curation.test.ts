import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import data from '../public/catalog.json'
import { drawPacks, loadProfile, parseAlbums, parseCatalog, toggleWish } from './library'
import { mergeBackup, parseBackupFile, serializeBackup } from './backup'
import { matchesTopic, decadeOf, type Facets } from './topics'
import { newGame } from './game'
import { HISTORY_LIMIT } from './profile'

const catalog = parseCatalog(data)
const albums = parseAlbums(data, catalog)
const filter: Facets = { genre: '摇滚', region: '英国', decade: 1970 }

it('按发行年匹配年代，组合条件取交集，兼容旧曲库', () => {
  const record = catalog.find((r) => r.recordingId === 'jay-father-studio')!
  const legacy = { ...record, genre: undefined, region: undefined }
  expect(parseCatalog({ schemaVersion: 1, recordings: [legacy] })).toEqual([legacy])
  for (const extra of [
    { genre: '流行' },
    { region: '日本' },
    { region: '', genre: '流行' },
    { genre: 2, region: '英国' },
  ]) {
    expect(() => parseCatalog({ schemaVersion: 1, recordings: [{ ...legacy, ...extra }] })).toThrow()
  }
  expect(decadeOf({ ...record, year: 1999 })).toBe(1990)
  expect(decadeOf({ ...record, year: 2000 })).toBe(2000)
  expect(matchesTopic(legacy, { decade: 2000 })).toBe(true)
  expect(matchesTopic(legacy, { region: '中国台湾' })).toBe(false)
  expect(matchesTopic(record, { genre: '流行', region: '中国台湾', decade: 2000 })).toBe(true)
  expect(matchesTopic(record, { region: '中国台湾', decade: 2010 })).toBe(false)
})

it('组合专题和旧主题互不干扰，收齐后不重复结算，明细与心愿同步', async () => {
  const candidates = catalog.filter((r) => matchesTopic(r, filter))
  expect(candidates.length).toBeGreaterThan(3)
  const choose = () =>
    drawPacks(catalog, albums, 'asia', 'theme', 1, () => 0, { kind: 'topic', facets: filter })
  await expect(
    drawPacks(catalog, albums, 'all', 'theme', 1, () => 0, { kind: 'topic', facets: {} }),
  ).rejects.toThrow(/至少/)
  await toggleWish(catalog, candidates[0].recordingId)
  const drawn = []
  for (let n = 0; n < candidates.length; n += 3) {
    const { batch, label } = await choose()
    expect(label).toContain('英国 · 摇滚 · 1970 年代')
    expect(batch.length).toBe(Math.min(3, candidates.length - n))
    for (const card of batch) drawn.push('record' in card ? card.record.recordingId : null)
  }
  const before = await loadProfile()
  expect(new Set(drawn)).toEqual(new Set(candidates.map((r) => r.recordingId)))
  expect(before.wishes).toHaveLength(0)
  expect(before.game.stock.basic).toBe(newGame().stock.basic)
  expect(before.history).toHaveLength(Math.min(HISTORY_LIMIT, Math.ceil(candidates.length / 3)))
  expect((await choose()).batch).toEqual([])
  expect(await loadProfile()).toEqual(before)
  expect(parseBackupFile(serializeBackup(before), catalog, albums).snapshot).toEqual(before)
})

it('旧版录音、已用权益和心愿可以随原备份原样导入千首曲库', () => {
  const old = { ...newGame(), opened: 0 }
  const album = albums.find((a) => a.albumId === 'jay-ye-hui-mei-2003')!
  const owned = album.recordingIds
    .slice(0, 9)
    .map((recordingId) => ({ recordingId, collectedAt: 3, favorite: true }))
  const progress = {
    game: old,
    owned,
    melodies: [],
    wishes: [{ recordingId: 'jay-sunny-day-live-2004', addedAt: 2 }],
    history: [],
    rewards: [
      { albumId: album.albumId, unlockedAt: 1, claimedRecordingId: owned[8].recordingId, claimedAt: 3 },
    ],
  }
  const legacy = JSON.stringify({ format: '100b-music', version: 1, exportedAt: 4, snapshot: progress })
  const parsed = parseBackupFile(legacy, catalog, albums).snapshot
  const migrated = { ...progress, playlists: [] }
  expect(parsed).toEqual(migrated)
  expect(mergeBackup(parsed, migrated)).toEqual(migrated)
})
