// npm run verify:scale is opt-in. The normal suite exercises the parser offline.
// MTG-Jamendo metadata (Bogdanov et al., CC BY-NC-SA 4.0), local QA only.
// https://github.com/MTG/mtg-jamendo-dataset — see docs/prd/modules/catalog.md
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { expect, it, vi } from 'vitest'
import { indexGallery, orderGallery, searchGallery } from '../src/galleryIndex'
import { loadDirectory } from '../src/catalogLoader'
import { parseCatalog } from '../src/library'

const revision = '9694effe4964cecb7c85c0905f72d5a649e5114e'
const url = 'https://raw.githubusercontent.com/MTG/mtg-jamendo-dataset/' + revision + '/data/raw.meta.tsv'
const header = 'TRACK_ID\tARTIST_ID\tALBUM_ID\tTRACK_NAME\tARTIST_NAME\tALBUM_NAME\tRELEASEDATE\tURL'

function samples(tsv: string, count: number) {
  const [fields, ...lines] = tsv.split(/\r?\n/)
  if (fields !== header) throw Error('MTG-Jamendo 元数据表头不匹配')
  const ids = new Set<string>()
  const names = new Set<string>()
  const rows: string[] = []
  for (const line of lines) {
    const values = line.split('\t').map((v) => v.trim())
    const [id, artistId, albumId, title, artist, album, date] = values
    if (
      values.length !== 8 || !/^track_\d+$/.test(id) || !/^artist_\d+$/.test(artistId) ||
      !/^album_\d+$/.test(albumId) || !/^[12]\d{3}-\d\d-\d\d$/.test(date) ||
      [title, artist, album].some((v) => !v || /[\x00-\x1f\ufffd]/.test(v))
    ) continue
    const name = [artist, title].join('\t').normalize('NFKC').toLowerCase()
    if (ids.has(id) || names.has(name)) continue
    ids.add(id)
    names.add(name)
    // The source has no track number or edition. These are fixtures only, never album targets.
    const row = ['qa-' + id, 'qa-' + id, title, artist, album, date.slice(0, 4),
      1, '测试样本', 'global', '', '未分类', '未分类']
    rows.push(row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(','))
    if (rows.length === count) return rows.join('\n') + '\n'
  }
  throw Error('有效样本不足，仅得到 ' + rows.length + ' 条')
}

it('实测数据按来源 ID 及规范化艺人和歌名排重，缺字段不填造标题', () => {
  const row = 'track_1\tartist_1\talbum_1\tA, "B"\tArtist\tAlbum\t2020-02-01\t-'
  const input = [header, row, row.replace('Artist', 'Others'),
    row.replace('track_1', 'track_2').replace('Artist', 'ＡRTIST'),
    row.replace('track_1', 'track_3').replace('Album', '')].join('\r\n')
  expect(samples(input, 1)).toContain('"A, ""B"""')
  expect(() => samples(input, 2)).toThrow('仅得到 1 条')
  expect(() => samples('wrong', 1)).toThrow('表头')
})

if (import.meta.env.MODE === 'scale') {
  it('正式曲库叠加一万条真实元数据，验证 SQLite 发布、按需读取、检索及全量还原', async () => {
    const source = await fetch(url, { signal: AbortSignal.timeout(90000) })
    if (!source.ok) throw Error('读取 MTG-Jamendo 失败，HTTP ' + source.status)
    const extra = samples(await source.text(), 10000)
    const temp = resolve('../.temp')
    mkdirSync(temp, { recursive: true })
    const work = mkdtempSync(join(temp, 'music-scale-'))
    try {
      const base = readFileSync('../data/recordings.csv', 'utf8')
      const csv = join(work, 'recordings.csv')
      writeFileSync(csv, base.trimEnd() + '\n' + extra)
      execFileSync('go', ['-C', resolve('../tools'), 'run', './cmd/catalog',
        '-in', csv, '-latest', '../data/latest.json', '-covers', '../data/covers.json',
        '-db', join(work, 'scale.db'), '-out', join(work, 'catalog.json'),
        '-gzip', '-shard-size', '100'], { timeout: 90000 })
      const files: string[] = []
      vi.stubEnv('VITE_ROSTER_URL', '')
      vi.stubGlobal('fetch', async (path: string) => {
        const file = path.slice(import.meta.env.BASE_URL.length)
        if (!/^(catalog\.index|catalog-parts\/[a-f0-9]{64})\.json\.gz$/.test(file)) throw Error(path)
        files.push(file)
        return new Response(readFileSync(join(work, file)))
      })
      const full = readFileSync(join(work, 'catalog.json.gz'))
      const complete = JSON.parse(gunzipSync(full).toString('utf8'))
      const expected = parseCatalog(complete)
      const directory = await loadDirectory(new AbortController().signal)
      expect(directory.latest).toEqual(new Set(complete.latest))
      expect(files).toEqual(['catalog.index.json.gz'])
      expect(directory.entries.filter((r) => r.recordingId.startsWith('qa-track_'))).toHaveLength(10000)
      expect(directory.entries).toHaveLength(expected.length)
      expect(directory.shardCount).toBe(Math.ceil(expected.length / 100))
      const ids = directory.entries.map((r) => r.recordingId)
      const end = Math.floor((ids.length - 1) / 20) * 20
      expect(await directory.resolve(ids.slice(0, 20))).toEqual(expected.slice(0, 20))
      expect(await directory.resolve(ids.slice(end))).toEqual(expected.slice(end))
      expect(new Set(files).size).toBe(3)
      const columns = await directory.search!()
      const gallery = orderGallery(indexGallery(directory.entries, columns), new Map())
      const last = expected.at(-1)!
      const hits = searchGallery(gallery, last.artist + ' ' + last.title, 'all', '', 0)
      expect(hits.some((hit) => hit.record.recordingId === last.recordingId)).toBe(true)
      expect(files).toHaveLength(4)
      expect(await directory.resolve(ids)).toEqual(expected)
      expect(columns).toEqual(expected.map((r) => [r.title, r.album, r.version]))
      expect(new Set(files).size).toBe(directory.shardCount + 2)
      console.info({
        recordings: ids.length, pages: end / 20 + 1, shards: directory.shardCount,
        gzipBytes: { index: readFileSync(join(work, files[0])).length,
          search: readFileSync(join(work, files[3])).length, full: full.length },
      })
    } finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
      rmSync(work, { recursive: true, force: true })
    }
  }, 210000)
}
