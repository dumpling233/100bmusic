import type { Album } from './library'
import { Artwork } from './Artwork'

export function AlbumArt({ album }: { album: Album }) {
  return (
    <div className="album-art" aria-hidden="true">
      <div className="vinyl" />
      <Artwork release={album} />
    </div>
  )
}
