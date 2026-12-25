import { trophies, type TrophyCategory, type TrophyTier } from './trophies'

export type TrophyArtItem = {
  id: string
  title?: string
  note?: string
  category: string
  tier: number
}

export type TrophySculptureKey = 'open' | 'pack' | 'record' | 'genre' | 'melody' | 'rarity'

export type TrophyVisualSpec = {
  id: string
  title: string
  note: string
  category: string
  sculpture: TrophySculptureKey
  artworkUrl: string
  tier: TrophyTier
  medalName: string
  medalCode: string
  metalColor: string
  accentHue: number
  accentHex: string
  serial: string
  holo: number
  won: boolean
}

const categoryToSculpture: Record<TrophyCategory, TrophySculptureKey> = {
  开包: 'open',
  包种: 'pack',
  录音: 'record',
  曲风: 'genre',
  旋律: 'melody',
  稀有度: 'rarity',
}

export const medalNames = ['青铜', '白银', '黄金', '虹彩'] as const
export const medalCodes = ['BRONZE', 'SILVER', 'GOLD', 'PRISMATIC'] as const
export const medalColors = ['#e8a47c', '#b4dfff', '#ffd87a', '#dfb8ff'] as const

const accentHues: Record<string, number> = {
  // Categories fallback
  开包: 34,
  包种: 266,
  录音: 204,
  曲风: 336,
  旋律: 168,
  稀有度: 282,
  // Packs
  'pack-basic': 263,
  'pack-mix': 164,
  'pack-rare': 211,
  'pack-studio': 324,
  'pack-mega': 285,
  'pack-gold': 42,
  'pack-mandarin': 342,
  'pack-global': 208,
  'pack-asia': 178,
  'pack-scores': 24,
  'pack-jpop': 329,
  'pack-rock': 353,
  'pack-groove': 190,
  'pack-acoustic': 77,
  'pack-retro': 34,
  'pack-fresh': 144,
  'pack-album': 255,
  octave: 274,
  orchestra: 46,
  // Genres
  'genre-pop': 340,
  'genre-rock': 354,
  'genre-score': 26,
  'genre-game': 262,
  'genre-indie': 12,
  'genre-electronic': 184,
  'genre-hiphop': 22,
  'genre-rnb': 308,
  'genre-folk': 82,
  'genre-jazz': 222,
  crossfade: 302,
  harmony: 192,
  // Milestones & Rarity
  warmup: 36,
  ten: 28,
  radio: 214,
  signal: 48,
  thousand: 332,
  airwaves: 18,
  encore: 278,
  'a-side': 202,
  store: 248,
  museum: 218,
  'grand-hall': 42,
  vault: 34,
  archive: 185,
  atlas: 174,
  cosmos: 272,
  chorus: 246,
  festival: 226,
  studio: 166,
  hundred: 176,
  sketchbook: 146,
  composer: 198,
  symphony: 214,
  maestro: 44,
  prism: 276,
  light: 44,
  starlight: 198,
  crimson: 348,
  obsidian: 38,
  spectrum: 168,
  spotlights: 312,
  platinum: 218,
  aurora: 182,
  supernova: 342,
}

const trophyIndexById = new Map<string, number>(trophies.map((t, i) => [t.id, i]))
const trophyMetaById = new Map<string, (typeof trophies)[number]>(trophies.map((t) => [t.id, t]))

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = l - c / 2
  let r = 0,
    g = 0,
    b = 0
  if (hue < 60) [r, g, b] = [c, x, 0]
  else if (hue < 120) [r, g, b] = [x, c, 0]
  else if (hue < 180) [r, g, b] = [0, c, x]
  else if (hue < 240) [r, g, b] = [0, x, c]
  else if (hue < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const hex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0')
  return '#' + hex(r) + hex(g) + hex(b)
}

export function sculptureForCategory(category: string): TrophySculptureKey {
  return categoryToSculpture[category as TrophyCategory] ?? 'open'
}

export function trophyArtworkUrl(sculpture: TrophySculptureKey): string {
  const base = import.meta.env.BASE_URL || './'
  return base + 'trophies/trophy-' + sculpture + '.webp'
}

export function trophyVisualSpec(item: TrophyArtItem, won: boolean): TrophyVisualSpec {
  const meta = trophyMetaById.get(item.id)
  const idx = trophyIndexById.get(item.id) ?? 0
  const tier = Math.max(1, Math.min(4, item.tier)) as TrophyTier
  const sculpture = sculptureForCategory(item.category)
  const accentHue = accentHues[item.id] ?? accentHues[item.category] ?? 264
  const accentHex = hslToHex(accentHue, 0.84, 0.72)
  const holo = won ? (tier === 4 ? 0.96 : tier === 3 ? 0.6 : tier === 2 ? 0.36 : 0.22) : 0.08
  return {
    id: item.id,
    title: item.title ?? meta?.title ?? item.id,
    note: item.note ?? meta?.note ?? '',
    category: item.category,
    sculpture,
    artworkUrl: trophyArtworkUrl(sculpture),
    tier,
    medalName: medalNames[tier - 1],
    medalCode: medalCodes[tier - 1],
    metalColor: medalColors[tier - 1],
    accentHue,
    accentHex,
    serial: 'NO. ' + String(idx + 1).padStart(2, '0') + ' / ' + trophies.length,
    holo,
    won,
  }
}
