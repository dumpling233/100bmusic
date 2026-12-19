import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { expect, it } from 'vitest'

it('发布的 gzip 曲库与标准 JSON 字节一致，避免打包陈旧数据', async () => {
  const [plain, compressed] = await Promise.all([
    readFile(new URL('../public/catalog.json', import.meta.url)),
    readFile(new URL('../public/catalog.json.gz', import.meta.url)),
  ])
  expect(gunzipSync(compressed).equals(plain)).toBe(true)
})
