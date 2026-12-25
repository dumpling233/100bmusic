import { useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ListPlus, Plus, Search, X } from 'lucide-react'
import { addPlaylistItems, createPlaylist, deletePlaylist, removePlaylistItem, renamePlaylist } from './library'
import { itemKey, PLAYLIST_NAME_LIMIT, type Playlist, type PlaylistItem } from './playlist'
import { dismissNotificationByKey, notify } from './notifications'
import { useSession } from './session'
import { Modal } from './Modal'
import './playlist-actions.css'

export function usePlaylistWrite() {
  const writing = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function write(task: () => Promise<void>) {
    if (writing.current) return
    writing.current = true
    setPending(true)
    setError('')
    dismissNotificationByKey('playlist-error')
    try {
      await task()
    } catch (e) {
      const message =
        e instanceof Error && e.name === 'Error' ? e.message : '歌单保存失败，请检查浏览器存储空间。'
      setError(message)
      notify({ kind: 'error', title: message, dedupeKey: 'playlist-error' })
    } finally {
      writing.current = false
      setPending(false)
    }
  }
  return {
    pending,
    write,
    alert: error ? (
      <p className="mix-error" role="alert">
        {error}
      </p>
    ) : null,
  }
}

type BatchProps = {
  items: PlaylistItem[]
  title: string
  close: () => void
  saved: (id: string) => void
}

export function BatchPlaylistDialog(props: BatchProps) {
  return <AddToPlaylistDialog {...props} />
}

function AddToPlaylistDialog({ items, title, close, saved, single = false }: BatchProps & { single?: boolean }) {
  const { pending, write, alert } = usePlaylistWrite()
  const lists = useSession((s) => s.playlists)
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const destinations = useMemo(() => {
    const selected = new Set(items.map(itemKey))
    return lists.map((list) => {
      let missing = selected.size
      for (const item of list.items) {
        if (selected.has(itemKey(item))) missing--
        if (!missing) break
      }
      return { list, missing }
    })
  }, [items, lists])

  // 输入中若另一个标签页删除了歌单，仍保留当前检索词，直到用户清空。
  const searchable = lists.length > 4 || !!query
  const name = query.trim()
  const needle = name.normalize('NFKC').toLowerCase()
  const visible = needle
    ? destinations.filter(({ list }) => list.name.normalize('NFKC').toLowerCase().includes(needle))
    : destinations

  function create(value: string) {
    return write(async () => {
      const id = await createPlaylist(value, items)
      notify({
        kind: 'success',
        title: `已新建并加入「${value}」`,
        detail: single ? title : `${items.length} 首`,
        dedupeKey: 'playlist-action',
      })
      saved(id)
    })
  }

  return (
    <Modal title="加入歌单" close={() => !pending && close()}>
      <div className={single ? 'mix-dialog mix-add' : 'mix-dialog mix-add mix-batch'}>
        <h2>加入歌单</h2>
        <p>{title}</p>
        {searchable && (
          <div className="mix-destination-search">
            <Search size={16} aria-hidden="true" />
            <input
              ref={search}
              type="search"
              aria-label="搜索或新建歌单"
              placeholder="搜索或新建歌单"
              disabled={pending}
              maxLength={PLAYLIST_NAME_LIMIT}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                aria-label="清空歌单搜索"
                disabled={pending}
                onClick={() => {
                  setQuery('')
                  search.current?.focus()
                }}
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
        {visible.length > 0 && (
          <div className="mix-destinations" key={needle}>
            {visible.map(({ list, missing }) => (
              <button
                key={list.id}
                type="button"
                className={!missing ? 'is-added' : undefined}
                aria-pressed={single ? !missing : undefined}
                disabled={pending || (!single && !missing)}
                onClick={() =>
                  write(async () => {
                    if (single && !missing) {
                      await removePlaylistItem(list.id, items[0])
                      notify({
                        kind: 'info',
                        title: `已从「${list.name}」移出`,
                        detail: title,
                        dedupeKey: 'playlist-action',
                      })
                      return
                    }
                    // 传入完整选择，让事务以最新歌单为准去重，避免跨标签页编辑遗漏曲目。
                    await addPlaylistItems(list.id, items)
                    notify({
                      kind: 'success',
                      title: `已加入「${list.name}」`,
                      detail: single ? title : `${missing} 首`,
                      dedupeKey: 'playlist-action',
                    })
                    saved(list.id)
                  })
                }
              >
                <span>{list.name}</span>
                {single && !!missing ? (
                  <>
                    <small>{list.items.length} 首</small>
                    <Plus size={17} aria-label="加入" />
                  </>
                ) : (
                  <>
                    {missing ? <Plus size={16} /> : <Check size={16} />}
                    <small>{single ? '已加入 · 移出' : missing ? `加入 ${missing} 首` : '全部已加入'}</small>
                  </>
                )}
              </button>
            ))}
          </div>
        )}
        {searchable ? (
          <>
            {!visible.length && <p role="status">没有匹配的歌单，可用输入的名称新建。</p>}
            {alert}
            {/* 搜索框不放进表单。回车完成输入，只有明确点击才创建。 */}
            <button type="button" className="mix-btn primary" disabled={pending || !name} onClick={() => create(name)}>
              <Plus size={17} aria-hidden="true" /> 新建并加入
            </button>
          </>
        ) : (
          <PlaylistForm add pending={pending} alert={alert} submit={create} />
        )}
      </div>
    </Modal>
  )
}

type EditProps = {
  list?: Playlist
  remove?: boolean
  track?: { item: PlaylistItem; title: string }
  close: () => void
  saved: (id: string) => void
}
export function PlaylistDialog({ track, ...props }: EditProps) {
  if (track) {
    return <AddToPlaylistDialog single items={[track.item]} title={track.title} close={props.close} saved={props.saved} />
  }
  return <EditPlaylistDialog {...props} />
}

function EditPlaylistDialog({ list, remove, close, saved }: Omit<EditProps, 'track'>) {
  const { write, pending, alert } = usePlaylistWrite()
  const title = remove ? '删除歌单' : list ? '重命名歌单' : '新建歌单'
  async function submit(name: string) {
    if (list) {
      if (remove) {
        await deletePlaylist(list.id)
        notify({
          kind: 'info',
          title: `已删除歌单「${list.name}」`,
          dedupeKey: 'playlist-action',
        })
      } else {
        await renamePlaylist(list.id, name)
        notify({
          kind: 'success',
          title: `已重命名为「${name}」`,
          dedupeKey: 'playlist-action',
        })
      }
      saved(remove ? 'all' : list.id)
    } else {
      const id = await createPlaylist(name, [])
      notify({
        kind: 'success',
        title: `已新建歌单「${name}」`,
        dedupeKey: 'playlist-action',
      })
      saved(id)
    }
  }
  return (
    <Modal title={title} close={() => !pending && close()}>
      <div className="mix-dialog">
        <h2>{title}</h2>
        {remove && (
          <p>将删除「{list?.name}」，其中的 {list?.items.length} 首音乐仍在收藏图鉴里。</p>
        )}
        <PlaylistForm
          initial={list?.name}
          add={false}
          remove={remove}
          pending={pending}
          alert={alert}
          submit={(name) => write(() => submit(name))}
        />
      </div>
    </Modal>
  )
}

function PlaylistForm({
  initial,
  add,
  remove,
  pending,
  alert,
  submit,
}: {
  initial?: string
  add: boolean
  remove?: boolean
  pending: boolean
  alert: ReactNode
  submit: (name: string) => void
}) {
  const [name, setName] = useState(initial ?? '')
  const disabled = pending || (!remove && !name.trim())
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!disabled) submit(name.trim())
      }}
    >
      {!remove && (
        <label>
          {add ? '新建歌单并加入' : '歌单名称'}
          <input
            aria-label="歌单名称"
            value={name}
            disabled={pending}
            maxLength={PLAYLIST_NAME_LIMIT}
            placeholder="给歌单起个名字"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      )}
      {alert}
      <button disabled={disabled} className={remove ? 'mix-btn danger' : 'mix-btn primary'}>
        {remove ? '确认删除' : initial !== undefined ? '保存名称' : add ? '新建并加入' : '创建歌单'}
      </button>
    </form>
  )
}

export function SaveTrack({
  item,
  title,
  compact = false,
  onSaved,
}: {
  item: PlaylistItem
  title: string
  compact?: boolean
  onSaved?: (id: string) => void
}) {
  // 连播期间可能已经切到下一首，弹窗始终编辑点开时的那首。
  const [target, setTarget] = useState<EditProps['track']>()
  const key = itemKey(item)
  const count = useSession((s) =>
    s.playlists.reduce((n, l) => n + (l.items.some((i) => itemKey(i) === key) ? 1 : 0), 0),
  )
  const added = count > 0
  const label = count > 1 ? `已入 ${count} 个歌单` : added ? '已加入歌单' : '加入歌单'
  return (
    <>
      <button
        type="button"
        className={compact ? 'add-to-mix' : 'secondary add-song'}
        aria-pressed={added}
        aria-label={label + ' ' + title}
        title={label}
        onClick={() => setTarget({ item, title })}
      >
        {added ? <Check size={17} /> : <ListPlus size={18} />}
        {!compact && label}
      </button>
      {target &&
        createPortal(
          <PlaylistDialog
            track={target}
            close={() => setTarget(undefined)}
            saved={(id) => {
              setTarget(undefined)
              onSaved?.(id)
            }}
          />,
          document.body,
        )}
    </>
  )
}
