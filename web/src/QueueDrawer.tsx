import { useDeferredValue, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Disc3, ListPlus, LocateFixed, Music2, Search, X } from 'lucide-react'
import { BatchPlaylistDialog } from './PlaylistActions'
import type { Recording } from './library'
import { appendUniqueItems, type PlaylistItem } from './playlist'
import { useTrackSearchData } from './playlistPage'
import { useSession } from './session'
import { trackTextMatcher, type Track } from './tracks'

const pageSize = 30

// 清单只取轻量搜索列或当前页热缓存，不为展示其他曲名触发分片读取。
function queueLabel(track: Track, columns?: [string, string, string][], peek?: (id: string) => Recording | undefined) {
  if (!track.pending) return track
  const { entry, position } = track.pending
  const cached = peek?.(entry.recordingId)
  const data = cached ? [cached.title, cached.album, cached.version] : columns?.[position]
  if (!data) return { title: entry.artist + ' · 真实录音', subtitle: '' }
  const [title, album, version] = data
  return { title, subtitle: [entry.artist, version, album].join(' · ') }
}

function SaveQueue({ tracks, onSaved }: { tracks: Track[]; onSaved: (id: string) => void }) {
  const [items, setItems] = useState<PlaylistItem[]>()
  return (
    <>
      <button
        type="button"
        className="queue-save"
        title="按播放顺序保存完整队列"
        onClick={() => setItems(appendUniqueItems([], tracks.map((t) => t.item)))}
      >
        <ListPlus size={17} aria-hidden="true" /> 保存队列
      </button>
      {items && createPortal(
        <BatchPlaylistDialog
          items={items}
          title={'完整队列 · ' + items.length + ' 首 · 按播放顺序保存'}
          close={() => setItems(undefined)}
          saved={(id) => {
            onSaved(id)
            setItems(undefined)
          }}
        />,
        document.body,
      )}
    </>
  )
}

export function QueueDrawer({ tracks, index, current, select, onSaved }: {
  tracks: Track[]
  index: number
  current: Track
  select: (index: number) => void
  onSaved: (id: string) => void
}) {
  const peek = useSession((s) => s.directory?.peek)
  const [query, setQuery] = useState('')
  const term = useDeferredValue(query.trim())
  const { tracks: source, columns, status } = useTrackSearchData(tracks, term)
  const waiting = !!status || query.trim() !== term
  // 仅在检索时构造原位置索引。翻页和连播不重新检索，也不改动播放器持有的队列。
  const hits = useMemo(() => {
    if (!term || waiting) return
    const matches = trackTextMatcher(term, columns)
    const positions: number[] = []
    source.forEach((track, i) => {
      if (matches(track)) positions.push(i)
    })
    return positions
  }, [term, waiting, source, columns])
  const count = hits?.length ?? tracks.length
  const pages = Math.ceil(count / pageSize)
  const currentPage = Math.floor(index / pageSize)
  const [page, setPage] = useState(currentPage)
  const drawerRef = useRef<HTMLOListElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const start = page * pageSize

  function scrollToCurrent() {
    drawerRef.current
      ?.querySelector<HTMLElement>('[aria-current="true"]')
      ?.scrollIntoView?.({ block: 'nearest' })
  }

  function locate() {
    setQuery('')
    setPage(currentPage)
    if (!term && page === currentPage) scrollToCurrent()
  }

  // 搜索时允许在当前曲目之外浏览，清空后再跟随播放页。
  const follow = term ? -1 : index
  useLayoutEffect(() => {
    if (follow >= 0) setPage(Math.floor(follow / pageSize))
  }, [follow])
  useLayoutEffect(() => {
    if (follow >= 0 && page === Math.floor(follow / pageSize)) scrollToCurrent()
    else if (drawerRef.current) drawerRef.current.scrollTop = 0
  }, [term, page, follow])

  const positions = hits
    ? hits.slice(start, start + pageSize)
    : Array.from({ length: Math.min(pageSize, count - start) }, (_, i) => start + i)

  return (
    <>
      <div className="queue-tools">
        <div className="queue-search">
          <Search size={16} aria-hidden="true" />
          <input
            ref={inputRef}
            aria-label="搜索队列"
            type="search"
            placeholder="搜索队列"
            value={query}
            onChange={(event) => {
              const value = event.target.value
              setQuery(value)
              setPage(value.trim() ? 0 : currentPage)
            }}
          />
          {query && (
            <button type="button" aria-label="清空队列搜索" onClick={() => {
              locate()
              inputRef.current?.focus({ preventScroll: true })
            }}>
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
        <SaveQueue tracks={tracks} onSaved={onSaved} />
      </div>
      {waiting ? status ?? <p className="queue-status" role="status">正在搜索…</p> : (
        <>
          {(pages > 1 || hits) && (
            <div className={pages > 1 ? 'queue-pages is-paged' : 'queue-pages'} role="group" aria-label="播放队列分页">
              {hits && <span role="status">{count ? '匹配 ' + count + ' 首' : '没有匹配的曲目'}</span>}
              {pages > 1 && (
                <>
                  <button type="button" aria-label="上一页" disabled={page === 0} onClick={() => setPage(page - 1)}>
                    <ChevronLeft size={16} aria-hidden="true" />
                  </button>
                  <span aria-live="polite" aria-atomic="true">{page + 1} / {pages} 页</span>
                  <button type="button" aria-label="下一页" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </>
              )}
              <button type="button" onClick={locate}>
                <LocateFixed size={15} aria-hidden="true" /> 定位当前
              </button>
            </div>
          )}
          {count > 0 && (
            <ol ref={drawerRef} className="queue-drawer" aria-label="播放队列曲目" start={start + 1}>
              {positions.map((i, offset) => {
                const active = i === index
                const track = active && !current.pending ? current : source[i]
                const label = queueLabel(track, columns, peek)
                return (
                  <li key={i} aria-posinset={start + offset + 1} aria-setsize={count}>
                    <button
                      type="button"
                      className={'queue-drawer-item' + (active ? ' is-active' : '')}
                      aria-current={active ? 'true' : undefined}
                      onClick={() => select(i)}
                    >
                      <b className="queue-drawer-idx">{String(i + 1).padStart(2, '0')}</b>
                      {track.melody ? <Music2 size={14} aria-hidden="true" /> : <Disc3 size={14} aria-hidden="true" />}
                      <span className="queue-drawer-text">
                        <strong>{label.title}</strong>
                        <small>{label.subtitle}</small>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
          )}
        </>
      )}
    </>
  )
}
