import type { CSSProperties, PointerEvent, ReactNode } from 'react'
import type { Rarity } from './game'
import './card-face.css'

const inspectionMedia = '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'

function position(value: number) {
  return Math.min(1, Math.max(0, value)).toFixed(3)
}

const inspectableFrameSelector =
  '.face[aria-hidden="false"], .face[aria-hidden="false"] > .face-content, .back:enabled, .detail-card, .catalog-item, .mel-grid article, .mel-card-btn, .showcase-wall li'

function reflect({ currentTarget: card, clientX, clientY, pointerType }: PointerEvent<HTMLDivElement>) {
  // 以静止的父容器为参照，避免卡片倾斜后自身边界变化导致抖动。
  const frame = card.parentElement
  if (
    pointerType !== 'mouse' ||
    !frame?.matches(inspectableFrameSelector) ||
    frame.closest('[data-dragging="true"], .dealt-slot[data-fan-rel]:not([data-fan-rel="0"])')
  ) {
    return
  }
  const entering = !card.hasAttribute('data-inspecting')
  if (entering && !window.matchMedia?.(inspectionMedia).matches) return
  const { left, top, width, height } = frame.getBoundingClientRect()
  if (!width || !height) return
  if (entering) card.dataset.inspecting = ''
  card.style.setProperty('--light-x', position((clientX - left) / width))
  card.style.setProperty('--light-y', position((clientY - top) / height))
}

function settle({ currentTarget: card }: PointerEvent<HTMLDivElement>) {
  if (!card.hasAttribute('data-inspecting')) return
  delete card.dataset.inspecting
  card.style.removeProperty('--light-x')
  card.style.removeProperty('--light-y')
}

export function CardFace({
  className,
  grade,
  color,
  children,
}: {
  className: string
  grade?: Rarity
  color: string
  children: ReactNode
}) {
  return (
    <div
      className={className}
      data-grade={grade}
      style={{ '--card-color': color } as CSSProperties}
      onPointerMove={reflect}
      onPointerLeave={settle}
      onPointerCancel={settle}
    >
      {children}
      <span className="card-laminate" aria-hidden="true" />
    </div>
  )
}
