import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Heart,
  Info,
  ListMusic,
  ListPlus,
  Music2,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react'
import { Artwork } from './Artwork'
import { captureDetailOrigin } from './DetailOverlay'
import { Modal } from './Modal'
import type { Melody } from './game'
import { addPlaylistItems, movePlaylistItem, removePlaylistItem, type Recording } from './library'
import { itemKey, type Playlist, type PlaylistItem } from './playlist'
import { PlaylistDialog, SaveTrack, usePlaylistWrite } from './PlaylistActions'
import { recordingIndex, useSession } from './session'
import { useTrackPage } from './playlistPage'
import { libraryTracks, shuffleTracks, type Track, type TrackFilter } from './tracks'
import { QueuePlayer } from './QueuePlayer'
import './playlists.css'

function Cover({ track }: { track?: Track }) {
  return (
    <span className="mix-cover" aria-hidden="true">
      {track?.record ? (
        <Artwork release={track.record} compact />
      ) : track?.melody ? (
        <span
          style={{
            background: 'linear-gradient(135deg, hsl(' + (track.melody.seed % 360) + ' 55% 38%),#27203e)',
          }}
        >
          <Music2 />
        </span>
      ) : (
        <span>
          <Disc3 />
        </span>
      )}
    </span>
  )
}

function TrackLabel({ track }: { track: Track }) {
  return (
    <>
      <Cover track={track} />
      <span className="track-label">
        <strong>
          {track.title}
          {track.favorite && <Heart size={13} fill="currentColor" />}
        </strong>
        <small>{track.subtitle}</small>
      </span>
    </>
  )
}

function TrackList({
  tracks,
  empty,
  editing = false,
  render,
  children,
}: {
  tracks: Track[]
  empty: ReactNode
  editing?: boolean
  render: (track: Track, index: number, filtered: boolean, results: Track[]) => ReactNode
  children?: (results: Track[], cover?: Track, visible?: Track[]) => ReactNode
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<TrackFilter>('全部')
  const [page, setPage] = useState(1)
  const { results, visible, status, current, pages, start } = useTrackPage(tracks, query, filter, page)
  const list = useRef<HTMLDivElement>(null)
  const pager = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0
  }, [current, query, filter])
  function go(target: number) {
    if (!Number.isInteger(target) || target < 1 || target > pages) return
    setPage(target)
    pager.current?.focus({ preventScroll: true })
    pager.current?.scrollIntoView?.({ block: 'nearest' })
  }
  const filtered = !!query.trim() || filter !== '全部'
  function reset() {
    setQuery('')
    setFilter('全部')
    setPage(1)
    search.current?.focus({ preventScroll: true })
  }
  const resetButton = (
    <button className="mix-reset" type="button" onClick={reset}>
      <RotateCcw size={14} aria-hidden="true" /> 清除筛选
    </button>
  )
  return (
    <>
      {children?.(results, visible[0], visible)}
      {tracks.length > 0 && (
        <div className="mix-tools">
          <div className="mix-query">
            <Search size={16} />
            <input
              ref={search}
              aria-label="搜索曲目"
              type="search"
              placeholder="搜索歌名、歌手、专辑或旋律"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(1)
              }}
            />
            {query && (
              <button
                type="button"
                className="mix-query-clear"
                aria-label="清空曲目搜索"
                onClick={() => {
                  setQuery('')
                  setPage(1)
                  search.current?.focus()
                }}
              >
                <X size={15} />
              </button>
            )}
          </div>
          <div className="mix-filters" role="group" aria-label="曲目筛选">
            {(['全部', '真实录音', '原创旋律', '喜欢'] as const).map((value) => (
              <button
                key={value}
                aria-pressed={filter === value}
                onClick={() => {
                  setFilter(value)
                  setPage(1)
                }}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
      )}
      {filtered && !status && results.length > 0 && (
        <div className="mix-results">
          <span role="status">匹配 {results.length} 首{editing && tracks.length > 1 && ' · 清除筛选后可排序'}</span>
          {resetButton}
        </div>
      )}
      {pages > 1 && (
        <div className="mix-pages" ref={pager} tabIndex={-1} role="group" aria-label="曲目分页">
          <button disabled={current === 1} onClick={() => go(current - 1)} aria-label="上一页">
            <ChevronLeft size={17} />
            <span>上一页</span>
          </button>
          <form
            key={current + '-' + pages}
            onSubmit={(e) => {
              e.preventDefault()
              const input = e.currentTarget.elements.namedItem('page') as HTMLInputElement
              go(input.valueAsNumber)
            }}
          >
            <input
              aria-label="跳转至曲目页"
              type="number"
              name="page"
              min={1}
              max={pages}
              inputMode="numeric"
              required
              defaultValue={current}
              onFocus={(e) => e.currentTarget.select()}
            />
            / {pages} 页
            <button type="submit">跳转</button>
          </form>
          <button disabled={current === pages} onClick={() => go(current + 1)} aria-label="下一页">
            <span>下一页</span>
            <ChevronRight size={17} />
          </button>
        </div>
      )}
      {status ?? (results.length > 0 ? (
        <div className="mix-tracks" ref={list}>
          {visible.map((track, index) => (
            <div className="mix-row" key={itemKey(track.item)}>
              {render(track, start + index, filtered, results)}
            </div>
          ))}
          {current < pages && (
            <button className="mix-btn more" onClick={() => go(current + 1)}>
              下一页 · 共 {results.length} 首 <ChevronRight size={16} />
            </button>
          )}
        </div>
      ) : (
        <div className="mix-empty-wrap">
          {tracks.length ? (
            <>
              <p className="mix-empty" role="status">没有符合条件的曲目</p>
              {filtered && resetButton}
            </>
          ) : empty}
        </div>
      ))}
    </>
  )
}

function TrackPicker({ list, tracks, close, added }: {
  list: Playlist
  tracks: Track[]
  close: () => void
  added: () => void
}) {
  const [picked, setPicked] = useState(new Map<string, PlaylistItem>())
  const available = useMemo(() => {
    const current = new Set(list.items.map(itemKey))
    return tracks.filter((t) => !current.has(itemKey(t.item)))
  }, [list.items, tracks])
  const { pending, alert, write } = usePlaylistWrite()
  function toggle(item: PlaylistItem) {
    const next = new Map(picked)
    const key = itemKey(item)
    if (next.has(key)) next.delete(key)
    else next.set(key, item)
    setPicked(next)
  }
  function togglePage(pageTracks: Track[]) {
    if (!pageTracks.length) return
    const next = new Map(picked)
    const allPicked = pageTracks.every((t) => next.has(itemKey(t.item)))
    for (const t of pageTracks) {
      const key = itemKey(t.item)
      if (allPicked) next.delete(key)
      else next.set(key, t.item)
    }
    setPicked(next)
  }
  return (
    <Modal title="添加曲目" close={() => !pending && close()}>
      <div className="mix-dialog mix-picker">
        <h2>添加到「{list.name}」</h2>
        <TrackList
          tracks={available}
          empty={<p className="mix-empty">所有可用曲目都在这张歌单里。</p>}
          render={(t) => {
            const checked = picked.has(itemKey(t.item))
            return (
              <button className="pick-track" disabled={pending} aria-pressed={checked} onClick={() => toggle(t.item)}>
                <TrackLabel track={t} />
                {checked ? <Check size={18} /> : <Plus size={18} />}
              </button>
            )
          }}
        >
          {(_results, _cover, visible = []) =>
            (visible.length > 1 || picked.size > 0) && (
              <div className="mix-picker-bulk">
                {visible.length > 1 && (
                  <button
                    type="button"
                    className="mix-bulk-btn"
                    disabled={pending}
                    onClick={() => togglePage(visible)}
                  >
                    {visible.every((t) => picked.has(itemKey(t.item)))
                      ? `取消本页选中 (${visible.length})`
                      : `全选本页 (${visible.length})`}
                  </button>
                )}
                {picked.size > 0 && (
                  <button
                    type="button"
                    className="mix-bulk-btn is-clear"
                    disabled={pending}
                    onClick={() => setPicked(new Map())}
                  >
                    清空已选 ({picked.size})
                  </button>
                )}
              </div>
            )
          }
        </TrackList>
        {alert}
        {available.length > 0 && (
          <button
            className="mix-btn primary"
            disabled={pending || !picked.size}
            onClick={() =>
              write(async () => {
                await addPlaylistItems(list.id, Array.from(picked.values()))
                added()
              })
            }
          >
            {pending ? '正在添加…' : '添加所选 · ' + picked.size + ' 首'}
          </button>
        )}
      </div>
    </Modal>
  )
}

type View = { id: string; name: string; tracks: Track[]; list?: Playlist; missing: PlaylistItem[] }

function MixDetail({
  view,
  all,
  saved,
  returnAction,
  show,
  showMelody,
}: {
  view: View
  all: Track[]
  saved: (id: string) => void
  returnAction?: ReactNode
  show?: (record: Recording) => void
  showMelody?: (melody: Melody) => void
}) {
  const { list, name, tracks, missing } = view
  const [editing, setEditing] = useState(false)
  const [added, setAdded] = useState(false)
  const [dialog, setDialog] = useState<'add' | 'rename' | 'delete'>()
  const [queue, setQueue] = useState<{ tracks: Track[]; start: number }>()
  const { pending, write, alert } = usePlaylistWrite()
  const head = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    // 切换很长的歌单后，新歌单的头部可能已经滚出视口。
    head.current?.scrollIntoView?.({ block: 'nearest' })
  }, [])
  useEffect(() => {
    if (!added) return
    const timer = window.setTimeout(() => setAdded(false), 4000)
    return () => window.clearTimeout(timer)
  }, [added])
  const real = tracks.filter((t) => !t.melody).length
  const canAdd = list && tracks.length < all.length
  const addButton = canAdd && (
    <button
      className={tracks.length ? 'mix-btn' : 'mix-btn primary'}
      onClick={() => {
        setAdded(false)
        setDialog('add')
      }}
    >
      <ListPlus size={18} />
      添加曲目
    </button>
  )
  const empty = (
    <>
      <p className="mix-empty">
        {!all.length
          ? '收集第一首音乐后，就能在这里试听和整理。'
          : list
            ? '从收藏中选几首录音或旋律，开始你的歌单。'
            : '在曲目详情中点亮爱心，喜欢的音乐就会出现在这里。'}
      </p>
      {list ? addButton : view.id === 'liked' && all.length > 0 && (
        <button type="button" className="mix-btn" onClick={() => saved('all')}>查看全部收藏</button>
      )}
    </>
  )
  function remove(item: PlaylistItem) {
    setAdded(false)
    if (list) void write(() => removePlaylistItem(list.id, item))
  }
  function close() {
    setDialog(undefined)
  }
  return (
    <section className="mix-detail" aria-label={name}>
      <TrackList
        tracks={tracks}
        empty={empty}
        editing={editing}
        render={(t, i, filtered, results) => (
          <>
            <button
              className="mix-track"
              aria-label={'试听 ' + t.title + ' · ' + t.subtitle}
              onClick={() => setQueue({ tracks: results, start: i })}
            >
              <span className="mix-number">{String(i + 1).padStart(2, '0')}</span>
              <TrackLabel track={t} />
              <Play size={16} fill="currentColor" />
            </button>
            {!editing && ((t.record && show) || (t.melody && showMelody)) && (
              <button
                type="button"
                className="mix-info-btn"
                title="查看卡片详情"
                aria-label={'查看详情 ' + t.title}
                onClick={(e) => {
                  captureDetailOrigin(e.currentTarget.closest<HTMLElement>('.mix-row') ?? e.currentTarget)
                  if (t.record && show) show(t.record)
                  else if (t.melody && showMelody) showMelody(t.melody)
                }}
              >
                <Info size={15} />
              </button>
            )}
            {list ? editing && (
              <div className="mix-row-tools" role="group" aria-label={'整理 ' + t.title}>
                {!filtered && tracks.length > 1 && (
                  <>
                    <button
                      aria-label={'上移 ' + t.title}
                      title="上移"
                      disabled={pending || !i}
                      onClick={() => write(() => movePlaylistItem(list.id, t.item, -1))}
                    >
                      <ArrowUp size={16} />
                    </button>
                    <button
                      aria-label={'下移 ' + t.title}
                      title="下移"
                      disabled={pending || i === tracks.length - 1}
                      onClick={() => write(() => movePlaylistItem(list.id, t.item, 1))}
                    >
                      <ArrowDown size={16} />
                    </button>
                  </>
                )}
                <button
                  title="从歌单移除，保留收藏"
                  aria-label={'从歌单移除 ' + t.title}
                  disabled={pending}
                  onClick={() => remove(t.item)}
                >
                  移出
                </button>
              </div>
            ) : (
              <SaveTrack item={t.item} title={t.title + ' · ' + t.subtitle} compact />
            )}
          </>
        )}
      >
        {(results, cover) => (
          <>
            <div className="mix-title-block" ref={head}>
              {returnAction}
              <div className="mix-head">
                <div className="mix-art" aria-hidden="true">
                  <div />
                  <Cover track={cover ?? tracks[0]} />
                </div>
                <div className="mix-heading">
                  <h2>{name}</h2>
                  <div className="mix-count">
                    {!list && '自动更新 · '}{real} 首录音 · {tracks.length - real} 首旋律
                  </div>
                </div>
                {list && (
                  <button
                    type="button"
                    className="mix-btn mix-edit"
                    aria-pressed={editing}
                    disabled={pending}
                    onClick={() => {
                      setEditing(!editing)
                      setAdded(false)
                    }}
                  >
                    {editing ? <Check size={16} /> : <Pencil size={15} />}
                    {editing ? '完成' : '整理'}
                  </button>
                )}
                {editing ? (
                  <div className="mix-controls">
                    <button className="mix-btn" onClick={() => setDialog('rename')}>
                      <Pencil size={15} /> 重命名歌单
                    </button>
                    <button className="mix-btn danger" onClick={() => setDialog('delete')}>
                      <Trash2 size={16} /> 删除歌单
                    </button>
                  </div>
                ) : tracks.length > 0 && (
                  <div className="mix-controls">
                    <button
                      className="mix-btn primary"
                      disabled={!results.length}
                      onClick={() => setQueue({ tracks: results, start: 0 })}
                    >
                      <Play size={15} fill="currentColor" />
                      顺序试听 · {results.length}
                    </button>
                    {tracks.length > 1 && (
                      <button
                        className="mix-btn"
                        disabled={results.length < 2}
                        aria-label="随机试听"
                        title="随机试听"
                        onClick={() => setQueue({ tracks: shuffleTracks(results), start: 0 })}
                      >
                        <Shuffle size={17} />
                      </button>
                    )}
                    {addButton}
                  </div>
                )}
              </div>
            </div>
            {added && <p className="mix-added" role="status"><Check size={16} /> 已添加到歌单末尾</p>}
            {alert}
          </>
        )}
      </TrackList>
      {missing.map((item) => (
        <div className="mix-missing" key={itemKey(item)}>
          当前曲库中不可用 · {itemKey(item)}
          {editing && <button disabled={pending} onClick={() => remove(item)}>移出歌单</button>}
        </div>
      ))}
      {list && dialog === 'add' && (
        <TrackPicker
          tracks={all}
          list={list}
          close={close}
          added={() => {
            setAdded(true)
            setEditing(false)
            close()
          }}
        />
      )}
      {list && dialog && dialog !== 'add' && (
        <PlaylistDialog
          list={list}
          remove={dialog === 'delete'}
          close={close}
          saved={(id) => {
            close()
            saved(id)
          }}
        />
      )}
      {queue && <QueuePlayer {...queue} close={() => setQueue(undefined)} />}
    </section>
  )
}

type PlaylistProps = {
  initialId?: string
  initialSeq?: number
  returnAction?: ReactNode
  show?: (record: Recording) => void
  showMelody?: (melody: Melody) => void
}

// 只在显式跳转时重置视图。同一歌单也可能被再次打开，普通存档更新则保留手动选择。
export function Playlists({ initialId, initialSeq, ...rest }: PlaylistProps = {}) {
  return <PlaylistBrowser key={JSON.stringify([initialId, initialSeq])} initialId={initialId} {...rest} />
}

function PlaylistBrowser({ initialId, show, showMelody, returnAction }: PlaylistProps) {
  const index = useSession(recordingIndex)
  const owned = useSession((s) => s.owned)
  const melodies = useSession((s) => s.melodies)
  const playlists = useSession((s) => s.playlists)
  const [active, setActive] = useState(initialId ?? 'all')
  const [creating, setCreating] = useState(false)
  const { tracks, byKey } = useMemo(
    () => libraryTracks(index, owned ?? [], melodies),
    [index, owned, melodies],
  )
  const liked = useMemo(() => tracks.filter((t) => t.favorite), [tracks])
  const list = playlists.find((l) => l.id === active)
  const buttons = [
    { id: 'all', name: '全部收藏', size: tracks.length, Icon: Disc3 },
    { id: 'liked', name: '我的喜欢', size: liked.length, Icon: Heart },
    ...playlists.map((l) => ({ id: l.id, name: l.name, size: l.items.length, Icon: ListMusic })),
  ]
  const auto = active === 'liked' ? buttons[1] : buttons[0]
  const selected = useRef<HTMLButtonElement>(null)
  const currentId = list?.id ?? auto.id
  useEffect(() => {
    const button = selected.current
    const container = button?.parentElement
    if (!button || !container) return
    const box = container.getBoundingClientRect()
    const rect = button.getBoundingClientRect()
    if (rect.left < box.left) container.scrollLeft += rect.left - box.left
    else if (rect.right > box.right) container.scrollLeft += rect.right - box.right
    if (rect.top < box.top) container.scrollTop += rect.top - box.top
    else if (rect.bottom > box.bottom) container.scrollTop += rect.bottom - box.bottom
  }, [currentId])
  const view: View = list
    ? { id: list.id, name: list.name, list, tracks: [], missing: [] }
    : { id: auto.id, name: auto.name, tracks: active === 'liked' ? liked : tracks, missing: [] }
  for (const item of list?.items ?? []) {
    const track = byKey.get(itemKey(item))
    if (track) view.tracks.push(track)
    else view.missing.push(item)
  }
  return (
    <div className="mix-layout">
      <aside className="mix-side" aria-label="我的歌单">
        <button className="mix-btn" onClick={() => setCreating(true)}>
          <Plus size={17} />
          新建歌单
        </button>
        <div>
          {buttons.map(({ id, Icon, name, size }) => (
            <button
              ref={currentId === id ? selected : undefined}
              key={id}
              aria-pressed={currentId === id}
              onClick={() => setActive(id)}
            >
              <Icon size={17} />
              <span>{name}</span>
              <small>{size}</small>
            </button>
          ))}
        </div>
      </aside>
      <MixDetail
        key={view.id}
        view={view}
        all={tracks}
        saved={setActive}
        returnAction={returnAction}
        show={show}
        showMelody={showMelody}
      />
      {creating && (
        <PlaylistDialog
          close={() => setCreating(false)}
          saved={(id) => {
            setCreating(false)
            setActive(id)
          }}
        />
      )}
    </div>
  )
}
