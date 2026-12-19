import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Layers,
  MoveHorizontal,
  Check,
  Sparkles,
  Disc3,
  PackagePlus,
  SlidersHorizontal,
} from 'lucide-react'
import { Sky } from './Sky'
import { chime } from './sound'
import { packs, themeProgress } from './themes'
import { packSizes } from './game'
import { stockInfo, stockPacks } from './packInfo'
import { PlayerBar } from './PlayerPanel'
import type { DrawQuantity } from './library'
import { recordingIndex, openPack, useSession, update } from './session'

type ExplorerProps = {
  viewLibrary: () => void
  viewTopics: () => void
  onMarket: () => void
}

export function canOpen(quantity: DrawQuantity) {
  const { busy, pack, game } = useSession.getState()
  if (busy) return false
  if (quantity === 'all') return pack !== 'theme' && stockPacks.some((k) => game.stock[k] > 0)
  return pack === 'theme' || game.stock[pack] >= quantity
}

export function startOpening(quantity: DrawQuantity = 1) {
  if (!canOpen(quantity)) return
  if (useSession.getState().sound) chime('open')
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  void openPack(reduce ? 0 : 660, quantity)
}

export function Explorer({ viewLibrary, viewTopics, onMarket }: ExplorerProps) {
  const catalog = useSession(recordingIndex)
  const { theme, owned, busy, sound, pack: kind, game } = useSession()
  const themed = kind === 'theme'
  const available = stockPacks.filter((k) => game.stock[k] > 0)
  const id = themed ? packs.findIndex((p) => p.id === theme) : available.indexOf(kind)
  const canSwitch = themed || available.length > 1
  const fallback = available[0]
  useEffect(() => {
    // Never replace the pack halfway through its last opening or select an empty pack.
    if (!themed && id < 0 && fallback && !busy && !useSession.getState().batch.length)
      update({ pack: fallback })
  }, [id, fallback, busy, themed])
  const pack = themed ? packs[id] : stockInfo[kind]
  const totals = useMemo(() => themeProgress(catalog, owned), [catalog, owned])
  const left = themed ? totals[id].total - totals[id].count : game.stock[kind]
  const totalStock = Object.values(game.stock).reduce((sum, n) => sum + n, 0)
  const size = themed ? Math.min(packSizes.theme, left) : packSizes[kind]
  const picker = useRef<HTMLElement>(null)
  const start = useRef<{ x: number; y: number; id: number } | null>(null)
  const dragged = useRef(false)
  const [packBurst, setPackBurst] = useState<{ count: number; id: number } | null>(null)
  const burstTimer = useRef<number | null>(null)
  useEffect(
    () => () => {
      if (burstTimer.current !== null) window.clearTimeout(burstTimer.current)
    },
    [],
  )
  function notifyPacksArrived(count: number) {
    if (burstTimer.current !== null) window.clearTimeout(burstTimer.current)
    setPackBurst((prev) => ({ count, id: (prev?.id ?? 0) + 1 }))
    burstTimer.current = window.setTimeout(() => {
      setPackBurst(null)
      burstTimer.current = null
    }, 1150)
  }
  const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  useEffect(() => {
    const shelf = picker.current
    if (!shelf || themed || shelf.scrollWidth <= shelf.clientWidth) return
    const selected = shelf.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (selected) shelf.scrollLeft = selected.offsetLeft + (selected.offsetWidth - shelf.clientWidth) / 2
  }, [themed, kind, id])
  const choose = (n: number) => {
    if (busy) return
    if (themed) update({ theme: packs[(n + packs.length) % packs.length].id })
    else if (available.length) update({ pack: available[(n + available.length) % available.length] })
    if (sound) chime('select')
  }
  const open = (quantity: DrawQuantity = 1) => {
    const current = useSession.getState()
    if (!left || busy || current.pack !== kind) return
    if (quantity === 'all' && stockPacks.some((k) => current.game.stock[k] !== game.stock[k])) return
    startOpening(quantity)
  }
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (!canSwitch || document.querySelector('dialog[open], [data-modal-open="true"]') || e.altKey || e.ctrlKey || e.metaKey) return
      if (e.key === 'ArrowLeft') choose(id - 1)
      if (e.key === 'ArrowRight') choose(id + 1)
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  })
  function tilt(e: PointerEvent<HTMLButtonElement>) {
    if (start.current?.id === e.pointerId) {
      const delta = e.clientX - start.current.x
      const dy = Math.abs(e.clientY - start.current.y)
      const amount = Math.abs(delta) > dy ? Math.min(1, Math.abs(delta) / 55) : 0
      if (Math.abs(delta) > 7 || Math.abs(e.clientY - start.current.y) > 7) dragged.current = true
      const foil = e.currentTarget
      foil.style.setProperty('--pull', String(amount))
      foil.style.setProperty('--side', delta < 0 ? '-1' : '1')
      if (amount === 1) {
        start.current = null
        open()
      }
      return
    }
    if (e.pointerType !== 'mouse' || reduced()) return
    const rect = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - rect.x) / rect.width,
      y = (e.clientY - rect.y) / rect.height
    e.currentTarget.style.setProperty('--rx', 5 - y * 10 + 'deg')
    e.currentTarget.style.setProperty('--ry', x * 14 - 7 + 'deg')
  }
  return (
    <main className={themed ? 'explorer' : 'explorer stock-stage'} style={{ '--tint': pack.tint, '--hue': pack.hue + 'deg' } as CSSProperties}>
      <PlayerBar onPacksArrived={notifyPacksArrived} />
      <div className="stage">
        <Sky />
        <div className="pedestal" aria-hidden="true">
          <div />
          <i />
          <b />
        </div>
        <button
          aria-label="上一个卡包"
          hidden={!canSwitch}
          disabled={busy || !canSwitch}
          className="prev arrow"
          onClick={() => choose(id - 1)}
        >
          <ChevronLeft />
        </button>
        {!themed && !left && !busy ? (
          <button className="empty-pack" onClick={onMarket}>
            <PackagePlus size={42} />
            <strong>暂无卡包</strong>
            <span>前往市场</span>
          </button>
        ) : (
          <div key={themed ? theme : kind} className="pack-frame">
            <button
              className={'foil' + (busy ? ' tear' : '')}
              disabled={busy || !left}
              aria-label={'打开' + pack.label + '包'}
              onClick={(e) => {
                if (!e.detail || !dragged.current) open()
              }}
              onPointerMove={tilt}
              onPointerLeave={(e) => {
                e.currentTarget.style.removeProperty('--rx')
                e.currentTarget.style.removeProperty('--ry')
              }}
              onPointerDown={(e) => {
                if (e.button !== 0 || !e.isPrimary || busy || !left) return
                start.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
                dragged.current = false
                e.currentTarget.setPointerCapture(e.pointerId)
              }}
              onPointerCancel={() => {
                start.current = null
                dragged.current = true
              }}
              onLostPointerCapture={(e) => {
                if (start.current?.id === e.pointerId) {
                  start.current = null
                  dragged.current = true
                }
                e.currentTarget.style.removeProperty('--pull')
                e.currentTarget.style.removeProperty('--side')
              }}
              onPointerUp={(e) => {
                if (start.current?.id !== e.pointerId) return
                const dx = Math.abs(e.clientX - start.current.x)
                const dy = Math.abs(e.clientY - start.current.y)
                start.current = null
                if (dx > 7 || dy > 7) dragged.current = true
                if (dx >= 55 && dx > dy) open()
              }}
            >
              <span className="wrapper">
                <span className="foil-body">
                  <img src="./pack.webp" alt="" draggable="false" />
                </span>
                <span className="seal">
                  <img src="./pack.webp" alt="" draggable="false" />
                </span>
                <i className="foil-light" />
                <i className="seam" aria-hidden="true" />
              </span>
            </button>
            <span className="burst" aria-hidden="true" />
            {busy && (
              <span className="release-wave" aria-hidden="true">
                {Array.from({ length: 16 }, (_, i) => (
                  <i
                    key={i}
                    style={
                      { '--ray': i * 22.5 + 'deg', '--length': 48 + ((i * 29) % 38) + '%' } as CSSProperties
                    }
                  />
                ))}
              </span>
            )}
          </div>
        )}
        <button
          aria-label="下一个卡包"
          hidden={!canSwitch}
          disabled={busy || !canSwitch}
          className="next arrow"
          onClick={() => choose(id + 1)}
        >
          <ChevronRight />
        </button>
      </div>
      {!themed && (left > 0 || busy) && (
        <button className="tear-hint" disabled={busy} onClick={() => open()} aria-label="拆开卡包">
          <MoveHorizontal size={17} />
          {busy ? '正在拆包…' : '轻点卡包或横划封口'}
        </button>
      )}
      {themed && (
        <div className="pack-details" aria-live="polite">
          <h1>
            <i />
            {pack.label}包<i />
          </h1>
          <div className="pack-meta">
            <Layers size={16} /> {!left ? '已集齐' : '每包 ' + size + ' 张'}
            <span className="separator" />
            {left ? <>剩余 <b>{left}</b> 张录音</> : <>全部 {totals[id].total} 张已收录</>}
          </div>
          <div className="pack-actions">
            <button
              className="cta"
              disabled={busy}
              onClick={() => (left ? open() : viewLibrary())}
            >
              {left ? <Sparkles size={20} fill="currentColor" /> : <Disc3 size={20} />}
              {busy ? '正在拆包…' : left ? '拆开卡包' : '查看图鉴'}
            </button>
            <button className="secondary" disabled={busy} onClick={viewTopics}>
              <SlidersHorizontal size={17} /> 组合专题
            </button>
          </div>
        </div>
      )}
      <div className="shelf-switch" role="group" aria-label="选择卡包来源">
        <button
          data-chest-target="packs"
          className={packBurst ? 'pack-target pack-receiving' : 'pack-target'}
          disabled={busy}
          aria-pressed={!themed}
          onClick={() => {
            if (themed) update({ pack: fallback ?? 'basic' })
          }}
        >
          我的卡包 <b>{totalStock}</b>
          {packBurst && (
            <span key={packBurst.id} className="pack-arrive-badge" aria-hidden="true">
              +{packBurst.count} 包
            </span>
          )}
        </button>
        <button disabled={busy} aria-pressed={themed} onClick={() => update({ pack: 'theme' })}>
          录音专题{' '}
          <b>
            {totals[0].count}/{totals[0].total}
          </b>
        </button>
        {!themed && <span className="opened-count">已拆 {game.opened} 包</span>}
      </div>
      <section ref={picker} className="pack-picker" aria-label="选择卡包">
        {!themed
          ? available.map((k, i) => {
              const p = stockInfo[k]
              return (
                <button
                  key={k}
                  className="mini"
                  style={{ '--color': p.tint, '--angle': p.hue + 'deg' } as CSSProperties}
                  aria-pressed={kind === k}
                  aria-label={p.label + '包 · ' + packSizes[k] + ' 张卡 · ×' + game.stock[k]}
                  onClick={() => choose(i)}
                  disabled={busy}
                >
                  <img src="./pack.webp" draggable="false" alt="" />
                  <span className="stock-badge">×{game.stock[k]}</span>
                  <strong>{p.label}包</strong>
                </button>
              )
            })
          : packs.map((p, i) => {
              const { count, total } = totals[i]
              return (
                <button
                  key={p.id}
                  className="mini"
                  style={{ '--color': p.tint, '--angle': p.hue + 'deg' } as CSSProperties}
                  aria-pressed={theme === p.id}
                  onClick={() => choose(i)}
                  disabled={busy}
                >
                  <img src="./pack.webp" draggable="false" alt="" />
                  <span className="mini-info">
                    <strong>{p.label}</strong>
                    <span>
                      {count === total ? (
                        <>
                          <Check size={14} />
                          已集齐
                        </>
                      ) : (
                        <>
                          {count}
                          <small> / {total}</small>
                        </>
                      )}
                    </span>
                  </span>
                </button>
              )
            })}
      </section>
      {!themed && (left > 0 || busy) && (
        <div className="stock-actions">
          <div aria-live="polite">
            <strong>{pack.label}包</strong>
            <span>
              每包 {size} 张{!themed && 'tag' in pack ? ' · ' + pack.tag : ''}
            </span>
          </div>
          <button
            className="cta open-stock"
            disabled={busy}
            onClick={() => open('all')}
            aria-label={'打开所有包，剩余 ' + totalStock + ' 包'}
          >
            <Layers size={18} />
            {busy ? '正在拆包…' : '打开所有包'}
            <b>剩余 {totalStock} 包</b>
          </button>
        </div>
      )}
    </main>
  )
}
