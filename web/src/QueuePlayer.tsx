import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, Disc3, ListMusic, Music2, Play, SkipBack, SkipForward, Square } from 'lucide-react'
import { Artwork } from './Artwork'
import { Listening } from './Listening'
import { WaveArt } from './Melodies'
import { Modal } from './Modal'
import { melodyDuration, playMelody } from './melody'
import { itemKey } from './playlist'
import { useRecordings } from './RecordingData'
import { fillTracks, type Track } from './tracks'
import './queue-player.css'

type Cursor = { index: number; mode: 'start' | 'confirm' | 'stopped' | 'failed' | 'ended' }

function melodyStatus(mode: Cursor['mode'], next?: Track) {
  if (mode === 'failed') return '播放失败，请重试或切换曲目。'
  if (mode === 'ended') return '播放完毕'
  if (mode === 'stopped') return '已停止播放'
  if (next && !next.melody) return '本段结束后，下一首录音需点击试听。'
  return next ? '正在连续播放本地旋律' : '正在播放本地旋律'
}

function formatClock(sec: number) {
  const s = Math.max(0, Math.floor(sec))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

export function QueuePlayer({
  tracks,
  start,
  close,
}: {
  tracks: Track[]
  start: number
  close: () => void
}) {
  const [{ index, mode }, setCursor] = useState<Cursor>({ index: tracks[start] ? start : 0, mode: 'start' })
  const [showList, setShowList] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)
  const drawerRef = useRef<HTMLOListElement>(null)
  const selected = tracks[index]
  const { records, status } = useRecordings(selected?.pending ? [selected.pending.entry] : [])
  const current = selected && fillTracks([selected], records)[0]
  const next = tracks[index + 1]
  const melody = current?.melody
  const melodyLen = melody ? melodyDuration(melody) : 0
  const playing = !!melody && mode === 'start'

  useLayoutEffect(() => {
    if (!playing || !melody) return
    let active = true
    const stop = playMelody(melody, (failed, completed) => {
      if (!active) return
      if (completed && next) {
        // 连播只继续本地合成，切到真实录音时由用户决定是否联网。
        setCursor({ index: index + 1, mode: next.melody ? 'start' : 'confirm' })
      } else {
        setCursor({ index, mode: failed ? 'failed' : completed ? 'ended' : 'stopped' })
      }
    })
    return () => {
      active = false
      stop()
    }
  }, [playing, melody, index, next])

  useEffect(() => {
    if (!melody) {
      setElapsedSec(0)
      return
    }
    if (mode === 'ended') {
      setElapsedSec(melodyLen)
      return
    }
    if (!playing) {
      setElapsedSec(0)
      return
    }
    setElapsedSec(0)
    const startedAt = performance.now()
    let raf = 0
    let alive = true
    const tick = () => {
      if (!alive) return
      const nextSec = Math.min(melodyLen, (performance.now() - startedAt) / 1000)
      setElapsedSec(nextSec)
      if (nextSec < melodyLen) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      alive = false
      cancelAnimationFrame(raf)
    }
  }, [playing, mode, melody, melodyLen, index])

  useEffect(() => {
    if (!showList) return
    drawerRef.current
      ?.querySelector<HTMLElement>('[aria-current="true"]')
      ?.scrollIntoView?.({ block: 'nearest' })
  }, [showList, index])

  useEffect(() => {
    if (tracks.length <= 1) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        (e.target instanceof HTMLElement && e.target.closest('input, select, textarea'))
      ) {
        return
      }
      if (e.key === 'ArrowLeft' && index > 0) {
        e.preventDefault()
        setCursor({ index: index - 1, mode: 'start' })
      } else if (e.key === 'ArrowRight' && index + 1 < tracks.length) {
        e.preventDefault()
        setCursor({ index: index + 1, mode: 'start' })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [index, tracks.length])

  function select(nextIndex: number) {
    setCursor({ index: nextIndex, mode: 'start' })
  }

  if (!current) {
    return (
      <Modal title="播放队列" close={close}>
        暂无可播放曲目
      </Modal>
    )
  }

  const { record, title, subtitle } = current
  return (
    <Modal title="播放队列" close={close}>
      <div className="queue-player">
        <div aria-live="polite" aria-atomic="true">
          <div className="queue-position">
            <ListMusic size={18} /> 播放队列
            <span>
              {index + 1} / {tracks.length}
            </span>
            {tracks.length > 1 && (
              <button
                type="button"
                className={'queue-list-toggle' + (showList ? ' is-open' : '')}
                aria-expanded={showList}
                onClick={() => setShowList((open) => !open)}
              >
                {showList ? '收起清单' : '队列清单'}
                <ChevronDown size={14} aria-hidden="true" />
              </button>
            )}
          </div>
          {status ?? (
            <div className="queue-track">
              {record && <Artwork release={record} />}
              {melody && <WaveArt seed={melody.seed} />}
              <div>
                <span>{record ? '真实录音' : '原创旋律'}</span>
                <h2>{title}</h2>
                <p>{subtitle}</p>
              </div>
            </div>
          )}
        </div>
        <div className="queue-controls">
          <button disabled={index === 0} onClick={() => select(index - 1)}>
            <SkipBack size={16} /> 上一首
          </button>
          {melody && (
            <button
              className="queue-play"
              onClick={() => (playing ? setCursor({ index, mode: 'stopped' }) : select(index))}
            >
              {playing ? <Square size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
              {playing ? '停止' : mode === 'failed' ? '重试' : '重播'}
            </button>
          )}
          <button disabled={!next} onClick={() => select(index + 1)}>
            下一首 <SkipForward size={16} />
          </button>
        </div>
        {record && <Listening key={index} record={record} preview={mode !== 'confirm'} />}
        {melody && (
          <div className="queue-melody-progress" aria-label="本地旋律播放进度">
            <div className="queue-progress-track" aria-hidden="true">
              <div
                className="queue-progress-fill"
                style={{ width: `${melodyLen > 0 ? Math.min(100, (elapsedSec / melodyLen) * 100) : 0}%` }}
              />
            </div>
            <div className="queue-progress-times">
              <span>{formatClock(elapsedSec)}</span>
              <span>{formatClock(Math.ceil(melodyLen))}</span>
            </div>
          </div>
        )}
        {melody && (
          <p role="status" className="queue-status">
            {melodyStatus(mode, next)}
          </p>
        )}
        {next && !showList && (
          <div className="queue-next">
            接下来
            {next.melody ? <Music2 size={16} /> : <Disc3 size={16} />}
            <span>{next.pending ? next.title + ' · 真实录音' : next.title}</span>
          </div>
        )}
        {showList && tracks.length > 1 && (
          <ol ref={drawerRef} className="queue-drawer" aria-label="播放队列曲目">
            {tracks.map((track, i) => {
              const active = i === index
              return (
                <li key={itemKey(track.item) + '-' + i}>
                  <button
                    type="button"
                    className={'queue-drawer-item' + (active ? ' is-active' : '')}
                    aria-current={active ? 'true' : undefined}
                    onClick={() => select(i)}
                  >
                    <b className="queue-drawer-idx">{String(i + 1).padStart(2, '0')}</b>
                    {track.melody ? <Music2 size={14} aria-hidden="true" /> : <Disc3 size={14} aria-hidden="true" />}
                    <span className="queue-drawer-text">
                      <strong>{track.pending ? track.title + ' · 真实录音' : track.title}</strong>
                      <small>{track.subtitle}</small>
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </Modal>
  )
}
