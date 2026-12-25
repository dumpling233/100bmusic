import { packExchangeCost, packRecycleValue, type Game, type Rarity, type StockPack } from './game'

export const stockInfo: Record<
  StockPack,
  { label: string; tint: string; hue: number; note: string; tag: string; frame: 'normal' | 'blue' | 'purple' | 'gold' }
> = {
  basic: { label: '基础', tint: '#be9aff', hue: 0, note: '普通池单张，每 5 分钟免费补给', tag: '普通池', frame: 'normal' },
  mix: { label: '合辑', tint: '#74dbbd', hue: -105, note: '五张普通池卡片', tag: '普通池', frame: 'normal' },
  rare: { label: '蓝调', tint: '#79caff', hue: -47, note: '三张 R 及以上全库录音', tag: '全库 R+', frame: 'blue' },
  studio: { label: '录音室', tint: '#ff9acf', hue: 55, note: '一张 SR 及以上全库录音', tag: '全库 SR+', frame: 'purple' },
  mega: { label: '巡演', tint: '#f5acf6', hue: 33, note: '十张 R 及以上全库录音', tag: '十连 R+', frame: 'purple' },
  gold: { label: '黄金', tint: '#ffcf82', hue: 131, note: '一张 SSR (80%) 或 UR (20%) 珍藏卡', tag: '保底 SSR+', frame: 'gold' },
  mandarin: { label: '华语流行', tint: '#ff8db8', hue: 68, note: '三张 R+，优先华语流行未收集录音', tag: '华语 R+', frame: 'blue' },
  global: { label: '欧美经典', tint: '#72bfff', hue: -58, note: '三张 R+，优先欧美经典未收集录音', tag: '欧美 R+', frame: 'blue' },
  asia: { label: '日韩流行', tint: '#5de3cc', hue: -118, note: '三张 R+，优先日韩流行未收集录音', tag: '日韩 R+', frame: 'blue' },
  scores: { label: '影视游戏', tint: '#ffb66b', hue: 118, note: '三张 R+，优先影视与游戏原声', tag: '原声 R+', frame: 'blue' },
  jpop: { label: '日音专场', tint: '#ff99b8', hue: 82, note: '三张 R+，优先日本音乐人录音', tag: '日本 R+', frame: 'blue' },
  rock: { label: '摇滚现场', tint: '#ff7d7d', hue: 96, note: '三张 R+，优先摇滚与独立音乐', tag: '摇滚 R+', frame: 'blue' },
  groove: { label: '节奏电音', tint: '#94f0ff', hue: -82, note: '三张 R+，优先电子、R&B 与嘻哈', tag: '电音 R+', frame: 'blue' },
  acoustic: { label: '民谣爵士', tint: '#d7e58c', hue: 162, note: '三张 R+，优先民谣与爵士录音', tag: '民谣 R+', frame: 'blue' },
  retro: { label: '黄金年代', tint: '#f0c47a', hue: 142, note: '三张 R+，优先 2000 年前经典录音', tag: '经典老歌', frame: 'blue' },
  fresh: { label: '新声热潮', tint: '#8ff7b2', hue: -145, note: '三张 R+，优先 2020 年至今新歌', tag: '2020+ 新声', frame: 'blue' },
  album: { label: '整专拼图', tint: '#d4a6ff', hue: 16, note: '三张 R+，优先完整目标专辑曲目', tag: '目标专辑', frame: 'purple' },
}
export const stockPacks = Object.keys(stockInfo) as StockPack[]

// 预览和写入使用同一套计算。同类包原样保留，received 只表示新增量。
export function previewPackConversion(game: Pick<Game, 'stock' | 'tickets'>, target: StockPack) {
  let recycledPacks = 0
  let gainedTickets = 0
  for (const kind of stockPacks) {
    if (kind === target) continue
    recycledPacks += game.stock[kind]
    gainedTickets += game.stock[kind] * packRecycleValue[kind]
  }
  const total = game.tickets + gainedTickets
  const cost = packExchangeCost[target]
  const received = Math.floor(total / cost)
  const spentTickets = received * cost
  return { recycledPacks, gainedTickets, received, spentTickets, remainingTickets: total - spentTickets }
}

export const colors: Record<Rarity, string> = {
  N: '#cad0e1',
  UC: '#8fdcbf',
  R: '#8fcaff',
  SR: '#dab2ff',
  SSR: '#ffce80',
  UR: '#e4d3ff',
  SP: '#ff8fb1',
  SSP: '#aab3ff',
  SEC: '#ffe7a3',
}
export const rarityDarkText: Record<Rarity, boolean> = {
  N: true,
  UC: true,
  R: true,
  SR: true,
  SSR: true,
  UR: true,
  SP: false,
  SSP: false,
  SEC: false,
}
