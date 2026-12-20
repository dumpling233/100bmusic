import { useState, useSyncExternalStore } from 'react'
import { ExternalLink, Headphones } from 'lucide-react'
import { Modal } from './Modal'
import { isAppleSong, type Album, type Recording } from './library'
import releases from './album-releases.json'
import './album-preview.css'

// 旧专辑由 Apple Lookup 逐曲核对 collectionId 和曲序。新导入的标准编号自带发行版 ID。
const knownReleases: Record<string, string> = releases
export function albumPath(album: Album, tracks: Recording[]) {
  const ref = knownReleases[album.albumId]
  if (isAppleSong(ref)) return ref.replace('/', '/album/')

  const match = /^apple-([1-9]\d{0,17})-(\d{4})$/.exec(album.albumId)
  if (!match || Number(match[2]) !== album.year || tracks.length !== album.trackCount) return
  const region = tracks[0]?.appleMusic?.slice(0, 2)
  if (!region || !tracks.every((t) => isAppleSong(t.appleMusic) && t.appleMusic.startsWith(region + '/')))
    return
  return region + '/album/' + match[1]
}

function subscribeOnline(refresh: () => void) {
  window.addEventListener('online', refresh)
  window.addEventListener('offline', refresh)
  return () => {
    window.removeEventListener('online', refresh)
    window.removeEventListener('offline', refresh)
  }
}

function AlbumPlayer({ album, path }: { album: Album; path: string }) {
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine !== false)
  const [loadedSrc, setLoadedSrc] = useState('')
  const src = 'https://embed.music.apple.com/' + path + '?theme=dark'
  const loading = online && loadedSrc !== src
  return (
    <div className="album-preview">
      <div className="album-preview-heading">
        <h2>{album.title}</h2>
        <p>
          {album.artist} · {album.year}
        </p>
      </div>
      {online ? (
        <div className={'album-preview-frame' + (loading ? ' is-loading' : '')}>
          <iframe
            src={src}
            title={'Apple Music 专辑试听 · ' + album.title}
            allow="autoplay; encrypted-media"
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => setLoadedSrc(src)}
          />
          {loading && (
            <div className="music-loading" aria-hidden="true">
              <span>正在连接 Apple Music…</span>
            </div>
          )}
        </div>
      ) : (
        <p role="status">当前离线，联网后可查看封面和试听。</p>
      )}
      <a href={'https://music.apple.com/' + path} target="_blank" rel="noopener noreferrer">
        在 Apple Music 打开专辑 <ExternalLink size={15} />
      </a>
      <p>试听受地区限制。发行版可能包含额外曲目，图鉴只统计指定的 {album.trackCount} 首。</p>
    </div>
  )
}

export function AlbumPreview({ album, tracks }: { album: Album; tracks: Recording[] }) {
  const [open, setOpen] = useState(false)
  const path = albumPath(album, tracks)
  if (!path) {
    const query = encodeURIComponent(album.artist + ' ' + album.title)
    return (
      <a
        className="album-preview-link"
        href={'https://music.apple.com/cn/search?term=' + query}
        target="_blank"
        rel="noopener noreferrer"
      >
        在 Apple Music 搜索 <ExternalLink size={14} />
      </a>
    )
  }
  return (
    <>
      <button className="album-preview-link" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Headphones size={16} /> 原版封面与试听
      </button>
      <small className="album-preview-note">点击后联网加载 Apple Music</small>
      {open && (
        <Modal title={album.title + ' · 原版封面与试听'} close={() => setOpen(false)}>
          <AlbumPlayer album={album} path={path} />
        </Modal>
      )}
    </>
  )
}
