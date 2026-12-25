import { memo, useEffect, useId, useRef } from 'react'
import { drawDust } from './skyField'

// 坐标使用舞台百分比，第三项为星光直径。两层星尘以不同的方向和速度漂浮。
const farStars = [[10, 31, 16], [68, 16, 12], [78, 37, 16], [33, 59, 14], [18, 57, 12], [53, 12, 11]]
const nearStars = [[28, 21, 24], [82, 64, 20], [66, 57, 23], [7, 43, 14], [92, 27, 14]]

function observeSky(sky: HTMLDivElement) {
  const layers = sky.querySelectorAll<HTMLElement>('.sky-layer')
  const dust = sky.querySelectorAll('canvas')
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  let width = 0
  let height = 0
  let visible = true
  let frame: number | undefined
  let x = 0
  let y = 0

  // 两张画布尺寸相同。只观察一张，避免两次布局通知触发重复绘制。
  const size = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = dust[0]
    if (width === clientWidth && height === clientHeight) return
    width = clientWidth
    height = clientHeight
    dust.forEach((canvas, i) => drawDust(canvas, i === 1))
  })
  size.observe(dust[0])

  function cancel() {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
  }
  function isDialogOpen() {
    return !!document.querySelector('dialog[open]')
  }
  function sync() {
    const paused = !visible || document.hidden || isDialogOpen()
    sky.toggleAttribute('data-paused', paused)
    if (paused) cancel()
  }
  const viewport = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting
    sync()
  })
  viewport?.observe(sky)
  sync()

  // 持续动效交给 CSS。只有鼠标移动时才为两层视差安排一次更新。
  function move(e: PointerEvent) {
    if (e.pointerType !== 'mouse' || !visible || document.hidden || motion?.matches || isDialogOpen()) return
    if (e.target instanceof Element && e.target.closest('dialog, [data-modal-open="true"]')) return
    x = (0.5 - e.clientX / window.innerWidth) * 20
    y = (0.5 - e.clientY / window.innerHeight) * 14
    frame ??= requestAnimationFrame(() => {
      frame = undefined
      if (!visible || document.hidden || isDialogOpen()) return
      layers[0].style.transform = `translate3d(${x * 0.35}px, ${y * 0.35}px, 0)`
      layers[1].style.transform = `translate3d(${x}px, ${y}px, 0)`
    })
  }
  function center() {
    cancel()
    layers.forEach((layer) => layer.style.removeProperty('transform'))
  }
  window.addEventListener('pointermove', move, { passive: true })
  window.addEventListener('blur', center)
  document.addEventListener('pointerleave', center)
  document.addEventListener('visibilitychange', sync)
  motion?.addEventListener?.('change', center)
  return () => {
    cancel()
    size.disconnect()
    viewport?.disconnect()
    window.removeEventListener('pointermove', move)
    window.removeEventListener('blur', center)
    document.removeEventListener('pointerleave', center)
    document.removeEventListener('visibilitychange', sync)
    motion?.removeEventListener?.('change', center)
  }
}

function Note({ double = false }: { double?: boolean }) {
  const id = useId()
  const shape = double
    ? 'M24 23 Q24 20 27 19 L67 7 Q71 6 71 10 L71 54 C71 69 47 74 47 61 C47 52 59 48 64 49 L64 24 L31 34 L31 66 C31 80 7 85 7 72 C7 63 18 59 24 60Z'
    : 'M34 13 Q34 6 40 8 C44 22 73 19 62 45 C59 34 49 35 43 30 L43 60 C43 78 13 83 13 68 C13 58 26 52 34 53Z'
  return (
    <svg viewBox="0 0 82 88" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" x2=".8" y1=".1" y2=".9">
          <stop stopColor="#ffffff" />
          <stop offset=".24" stopColor="#baadfe" />
          <stop offset=".43" stopColor="#8c69e7" />
          <stop offset=".68" stopColor="#df9afa" />
          <stop offset=".8" stopColor="#a774e8" />
          <stop offset="1" stopColor="#52398c" />
        </linearGradient>
      </defs>
      <path d={shape} transform="translate(2 2)" fill="#653cb5" />
      <path d={shape} fill={'url(#' + id + ')'} stroke="#ded0ff" strokeWidth=".65" />
    </svg>
  )
}

function Stars({ points }: { points: number[][] }) {
  return points.map(([x, y, size], i) => (
    <i
      className="sky-star"
      key={x}
      style={{
        left: x + '%',
        top: y + '%',
        width: size,
        animationDelay: -i * 2.8 + 's',
        animationDuration: 8 + (size % 5) + 's',
      }}
    />
  ))
}

export const Sky = memo(function Sky() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => observeSky(ref.current!), [])
  return (
    <div className="sky" ref={ref} aria-hidden="true">
      <div className="sky-layer">
        <canvas />
        <Stars points={farStars} />
        <span className="note note-b"><Note /></span>
        <span className="note note-c"><Note /></span>
      </div>
      <div className="sky-layer near">
        <canvas />
        <Stars points={nearStars} />
        <span className="note note-a"><Note double /></span>
        <span className="note note-d"><Note double /></span>
        <i className="sky-meteor" />
      </div>
    </div>
  )
})
