import manifest from './cover-map.json'
import { isCoverArt, type Album, type Recording } from './library'

export type Release =
  | (Pick<Recording, 'artist' | 'album' | 'year' | 'coverArt'> & { recordingId?: string })
  | (Pick<Album, 'artist' | 'title' | 'year' | 'coverArt'> & { albumId?: string })

export function coverThumbnail(ref: unknown, size: 'full' | 'thumb' = 'full') {
  if (!isCoverArt(ref)) return undefined
  if (ref.startsWith('apple/')) {
    const dim = size === 'thumb' ? '160x160bb.jpg' : '300x300bb.jpg'
    return 'https://is1-ssl.mzstatic.com/image/thumb/' + ref.slice(6) + '/' + dim
  }
  return 'https://coverartarchive.org/' + ref + '/front-250'
}

export function coverSource(ref: unknown, appleExternal: string) {
  if (!isCoverArt(ref)) return undefined
  if (ref.startsWith('apple/')) return { label: 'Apple Music ↗', href: appleExternal }
  return { label: 'Cover Art Archive ↗', href: 'https://musicbrainz.org/' + ref }
}

// 录音本身的 title 是曲名，专辑的 title 才是发行名。
export function releaseKey(release: Release) {
  const album = 'album' in release ? release.album : release.title
  return JSON.stringify([release.artist, album, release.year])
}

// 目标清单可能共享录音。出现歧义时保留录音原始发行信息，不猜测属于哪个版本。
export function indexRecordingAlbums(albums: readonly Album[]) {
  const index = new Map<string, Album | null>()
  for (const album of albums) {
    for (const id of album.recordingIds) index.set(id, index.has(id) ? null : album)
  }
  return index
}

function albumKey(id: string) {
  return 'album:' + id
}

export function indexCovers(entries: unknown) {
  const index = new Map<string, string>()
  if (!Array.isArray(entries)) return index
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue
    const { artist, album, year, albumId, file } = entry
    // 只接收 covers 目录下的单个文件名，拒绝绝对地址、路径分隔符、编码路径和查询串。
    if (
      typeof file !== 'string' ||
      !/^[\p{L}\p{N}][\p{L}\p{N} _-]*\.(?:jpe?g|png|webp|avif|svg)$/iu.test(file)
    )
      continue
    let key: string
    if (albumId !== undefined) {
      if (typeof albumId !== 'string' || !albumId || albumId !== albumId.trim() || albumId.includes('\0'))
        continue
      key = albumKey(albumId)
    } else {
      if (
        typeof artist !== 'string' ||
        !artist.trim() ||
        typeof album !== 'string' ||
        !album.trim() ||
        !Number.isInteger(year) ||
        year < 1000 ||
        year > 9999
      )
        continue
      key = releaseKey({ artist, album, year })
    }
    if (!index.has(key)) index.set(key, import.meta.env.BASE_URL + 'covers/' + encodeURIComponent(file))
  }
  return index
}

// 批量素材按文件夹索引。仅由 Vite 在构建期枚举本地资源，未匹配时不发请求。
export function indexLocalArt(files: Record<string, string>) {
  const index = new Map<string, string>()
  for (const path of Object.keys(files).sort()) {
    const entry = /^\.\.\/cover-art\/([^/]+)\/(\d{4})\/([^/]+)\.(?:avif|jpe?g|png|svg|webp)$/i.exec(path)
    if (!entry) continue
    const [, artist, year, album] = entry
    const key = releaseKey({ artist, year: Number(year), album })
    if (!index.has(key)) index.set(key, files[path])
  }
  return index
}

const scanned = indexLocalArt(
  import.meta.glob<string>('../cover-art/*/*/*.{avif,jpg,jpeg,png,svg,webp}', {
    eager: true,
    query: '?url&no-inline',
    import: 'default',
  }),
)
export const covers: ReadonlyMap<string, string> = new Map([...scanned, ...indexCovers(manifest)])

export function resolveCover(release: Release, albums: ReadonlyMap<string, Album | null>, images = covers) {
  // 允许合作曲目保留自己的艺人署名。选集或重发版的目标也可能指向原版录音。
  const original = releaseKey(release)
  let key = original
  let albumId: string | undefined
  if ('album' in release) {
    const target = release.recordingId ? albums.get(release.recordingId) : null
    if (target && target.title === release.album && target.year === release.year) {
      albumId = target.albumId
      if (target.artist !== release.artist) key = releaseKey(target)
    }
  } else {
    albumId = release.albumId
  }
  const explicit = albumId ? images.get(albumKey(albumId)) : undefined
  const cover = explicit ?? images.get(original) ?? (key !== original ? images.get(key) : undefined)
  return { key, cover }
}
