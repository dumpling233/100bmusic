import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Rotate3d, X } from 'lucide-react'
import { notify } from './notifications'
import { Trophy3D } from './Trophy3D'
import { TrophyArt } from './TrophyArt'
import type { TrophyPose } from './trophyMesh3d'
import { medalColors, medalNames, trophyVisualSpec } from './trophyVisual'
import type { Trophy, trophyParts, trophyProgress } from './trophies'
import { useSession } from './session'
import { chime } from './sound'

type Progress = ReturnType<typeof trophyProgress>
export type Award = { item: Trophy; won: boolean; progress: Progress }
export type OriginPose = { pose: TrophyPose; phaseOffset: number; live: boolean }

export function ProgressTrack({ progress: { current, target, unit } }: { progress: Progress }) {
  return (
    <span className="trophy-progress-row">
      <span
        className="trophy-meter"
        role="progressbar"
        aria-label="达成进度"
        aria-valuemin={0}
        aria-valuenow={current}
        aria-valuemax={target}
        aria-valuetext={current + ' / ' + target + ' ' + unit}
      >
        <i style={{ width: (current / target) * 100 + '%' }} />
      </span>
      <span className="trophy-ratio">
        {current} / {target} {unit}
      </span>
    </span>
  )
}

const reduced = '(prefers-reduced-motion: reduce)'

export function trophyStyle(item: Trophy) {
  const spec = trophyVisualSpec(item, true)
  return {
    '--metal': medalColors[item.tier - 1],
    '--trophy-accent': spec.accentHex,
  } as CSSProperties
}

function travelTo(art: HTMLElement, target: Element | null) {
  if (!target?.isConnected) return null
  const end = target.getBoundingClientRect()
  if (!end.width || end.bottom <= 0 || end.top >= window.innerHeight) return null
  const start = art.getBoundingClientRect()
  if (!start.width) return null
  const dx = end.left - start.left + (end.width - start.width) / 2
  const dy = end.top - start.top + (end.height - start.height) / 2
  return `translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0) scale(${(end.width / start.width).toFixed(5)})`
}

function shellTravelTo(sceneEl: HTMLElement, target: Element | null) {
  if (!target?.isConnected) return null
  const end = target.getBoundingClientRect()
  if (!end.width || !end.height || end.bottom <= 0 || end.top >= window.innerHeight) return null
  const start = sceneEl.getBoundingClientRect()
  if (!start.width || !start.height) return null
  const dx = end.left - start.left + (end.width - start.width) / 2
  const dy = end.top - start.top + (end.height - start.height) / 2
  const sx = end.width / start.width
  const sy = end.height / start.height
  return `translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0) scale(${sx.toFixed(5)},${sy.toFixed(5)})`
}

const ENTER_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
const RETURN_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'

export function AwardStage({
  entries,
  origin,
  originPose = null,
  onClosingStart,
  onBeforeReveal,
  parts = [],
  close,
}: {
  entries: Award[]
  origin?: HTMLButtonElement
  originPose?: OriginPose | null
  onClosingStart?: () => void
  onBeforeReveal?: () => void
  parts?: ReturnType<typeof trophyParts>
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const sceneRef = useRef<HTMLElement>(null)
  const shellRef = useRef<HTMLDivElement>(null)
  const slot = useRef<HTMLDivElement>(null)
  const figure = useRef<HTMLDivElement>(null)
  const flight = useRef<Animation | null>(null)
  const shellFlight = useRef<Animation | null>(null)
  const exitTimer = useRef<number | undefined>(undefined)
  const closing = useRef(false)
  const revealedRef = useRef(false)
  const finish = useRef(close)
  finish.current = close
  const beforeRevealRef = useRef(onBeforeReveal)
  beforeRevealRef.current = onBeforeReveal
  const [index, setIndex] = useState(0)
  const [studying, setStudying] = useState(false)
  const [returning, setReturning] = useState(false)
  const celebration = !origin
  const { item, won, progress } = entries[index]
  const spec = trophyVisualSpec(item, won)
  const celebrationKey = entries.map((entry) => entry.item.id).join(',')

  const paintOriginOnce = () => {
    if (revealedRef.current) return
    revealedRef.current = true
    beforeRevealRef.current?.()
  }

  // Fire unified floating top XP notification ONLY when newly unlocking trophy(ies) (celebration mode)
  useEffect(() => {
    if (!celebration || !entries.length) return
    if (entries.length === 1) {
      const earned = entries[0].item
      notify({
        kind: 'trophy',
        title: '获得奖杯 · ' + earned.title,
        detail: '+' + earned.xp + ' XP',
        dedupeKey: 'trophy-award-' + earned.id,
      })
      return
    }
    const lead = entries[0].item
    const totalXp = entries.reduce((sum, entry) => sum + entry.item.xp, 0)
    notify({
      kind: 'trophy',
      title: '获得奖杯 · ' + lead.title + ' 等 ' + entries.length + ' 枚',
      detail: '+' + totalXp + ' XP',
      dedupeKey: 'trophy-award-batch-' + celebrationKey,
    })
  }, [celebration, celebrationKey])

  useLayoutEffect(() => {
    const modal = dialog.current!
    const source = origin?.querySelector<HTMLElement>('.award-source')
    const previous = origin ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
    revealedRef.current = false
    if (origin) {
      // Clear any active mouse tilt before measuring resting origin coordinates so open/close land at 0px delta
      origin.style.removeProperty('--rx')
      origin.style.removeProperty('--ry')
      origin.style.removeProperty('--mx')
      origin.style.removeProperty('--my')
      origin.classList.add('is-stage-origin')
    }
    modal.showModal()
    if (source) source.style.visibility = 'hidden'
    const media = window.matchMedia?.(reduced)
    const skip = () => {
      if (!media?.matches) return
      flight.current?.cancel()
      shellFlight.current?.cancel()
      if (closing.current) {
        paintOriginOnce()
        finish.current()
      }
    }
    media?.addEventListener?.('change', skip)
    return () => {
      media?.removeEventListener?.('change', skip)
      window.clearTimeout(exitTimer.current)
      flight.current?.cancel()
      shellFlight.current?.cancel()
      paintOriginOnce()
      if (origin) origin.classList.remove('is-stage-origin')
      if (source) source.style.visibility = ''
      modal.close()
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [origin])

  useLayoutEffect(() => {
    const art = figure.current!
    const modal = dialog.current!
    if (window.matchMedia?.(reduced).matches || !art.animate) return

    if (origin) {
      // Whole-card + live 3D trophy synchronized one-shot expansion from clicked shelf card / focus banner
      const start = travelTo(slot.current!, origin.querySelector('.award-source'))
      const shellStart = sceneRef.current ? shellTravelTo(sceneRef.current, origin) : null
      const enter = art.animate(
        [
          { transform: start || 'translateY(32px) scale(.5)', opacity: start ? 1 : 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 440, easing: ENTER_EASE },
      )
      flight.current = enter

      let sEnter: Animation | null = null
      if (shellStart && shellRef.current?.animate) {
        modal.classList.add('has-shell-morph')
        sEnter = shellRef.current.animate(
          [
            { transform: shellStart, opacity: 0.96 },
            { transform: 'none', opacity: 1 },
          ],
          { duration: 440, easing: ENTER_EASE },
        )
        shellFlight.current = sEnter
      }
      return () => {
        enter.cancel()
        sEnter?.cancel()
      }
    }

    // Celebration entrance (no origin card)
    const enter = art.animate(
      [
        { transform: 'translateY(45px) scale(.35) rotateY(-145deg)', opacity: 0 },
        { transform: 'translateY(-6px) scale(1.06) rotateY(12deg)', opacity: 1, offset: 0.76 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 760, easing: 'cubic-bezier(.19,.73,.24,1)' },
    )
    flight.current = enter
    return () => enter.cancel()
  }, [origin, index])

  function dismiss() {
    if (closing.current) return
    closing.current = true
    setReturning(true)
    onClosingStart?.()
    const modal = dialog.current!
    const art = figure.current!
    if (window.matchMedia?.(reduced).matches || !art.animate) {
      paintOriginOnce()
      return finish.current()
    }
    const destination = origin?.querySelector('.award-source') ?? document.querySelector('[data-trophy-dock]')
    const end = travelTo(slot.current!, destination)
    // 用户在升起途中关闭时，保留这一帧的位置和角度。
    const { transform, opacity } = getComputedStyle(art)
    const shellEl = shellRef.current
    const shellComputed = origin && shellEl ? getComputedStyle(shellEl) : null
    flight.current?.cancel()
    shellFlight.current?.cancel()
    modal.classList.add('is-leaving')

    const complete = () => {
      window.clearTimeout(exitTimer.current)
      paintOriginOnce()
      finish.current()
    }

    if (origin) {
      const shellEnd = sceneRef.current ? shellTravelTo(sceneRef.current, origin) : null
      const exit = art.animate(
        [
          { transform, opacity },
          { transform: end || 'scale(.82)', opacity: end ? 1 : 0 },
        ],
        { duration: 360, easing: RETURN_EASE, fill: 'forwards' },
      )
      flight.current = exit

      if (shellEnd && shellEl?.animate && shellComputed) {
        modal.classList.add('is-shell-returning')
        shellFlight.current = shellEl.animate(
          [
            { transform: shellComputed.transform, opacity: shellComputed.opacity },
            { transform: shellEnd, opacity: 0.94 },
          ],
          { duration: 360, easing: RETURN_EASE, fill: 'forwards' },
        )
      }

      // 后台标签页或浏览器取消合成动画时，也要释放模态焦点。
      exitTimer.current = window.setTimeout(complete, 460)
      exit.onfinish = complete
      return
    }

    const exit = art.animate(
      [
        { transform, opacity },
        { transform: end || 'scale(.8)', opacity: 0 },
      ],
      { duration: 340, easing: 'cubic-bezier(.5,0,.34,1)', fill: 'forwards' },
    )
    flight.current = exit
    exitTimer.current = window.setTimeout(complete, 460)
    exit.onfinish = complete
  }

  useEffect(() => {
    if (!celebration || studying) return
    const sound = window.setTimeout(() => {
      if (!closing.current && useSession.getState().sound) chime('flip', 'UR')
    }, 240)
    const end = window.setTimeout(dismiss, 4600)
    return () => {
      window.clearTimeout(sound)
      window.clearTimeout(end)
    }
  }, [celebration, studying])

  return createPortal(
    <dialog
      ref={dialog}
      className={'award-theatre tier-' + item.tier + (won ? ' is-won' : ' is-locked')}
      aria-label={celebration ? '获得奖杯' : '奖杯详情'}
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Tab') setStudying(true)
      }}
      style={trophyStyle(item)}
    >
      <section ref={sceneRef} className="award-scene" onPointerDown={() => setStudying(true)}>
        <div ref={shellRef} className="award-shell" aria-hidden="true" />
        <span className="trophy-stage-reticle" aria-hidden="true">
          <i className="reticle-corner reticle-tl" />
          <i className="reticle-corner reticle-tr" />
          <i className="reticle-corner reticle-bl" />
          <i className="reticle-corner reticle-br" />
        </span>
        <button type="button" className="icon-btn award-close" onClick={dismiss} aria-label="关闭">
          <X size={20} />
        </button>
        <div className="award-scene-caption">
          {celebration ? '获得奖杯' : won ? '已达成' : '进行中'}
          {celebration && entries.length > 1 && ' ×' + entries.length}
        </div>
        <div className="award-plinth award-scene-light">
          <div className="award-slot" ref={slot}>
            <div className="award-figure" ref={figure}>
              <Trophy3D
                item={item}
                won={won}
                slot="trophy-stage"
                interactive
                instant={!!origin}
                celebrate={celebration}
                phaseOffset={originPose?.phaseOffset}
                initialPose={originPose?.live ? originPose.pose : null}
                returning={returning}
                returnToLive={!!originPose?.live}
                onInteract={() => setStudying(true)}
              />
            </div>
          </div>
        </div>
        <div className="award-drag-hint" aria-hidden="true">
          <Rotate3d size={13} />
          拖拽 360° 旋转观赏
        </div>
        <div className="award-description" key={item.id} aria-live="polite">
          <span className="award-eyebrow">
            {item.category} · {medalNames[item.tier - 1]}奖杯 · {spec.serial}
          </span>
          <h2>{item.title}</h2>
          <p>{item.note}</p>
          <ProgressTrack progress={progress} />
          {!won && item.category === '包种' && <p className="award-fine">分包种次数自本次升级后累计</p>}
          {parts.length > 0 && (
            <ul className="award-parts" aria-label="分项进度" tabIndex={0}>
              {parts.map((part) => (
                <li key={part.label} className={part.current >= part.target ? 'is-done' : ''}>
                  {part.label}{' '}
                  <b>
                    {part.current}/{part.target}
                  </b>
                </li>
              ))}
            </ul>
          )}
        </div>
        {entries.length > 1 && (
          <div className="award-choices" role="group" aria-label="本次获得的奖杯">
            {entries.map(({ item: other }, n) => (
              <button
                key={other.id}
                type="button"
                disabled={closing.current}
                aria-pressed={n === index}
                aria-label={other.title}
                onClick={() => {
                  if (!closing.current) {
                    setStudying(true)
                    setIndex(n)
                  }
                }}
              >
                <TrophyArt item={other} won />
              </button>
            ))}
          </div>
        )}
        <button type="button" className="award-return" onClick={dismiss}>
          {celebration ? '继续' : '返回奖杯架'}
        </button>
      </section>
    </dialog>,
    document.body,
  )
}
