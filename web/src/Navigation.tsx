import { BookOpen, Disc3, House, LibraryBig, ShoppingBag, Trophy } from 'lucide-react'

export type Page = 'packs' | 'collection' | 'albums' | 'room' | 'trophies' | 'supply'

const primary = [
  ['packs', '主页', House],
  ['collection', '图鉴', BookOpen],
  ['trophies', '奖杯', Trophy],
  ['supply', '市场', ShoppingBag],
] as const
const gallery = [
  ['collection', '收藏图鉴', BookOpen],
  ['albums', '专辑图鉴', Disc3],
  ['room', '收藏室', LibraryBig],
] as const

type Props = {
  page: Page
  go: (page: Page) => void
  busy: boolean
  reward: boolean
  marketCount?: number
}

export function GameNav({ page, go, busy, reward, marketCount = 0 }: Props) {
  const active = page === 'albums' || page === 'room' ? 'collection' : page
  return (
    <nav className="game-nav" aria-label="游戏导航">
      {primary.map(([id, title, Icon]) => (
        <button key={id} disabled={busy} aria-current={active === id ? 'page' : undefined} onClick={() => go(id)}>
          <Icon aria-hidden="true" data-trophy-dock={id === 'trophies' ? '' : undefined} />
          {title}
          {id === 'collection' && reward && <i className="nav-dot" aria-hidden="true" />}
          {id === 'supply' && marketCount > 0 && (
            <span className="nav-badge" aria-label={'市场有 ' + marketCount + ' 项可领取'}>
              {marketCount}
            </span>
          )}
        </button>
      ))}
    </nav>
  )
}

export function GalleryNav({ page, go, busy, reward }: Props) {
  if (!gallery.some(([id]) => id === page)) return null
  return (
    <nav className="gallery-nav" aria-label="图鉴栏目">
      {gallery.map(([id, title, Icon]) => (
        <button key={id} disabled={busy} aria-current={id === page ? 'page' : undefined} onClick={() => go(id)}>
          <Icon aria-hidden="true" />
          {title}
          {id === 'albums' && reward && <i className="reward-dot" aria-label="有可用自选" />}
        </button>
      ))}
    </nav>
  )
}
