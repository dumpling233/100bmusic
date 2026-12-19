import { memo } from 'react'
import { Artwork } from './Artwork'
import { CardFace } from './CardFace'
import { Heart, LockKeyhole, Disc3 } from 'lucide-react'
import { packs } from './themes'
import type { Recording } from './library'
import type { Rarity } from './game'
import { colors } from './packInfo'

export const Card = memo(function Card({
  record,
  favorite,
  locked,
  rarity: earnedRarity,
  thumb = false,
  eager = false,
}: {
  record: Recording
  favorite?: boolean
  locked?: boolean
  rarity?: Rarity
  thumb?: boolean
  eager?: boolean
}) {
  const rarity = locked ? undefined : earnedRarity
  const lockedTier = locked ? record.tier : undefined
  const color = rarity ? colors[rarity] : lockedTier ? colors[lockedTier] : packs.find((p) => p.id === record.themes[0])!.tint
  return (
    <CardFace className={'music-card' + (locked ? ' locked' : '')} grade={rarity} color={color}>
      <div className="card-meta">
        <span>
          {rarity ? (
            <b className="card-rank">{rarity}</b>
          ) : lockedTier ? (
            <b className="card-rank locked-tier" data-tier={lockedTier}>
              {lockedTier}
            </b>
          ) : (
            <Disc3 />
          )}
          {record.version}
        </span>
        {locked ? (
          <LockKeyhole />
        ) : favorite ? (
          <Heart fill="#f59dc9" color="#f59dc9" />
        ) : (
          <span>{record.year}</span>
        )}
      </div>
      <div className="sleeve-box">
        <div className="vinyl" />
        <Artwork release={record} thumb={thumb} eager={eager} />
      </div>
      <div className="card-text">
        <strong title={record.title} className={record.title.length > 15 ? 'long' : ''}>
          {record.title}
        </strong>
        <span title={record.artist}>{record.artist}</span>
      </div>
      <div className="card-foot">
        <span title={record.album}>
          #{String(record.track).padStart(2, '0')} · {record.album}
        </span>
        <i />
      </div>
    </CardFace>
  )
})

export const CardBack = memo(function CardBack({ index }: { index: number }) {
  return (
    <CardFace className="card-back" color="#c8a8ff">
      <div className="card-back-frame">
        <b>100B MUSIC</b>
        <div className="vinyl" />
        <span>点击翻开 · {String(index + 1).padStart(2, '0')}</span>
      </div>
    </CardFace>
  )
})
