import { expect, it } from 'vitest'
import { newGame, rarities } from './game'
import { stockPacks } from './packInfo'
import { awardTrophies, trophies, trophyCategories, trophyParts, trophyProgress, trophyStats, TrophyStats } from './trophies'

it('多条件目标逐项列出已完成和仍缺少的档位、包种和曲风，单目标不显示明细', () => {
  const game = newGame()
  game.counts.SR = 12
  game.openedByPack.basic = 41
  game.openedByPack.theme = 999
  const stats = new TrophyStats()
  stats.genres.set('爵士', 133)
  for (const id of ['spectrum', 'octave', 'orchestra', 'crossfade', 'harmony'] as const) {
    const parts = trophyParts(id, game, stats)
    expect(parts.filter((p) => p.current === p.target).length).toBe(trophyProgress(id, game, 0, stats).current)
  }
  expect(trophyParts('spectrum', game, stats)).toHaveLength(9)
  expect(trophyParts('spectrum', game, stats)).toContainEqual({ label: 'SR', current: 1, target: 1 })
  expect(trophyParts('octave', game, stats)).toHaveLength(17)
  expect(trophyParts('octave', game, stats)).toContainEqual({ label: '基础包', current: 30, target: 30 })
  expect(trophyParts('orchestra', game, stats)).toContainEqual({ label: '基础包', current: 41, target: 100 })
  expect(trophyParts('crossfade', game, stats)).toHaveLength(10)
  expect(trophyParts('crossfade', game, stats)).toContainEqual({ label: '爵士', current: 50, target: 50 })
  expect(trophyParts('harmony', game, stats)).toContainEqual({ label: '爵士', current: 133, target: 200 })
  expect(trophyParts('harmony', game, stats)).toContainEqual({ label: '流行', current: 0, target: 200 })
  expect(trophyParts('pack-studio', game, stats)).toEqual([])
})

it('奖杯定义有唯一编号和标题，保留旧奖杯并覆盖六个方向与四档', () => {
  expect(trophies).toHaveLength(64)
  expect(new Set(trophies.map((t) => t.id)).size).toBe(trophies.length)
  expect(new Set(trophies.map((t) => t.title)).size).toBe(trophies.length)
  expect(new Set(trophies.map((t) => t.category))).toEqual(new Set(trophyCategories))
  expect(new Set(trophies.map((t) => t.tier))).toEqual(new Set([1, 2, 3, 4]))
  expect(trophies.every((t) => Number.isInteger(t.target) && t.target > 0 && t.xp > 0)).toBe(true)
  const game = newGame()
  game.opened = 50
  game.melodyCount = 100
  for (const r of rarities) game.counts[r] = 1
  const stats = new TrophyStats()
  stats.uniqueRecords = 1000
  awardTrophies(game, stats)
  expect(game.trophies).toEqual([
    'warmup', 'ten', 'radio', 'a-side', 'store', 'museum', 'grand-hall', 'studio', 'hundred',
    'prism', 'light', 'starlight', 'crimson', 'obsidian', 'spectrum',
  ])
  expect(game.xp).toBe(146)
})

it('曲风和艺人按有效录音版本去重，下架条目忽略，旧版游戏音乐与游戏原声同计', () => {
  const entries = ['游戏音乐', '游戏原声', '爵士', undefined].map((genre, i) => ({
    genre, artist: i < 2 ? '甲' : '乙', recordingId: 'r' + i, songId: 's', year: 2020, themes: [],
  }))
  const stats = trophyStats(entries, [...entries, entries[0], { recordingId: '下架' }])
  expect(stats.uniqueRecords).toBe(4)
  expect(stats.artists.size).toBe(2)
  const game = newGame()
  expect(trophyProgress('genre-game', game, 4, stats)).toEqual({ current: 2, target: 600, unit: '张' })
  expect(trophyProgress('genre-jazz', game, 4, stats).current).toBe(1)
  expect(trophyProgress('chorus', game, 4, stats).current).toBe(2)
  game.trophies.push('genre-game')
  expect(trophyProgress('genre-game', game, 4, stats).current).toBe(600)
})

it('十类曲风和全包种需分别达到门槛，专题不顶替库存包，全部奖杯仅各发一次', () => {
  const game = newGame()
  game.opened = 20000
  game.melodyCount = 10000
  for (const r of rarities) game.counts[r] = 1000
  for (const k of stockPacks) game.openedByPack[k] = 500
  game.openedByPack.theme = 500
  game.openedByPack.jpop = 99
  const stats = new TrophyStats()
  stats.uniqueRecords = 60000
  for (let i = 1; i <= 800; i++) stats.artists.add('歌手' + i)
  for (const genre of ['流行', '摇滚', '影视原声', '游戏原声', '独立音乐', '电子', '嘻哈', '节奏布鲁斯', '民谣']) {
    stats.genres.set(genre, 3000)
  }
  stats.genres.set('爵士', 199)
  awardTrophies(game, stats)
  expect(trophies.filter((t) => !game.trophies.includes(t.id)).map((t) => t.id)).toEqual(['orchestra', 'harmony'])
  expect(trophyProgress('orchestra', game, stats.uniqueRecords, stats).current).toBe(16)
  expect(trophyProgress('harmony', game, stats.uniqueRecords, stats).current).toBe(9)
  game.openedByPack.jpop++
  stats.genres.set('爵士', 200)
  awardTrophies(game, stats)
  awardTrophies(game, stats)
  expect(game.trophies.length).toBe(trophies.length)
  expect(game.xp).toBe(trophies.reduce((sum, t) => sum + t.xp, 0))
})
