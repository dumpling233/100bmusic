import { memo, type CSSProperties } from 'react'
import { trophyVisualSpec, type TrophyArtItem } from './trophyVisual'

export const TrophyArt = memo(function TrophyArt({
  item,
  won,
  large = false,
}: {
  item: TrophyArtItem
  won: boolean
  large?: boolean
}) {
  const spec = trophyVisualSpec(item, won)
  const maskUrl = `url("${spec.artworkUrl}")`
  return (
    <span
      className={
        'trophy-art' +
        (won ? ' is-won' : ' is-locked') +
        (large ? ' is-large' : '') +
        ' tier-' +
        spec.tier
      }
      aria-hidden="true"
      data-sculpture={spec.sculpture}
      data-tier={spec.tier}
      data-won={won ? 'true' : 'false'}
      style={
        {
          '--trophy-mask': maskUrl,
          '--trophy-accent': spec.accentHex,
          '--metal': spec.metalColor,
        } as CSSProperties
      }
    >
      {won && spec.tier >= 3 && <span className="trophy-art-orbit" />}
      {won && spec.tier === 4 && <span className="trophy-art-orbit is-second" />}
      <img
        className="trophy-art-img"
        src={spec.artworkUrl}
        alt=""
        draggable={false}
        decoding="async"
        loading={large ? 'eager' : 'lazy'}
      />
      <span className="trophy-art-sheen" />
      <span className="trophy-art-gems" data-count={spec.tier}>
        {Array.from({ length: spec.tier }, (_, i) => (
          <i key={i} />
        ))}
      </span>
    </span>
  )
})
