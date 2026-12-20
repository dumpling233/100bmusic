import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ListPlus, Plus } from 'lucide-react'
import { addPlaylistItems, createPlaylist, deletePlaylist, removePlaylistItem, renamePlaylist } from './library'
import { itemKey, PLAYLIST_NAME_LIMIT, type Playlist, type PlaylistItem } from './playlist'
import { useSession } from './session'
import { Modal } from './Modal'
import './playlist-actions.css'

export function usePlaylistWrite() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function write(task: () => Promise<void>) {
    if (pending) return
    setPending(true)
    setError('')
    try {
      await task()
    } catch (e) {
      setError(
        e instanceof Error && e.name === 'Error' ? e.message : '歌单保存失败，请检查浏览器存储空间。',
      )
    } finally {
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

type EditProps = {
  list?: Playlist
  remove?: boolean
  track?: { item: PlaylistItem; title: string }
  close: () => void
  saved: (id: string) => void
}
export function PlaylistDialog({ list, remove, track, close, saved }: EditProps) {
  const { write, pending, alert } = usePlaylistWrite()
  const [name, setName] = useState(list?.name ?? '')
  const lists = useSession((s) => s.playlists)
  const title = track ? '加入歌单' : remove ? '删除歌单' : list ? '重命名歌单' : '新建歌单'
  async function submit() {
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
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void write(submit)
          }}
        >
          {!remove && (
            <label>
              {track ? '新建歌单并加入' : '歌单名称'}
              <input
                aria-label="歌单名称"
                value={name}
                maxLength={PLAYLIST_NAME_LIMIT}
                placeholder="给歌单起个名字"
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          {alert}
          <button
            disabled={pending || (!remove && !name.trim())}
            className={remove ? 'mix-btn danger' : 'mix-btn primary'}
          >
            {remove ? '确认删除' : list ? '保存名称' : track ? '新建并加入' : '创建歌单'}
          </button>
        </form>
      </div>
    </Modal>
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
  const [open, setOpen] = useState(false)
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
        onClick={() => setOpen(true)}
      >
        {added ? <Check size={17} /> : <ListPlus size={18} />}
        {!compact && label}
      </button>
      {open &&
        createPortal(
          <PlaylistDialog
            track={{ item, title }}
            close={() => setOpen(false)}
            saved={() => {
              setOpen(false)
            }}
          />,
          document.body,
        )}
    </>
  )
}
