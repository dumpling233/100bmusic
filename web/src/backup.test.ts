import { describe, expect, it } from 'vitest'
import { mergeBackup, parseBackupFile, serializeBackup } from './backup'
import { newGame } from './game'
import type { Album, Recording } from './library'
import { HISTORY_LIMIT, type OpenLog, type Snapshot } from './profile'

const catalog: Recording[] = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => ({
  songId: id,
  recordingId: id,
  title: id,
  artist: '歌手',
  album: '专辑',
  track: i + 1,
  version: '录音室版',
  year: 2000,
  themes: ['asia'],
}))
const album: Album = {
  albumId: 'album',
  title: '专辑',
  artist: '歌手',
  year: 2000,
  trackCount: 4,
  recordingIds: ['a', 'b', 'c', 'd'],
}
const read = (json: string) => parseBackupFile(json, catalog, [album])
const roundTrip = (data: Snapshot) => read(serializeBackup(data)).snapshot

function log(index: number): OpenLog {
  return {
    id: index.toString(16).padStart(32, '0'),
    openedAt: index,
    quantity: 1,
    label: '基础包',
    xp: 2,
    cards: [{ seed: 0, rarity: 'N' }],
  }
}

function save(): Snapshot {
  return {
    game: {
      ...newGame(),
      xp: 11,
      opened: 2,
      counts: { ...newGame().counts, N: 2, SR: 1 },
      chests: 1,
      melodyCount: 1,
      melodySalt: 0,
      trophies: ['warmup', 'prism'],
      shelfSlot: 1,
      shelfTaken: [0, 5],
    },
    owned: [
      { recordingId: 'a', collectedAt: 0, favorite: false },
      { recordingId: 'b', collectedAt: 2, favorite: false, rarity: 'SR' },
      { recordingId: 'c', collectedAt: 2, favorite: true, rarity: 'N' },
    ],
    rewards: [{ albumId: 'album', unlockedAt: 2 }],
    playlists: [
      {
        id: 'a'.repeat(32),
        name: '路上',
        createdAt: 12,
        items: [{ seed: 0 }, { recordingId: 'a' }],
      },
    ],
    melodies: [{ id: 1, seed: 0, rarity: 'N', collectedAt: 1, favorite: false }],
    wishes: [
      { recordingId: 'd', addedAt: 3 },
      { recordingId: 'e', addedAt: 4 },
    ],
    history: [
      {
        ...log(2),
        label: '心愿单',
        xp: 9,
        cards: [
          { recordingId: 'b', rarity: 'SR' },
          { recordingId: 'c', rarity: 'N' },
        ],
      },
      log(1),
    ],
  }
}

describe('本地备份文件', () => {
  it('以版本 2 保存时间和七张表，保留无稀有度的旧卡和 0 值种子', () => {
    const data = save()
    const json = serializeBackup(data)
    const file = read(json)
    expect(file.exportedAt).toBeGreaterThan(0)
    expect(file.snapshot).toEqual(data)
    expect(JSON.parse(json)).toEqual({ format: '100b-music', version: 2, ...file })
  })

  it('仅版本 1 可省略歌单，升级后为零个歌单且可重新导出；兼容仅含 6 种旧库存字段的备份', () => {
    const file = JSON.parse(serializeBackup(save()))
    delete file.snapshot.playlists
    expect(() => read(JSON.stringify(file))).toThrow(/歌单/)
    const old = read(JSON.stringify({ ...file, version: 1 })).snapshot
    expect(old).toEqual({ ...save(), playlists: [] })
    expect(roundTrip(old)).toEqual(old)

    const legacyStockFile = JSON.parse(serializeBackup(save()))
    legacyStockFile.snapshot.game.stock = { basic: 4, mix: 2, rare: 1, studio: 0, gold: 1, mega: 0 }
    const upgraded = read(JSON.stringify(legacyStockFile)).snapshot
    expect(upgraded.game.stock).toMatchObject({ basic: 4, mix: 2, rare: 1, gold: 1, jpop: 0, mandarin: 0, album: 0 })
  })

  it('拒绝损坏文件、其他产品、未来版本、缺失的表和额外字段', () => {
    const file = JSON.parse(serializeBackup(save()))
    expect(() => read('{')).toThrow(/JSON/)
    for (const bad of [
      null,
      [],
      { ...file, format: 'other' },
      { ...file, version: 3 },
      { ...file, version: 1 },
      { ...file, exportedAt: Number.MAX_SAFE_INTEGER },
      { ...file, snapshot: { ...save(), history: undefined } },
      { ...file, snapshot: { ...save(), ['__proto__']: {} } },
    ])
      expect(() => read(JSON.stringify(bad))).toThrow(/存档/)
  })

  it('旧档不推断包种，合并时采用较高经验一方的统计，保留双方奖杯', () => {
    const file = JSON.parse(serializeBackup(save()))
    delete file.snapshot.game.openedByPack
    const legacy = read(JSON.stringify(file)).snapshot
    expect(legacy.game.opened).toBe(2)
    expect(legacy.game.openedByPack).toEqual(newGame().openedByPack)
    const newer = save()
    newer.game.opened = 80
    newer.game.openedByPack.rock = 80
    newer.game.xp = 120
    newer.game.trophies = ['pack-rock']
    const merged = mergeBackup(legacy, roundTrip(newer))
    expect(merged.game.openedByPack).toEqual(newer.game.openedByPack)
    expect(merged.game.trophies).toEqual(['warmup', 'prism', 'pack-rock'])
    expect(mergeBackup(merged, newer).game).toEqual(merged.game)
  })

  const corruptions: [string, (data: Snapshot) => void][] = [
    ['缺失包种计数', (d) => Reflect.deleteProperty(d.game.openedByPack, 'basic')],
    ['负包种计数', (d) => (d.game.openedByPack.jpop = -2)],
    ['非整数包种计数', (d) => (d.game.openedByPack.gold = 0.3)],
    ['包种合计超过总数', (d) => Object.assign(d.game.openedByPack, { rare: 2, theme: 1 })],
    ['未知包种计数', (d) => Object.assign(d.game.openedByPack, { unknown: 1 })],
    ['缺失稀有度计数', (d) => Reflect.deleteProperty(d.game.counts, 'UR')],
    ['负库存', (d) => (d.game.stock.basic = -1)],
    ['非整数经验', (d) => (d.game.xp = 1.5)],
    ['货架重复领取', (d) => d.game.shelfTaken.push(0)],
    ['未知奖杯', (d) => d.game.trophies.push('ghost')],
    ['无效旋律盐值', (d) => (d.game.melodySalt = 0x100000000)],
    ['曲库外录音', (d) => (d.owned[0].recordingId = 'missing')],
    ['重复录音', (d) => d.owned.push(d.owned[0])],
    ['异常时间', (d) => (d.owned[0].collectedAt = -1)],
    ['无效稀有度', (d) => Object.assign(d.owned[1], { rarity: 'X' })],
    ['无效喜欢标记', (d) => Object.assign(d.owned[1], { favorite: 1 })],
    ['不连续的旋律编号', (d) => (d.melodies[0].id = 2)],
    ['旋律计数不一致', (d) => (d.game.melodyCount = 0)],
    [
      '重复种子',
      (d) => {
        d.melodies.push({ ...d.melodies[0], id: 2 })
        d.game.melodyCount++
      },
    ],
    ['重复心愿', (d) => d.wishes.push(d.wishes[1])],
    ['已集齐的心愿', (d) => (d.wishes[0].recordingId = 'a')],
    ['未知专辑', (d) => (d.rewards[0].albumId = 'unknown')],
    ['领取时间缺失', (d) => (d.rewards[0].claimedRecordingId = 'a')],
    ['已自选但未拥有', (d) => Object.assign(d.rewards[0], { claimedAt: 4, claimedRecordingId: 'd' })],
    [
      '非该专辑的录音',
      (d) => {
        d.owned.push({ recordingId: 'f', collectedAt: 4, favorite: false })
        Object.assign(d.rewards[0], { claimedAt: 4, claimedRecordingId: 'f' })
      },
    ],
    ['重复批次', (d) => d.history.push(log(1))],
    ['空批次', (d) => (d.history[0].cards = [])],
    ['连开数量不符', (d) => (d.history[0].quantity = 3)],
    ['无对应的收藏', (d) => (d.history[0].cards[0] = { rarity: 'N', seed: 1 })],
    ['卡片类型不明', (d) => Object.assign(d.history[0].cards[0], { seed: 0 })],
    ['同一批次重复录音', (d) => d.history[0].cards.push(d.history[0].cards[0])],
    ['非法歌单编号', (d) => (d.playlists[0].id = 'invalid')],
    ['重复歌单', (d) => d.playlists.push(d.playlists[0])],
    ['空白歌单名称', (d) => (d.playlists[0].name = ' ')],
    ['超长歌单名称', (d) => (d.playlists[0].name = '歌'.repeat(41))],
    ['含控制字符的名称', (d) => (d.playlists[0].name = '夜\n晚')],
    ['非法创建时间', (d) => (d.playlists[0].createdAt = -1)],
    ['歌单多余字段', (d) => Object.assign(d.playlists[0], { secret: 'x' })],
    ['歌单缺少条目数组', (d) => Reflect.deleteProperty(d.playlists[0], 'items')],
    ['歌单内未收藏录音', (d) => d.playlists[0].items.push({ recordingId: 'd' })],
    ['歌单内未收藏旋律', (d) => d.playlists[0].items.push({ seed: 1 })],
    ['歌单内重复录音', (d) => d.playlists[0].items.push({ recordingId: 'a' })],
    ['歌单内重复旋律', (d) => d.playlists[0].items.push({ seed: 0 })],
    ['歌单双重引用', (d) => Object.assign(d.playlists[0].items[0], { recordingId: 'b' })],
    ['歌单曲目多余字段', (d) => Object.assign(d.playlists[0].items[0], { id: 1 })],
  ]
  it.each(corruptions)('拒绝%s', (_, corrupt) => {
    const data = save()
    corrupt(data)
    expect(() => roundTrip(data)).toThrow(/存档/)
  })
})

describe('合并存档', () => {
  it('同 ID 歌单保留本机名称与曲序，按文件顺序追加缺项，同名歌单独立', () => {
    const local = save()
    const other = save()
    other.playlists[0] = {
      ...other.playlists[0],
      name: '新名称',
      createdAt: 42,
      items: [{ recordingId: 'b' }, { recordingId: 'a' }, { seed: 0 }, { recordingId: 'c' }],
    }
    other.playlists.push({ ...local.playlists[0], id: 'b'.repeat(32), items: [] })
    const merged = mergeBackup(local, roundTrip(other))
    expect(merged.playlists).toEqual([
      {
        ...local.playlists[0],
        items: [{ seed: 0 }, { recordingId: 'a' }, { recordingId: 'b' }, { recordingId: 'c' }],
      },
      other.playlists[1],
    ])
    expect(mergeBackup(merged, other)).toEqual(merged)
    expect(local).toEqual(save())
    expect(roundTrip(merged)).toEqual(merged)
  })

  it('合并收藏、心愿和权益，保留较高经验分支，重复操作不会增加奖励或改变旋律编号', () => {
    const local = save()
    const other = save()
    other.owned[0].rarity = 'SSR'
    Object.assign(other.owned[1], { collectedAt: 1, favorite: true, rarity: 'N' })
    other.owned.push({ recordingId: 'd', collectedAt: 6, favorite: false })
    other.rewards = [{ albumId: 'album', unlockedAt: 5, claimedAt: 6, claimedRecordingId: 'd' }]
    other.wishes = [
      { recordingId: 'e', addedAt: 1 },
      { recordingId: 'f', addedAt: 6 },
    ]
    other.melodies = [
      { id: 2, seed: 0, rarity: 'N', collectedAt: 4, favorite: true },
      { id: 1, seed: 0xffffffff, rarity: 'N', collectedAt: 3, favorite: false },
    ]
    other.history = [{ ...log(3), xp: 1, cards: [{ seed: 0xffffffff, rarity: 'N' }] }, log(1)]
    other.playlists[0].items.push({ seed: 0xffffffff })
    other.game = {
      ...other.game,
      xp: 20,
      chests: 2,
      melodyCount: 2,
      melodySalt: 0xffffffff,
      opened: 3,
      counts: { ...newGame().counts, N: 4, SSR: 1 },
      stock: { ...newGame().stock, basic: 5 },
      trophies: ['warmup', 'light'],
    }
    const merged = mergeBackup(local, roundTrip(other))
    expect(merged.owned).toHaveLength(4)
    expect(merged.owned[0].rarity).toBe('SSR')
    expect(merged.owned[1]).toEqual({ recordingId: 'b', collectedAt: 1, favorite: true, rarity: 'SR' })
    expect(merged.wishes).toEqual(other.wishes)
    expect(merged.melodies).toEqual([
      { ...local.melodies[0], favorite: true },
      { ...other.melodies[1], id: 2 },
    ])
    expect(merged.rewards).toEqual([{ ...other.rewards[0], unlockedAt: 2 }])
    expect(merged.history.map((h) => h.openedAt)).toEqual([3, 2, 1])
    expect(merged.playlists[0].items.at(-1)).toEqual({ seed: merged.melodies[1].seed })
    expect(merged.game).toEqual({ ...other.game, trophies: ['warmup', 'prism', 'light'] })
    expect(roundTrip(merged)).toEqual(merged)
    expect(mergeBackup(merged, other)).toEqual(merged)
    expect(mergeBackup(merged, local)).toEqual(merged)
    expect(local).toEqual(save())
  })

  it('经验相同优先本地库存，合并不同旋律后重新计数，历史仅保留最新 100 个批次', () => {
    const local = save()
    const other = save()
    other.game.stock.basic = 100
    other.melodies[0].seed = 30
    other.playlists[0].items[0] = { seed: 30 }
    local.history = Array.from({ length: HISTORY_LIMIT }, (_, index) => log(index))
    other.history = [{ ...log(HISTORY_LIMIT), cards: [{ seed: 30, rarity: 'N' }] }]
    const merged = mergeBackup(local, other)
    expect(merged.game).toEqual({ ...local.game, melodyCount: 2 })
    expect(merged.history).toHaveLength(HISTORY_LIMIT)
    expect(merged.history[0]).toEqual(other.history[0])
    expect(merged.history.at(-1)).toEqual(log(1))
    expect(roundTrip(merged)).toEqual(merged)
  })
})
