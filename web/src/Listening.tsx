import { useEffect, useRef, useState } from 'react'
import { ExternalLink, Headphones, X } from 'lucide-react'
import { isAppleSong, type Recording } from './library'

// Only the storefront and numeric song ID come from the catalog. Never frame an arbitrary URL.
export function songLinks(record: Recording) {
  const query = encodeURIComponent([record.artist, record.title, record.album].join(' '))
  if (!isAppleSong(record.appleMusic)) {
    return { external: 'https://music.apple.com/cn/search?term=' + query }
  }
  const [region, id] = record.appleMusic.split('/')
  const path = region + '/song/' + id
  return {
    external: 'https://music.apple.com/' + path,
    embed: 'https://embed.music.apple.com/' + path + '?theme=dark',
  }
}

export function Listening({
  record,
  preview,
  embedded = false,
  active: playingAllowed = true,
}: {
  record: Recording
  preview: boolean
  embedded?: boolean
  active?: boolean
}) {
  const { external, embed } = songLinks(record)
  const [open, setOpen] = useState((embedded || preview) && !!embed)
  const [offline, setOffline] = useState(() => navigator.onLine === false)
  const [loadedSrc, setLoadedSrc] = useState('')
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    const refresh = () => setOffline(!navigator.onLine)
    window.addEventListener('online', refresh)
    window.addEventListener('offline', refresh)
    return () => {
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', refresh)
    }
  }, [])
  useEffect(() => {
    if (open && !embedded) section.current?.scrollIntoView?.({ block: 'nearest' })
  }, [open, offline, embedded])
  useEffect(() => {
    if (!embed || offline || !playingAllowed) setLoadedSrc('')
  }, [embed, offline, playingAllowed])

  const active = embedded ? !!embed : open
  const showFrame = active && !!embed && !offline && playingAllowed
  const switching = showFrame && loadedSrc !== embed
  return (
    <section
      className={embedded ? 'listening listening-inline' : 'listening'}
      aria-label="歌曲试听"
      ref={section}
    >
      {!embedded && (
        <div className="listen-tools">
          {embed && (
            <button aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? <X size={16} /> : <Headphones size={17} />}
              {open ? '关闭试听' : '站内试听'}
            </button>
          )}
          <a href={external} target="_blank" rel="noopener noreferrer">
            {embed ? 'Apple Music' : '在 Apple Music 搜索'} <ExternalLink size={14} />
          </a>
        </div>
      )}
      {active && embed && !offline && (
        <div className={'music-frame' + (switching ? ' is-loading' : '')}>
          {showFrame && (
            <iframe
              title={'Apple Music 试听 · ' + record.title + ' · ' + record.version}
              src={embed}
              allow="autoplay; encrypted-media"
              referrerPolicy="strict-origin-when-cross-origin"
              onLoad={() => setLoadedSrc(embed)}
            />
          )}
          {switching && (
            <div className="music-loading" aria-hidden="true">
              <span>{loadedSrc ? '正在切换试听曲目…' : '正在连接 Apple Music…'}</span>
            </div>
          )}
        </div>
      )}
      {(!embedded || offline || !embed) && (
        <p>
          {offline
            ? '当前离线，联网后可使用 Apple Music。'
            : !embed
              ? '暂无此版本的试听，可在音乐平台搜索。'
              : open
                ? '播放器加载后，点击播放。若加载缓慢或所在地区无法试听，可打开上方链接。'
                : '点击试听后加载 Apple Music 播放器。'}
        </p>
      )}
    </section>
  )
}
