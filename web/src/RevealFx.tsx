import { memo } from 'react'
import type { Rarity } from './game'
import { colors } from './packInfo'
import './reveal-fx.css'

// Anchored to the foil rim, clear of the title, like button and playback controls.
const glints = [
  [12, 4],
  [137, 63],
  [4, 151],
  [123, 197],
  [90, 1],
  [3, 73],
  [136, 169],
  [138, 25],
  [44, 198],
  [1, 111],
]

export const RevealFx = memo(function RevealFx({ rarity }: { rarity: Rarity }) {
  if (rarity === 'N' || rarity === 'UC' || rarity === 'R') return null
  const count = { SR: 4, SSR: 6, UR: 8, SP: 9, SSP: 10, SEC: 10 }[rarity]
  return (
    <div className="reveal-fx" data-grade={rarity} aria-hidden="true" style={{ color: colors[rarity] }}>
      <svg viewBox="0 0 140 200">
        {glints.slice(0, count).map(([x, y], i) => (
          <g key={i} transform={'translate(' + x + ' ' + y + ')'}>
            <path
              d="M0 -10 Q1 -1 7 0 Q1 1 0 10 Q-1 1 -7 0 Q-1 -1 0 -10Z"
              style={{ animationDelay: 240 + ((i * 137) % 500) + 'ms' }}
            />
          </g>
        ))}
      </svg>
    </div>
  )
})
