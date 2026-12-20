import { useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ListPlus, Plus } from 'lucide-react'
import { addPlaylistItems, createPlaylist, deletePlaylist, removePlaylistItem, renamePlaylist } from './library'
import { itemKey, PLAYLIST_NAME_LIMIT, type Playlist, type PlaylistItem } from './playlist'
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
    try {
      await task()
    } catch (e) {
      setError(
        e instanceof Error && e.name === 'Error' ? e.message : '歌单保存失败，请检查浏览器存储空间。',
      )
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

export function BatchPlaylistDialog({ items, title, close, saved }: BatchProps) {
  const { pending, write, alert } = usePlaylistWrite()
  const lists = useSession((s) => s.playlists)
  const destinations = useMemo(() => {
    const selected = new Set(items.map(itemKey))
    return lists.map((list) => {
      let missing = selected.size
      for (const item of list.items) {
        if (selected.has(itemKey(item))) missing--
      }
      return { list, missing }
    })
  }, [items, lists])

  return (
    <Modal title="加入歌单" close={() => !pending && close()}>
      <div className="mix-dialog mix-batch">
        <h2>加入歌单</h2>
        <p>{title}</p>
        {destinations.length > 0 && (
          <div className="mix-destinations">
            {destinations.map(({ list, missing }) => (
              <button
                key={list.id}
                type="button"
                className={!missing ? 'is-added' : undefined}
                disabled={pending || !missing}
                onClick={() =>
                  write(async () => {
                    // 传入完整选择，让事务以最新歌单为准去重，避免跨标签页编辑遗漏曲目。
                    await addPlaylistItems(list.id, items)
                    saved(list.id)
                  })
                }
              >
                <span>{list.name}</span>
                {missing ? <Plus size={16} /> : <Check size={16} />}
                <small>{missing ? `加入 ${missing} 首` : '全部已加入'}</small>
              </button>
            ))}
          </div>
        )}
        <PlaylistForm
          add
          pending={pending}
          alert={alert}
          submit={(name) =>
            write(async () => {
              saved(await createPlaylist(name, items))
            })
          }
        />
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
export function PlaylistDialog({ list, remove, track, close, saved }: EditProps) {
  const { write, pending, alert } = usePlaylistWrite()
  const lists = useSession((s) => s.playlists)
  const title = track ? '加入歌单' : remove ? '删除歌单' : list ? '重命名歌单' : '新建歌单'
  async function submit(name: string) {
    if (list) {
      if (remove) await deletePlaylist(list.id)
      else await renamePlaylist(list.id, name)
      saved(remove ? 'all' : list.id)
    } else {
      saved(await createPlaylist(name, track ? [track.item] : []))
    }
  }
  return (
    <Modal
      title={title}
      close={() => {
        if (!pending) close()
      }}
    >
      <div className="mix-dialog">
        <h2>{title}</h2>
        {track && (
          <>
            <p>{track.title}</p>
            {lists.length > 0 && (
              <div className="mix-destinations">
                {lists.map((dest) => {
                  const added = dest.items.some((it) => itemKey(it) === itemKey(track.item))
                  return (
                    <button
                      key={dest.id}
                      type="button"
                      className={added ? 'is-added' : undefined}
                      aria-pressed={added}
                      disabled={pending}
                      onClick={() =>
                        write(async () => {
                          if (added) {
                            await removePlaylistItem(dest.id, track.item)
                          } else {
                            await addPlaylistItems(dest.id, [track.item])
                            saved(dest.id)
                          }
                        })
                      }
                    >
                      <span>{dest.name}</span>
                      {added ? (
                        <>
                          <Check size={16} />
                          已加入
                        </>
                      ) : (
                        <>
                          <small>{dest.items.length} 首</small>
                          <Plus size={17} />
                        </>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </>
        )}
        {remove ? (
          <p>
            将删除「{list?.name}」，其中的 {list?.items.length} 首音乐仍在收藏图鉴里。
          </p>
        ) : null}
        <PlaylistForm
          initial={list?.name}
          add={!!track}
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
}: {
  item: PlaylistItem
  title: string
  compact?: boolean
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
            saved={() => setTarget(undefined)}
          />,
          document.body,
        )}
    </>
  )
}
