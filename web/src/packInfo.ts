import { type Rarity, type StockPack } from './game'

export const stockInfo: Record<StockPack, { label: string; tint: string; hue: number; note: string }> = {
  basic: { label: '基础', tint: '#be9aff', hue: 0, note: '可单开或连续开包' },
  mix: { label: '合辑', tint: '#74dbbd', hue: -105, note: '五张普通池卡片' },
  rare: { label: '蓝调', tint: '#79caff', hue: -47, note: '三张 R 及以上' },
  studio: { label: '录音室', tint: '#ff9acf', hue: 55, note: '一张 SR 及以上' },
  mega: { label: '巡演', tint: '#f5acf6', hue: 33, note: '十张 R 及以上' },
  gold: { label: '黄金', tint: '#ffcf82', hue: 131, note: '一张 SSR 或 UR' },
}
export const stockPacks = Object.keys(stockInfo) as StockPack[]
export const colors: Record<Rarity, string> = {
  N: '#c9ccdf',
  R: '#83ccff',
  SR: '#d6a5ff',
  SSR: '#ffcf7f',
  UR: '#ff97ba',
}
