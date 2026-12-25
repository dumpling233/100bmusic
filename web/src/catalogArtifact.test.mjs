import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { newGame } from './game'
import { trophies, trophyProgress, trophyStats } from './trophies'

it('发布的 gzip 曲库与标准 JSON 字节一致，避免打包陈旧数据', async () => {
  const [plain, compressed] = await Promise.all([
    readFile(new URL('../public/catalog.json', import.meta.url)),
    readFile(new URL('../public/catalog.json.gz', import.meta.url)),
  ])
  expect(gunzipSync(compressed).equals(plain)).toBe(true)
})

it('发布的轻索引足以完成全部录音、艺人与曲风奖杯，无需详情分片', async () => {
  const bytes = await readFile(new URL('../public/catalog.index.json.gz', import.meta.url))
  const { entries } = JSON.parse(gunzipSync(bytes).toString('utf8'))
  const stats = trophyStats(entries, entries)
  const game = newGame()
  for (const t of trophies.filter((t) => t.category === '曲风' || t.category === '录音')) {
    const progress = trophyProgress(t.id, game, stats.uniqueRecords, stats)
    expect(progress.current, t.note).toBe(progress.target)
  }
})
