import { createContext, memo, useContext, useState } from 'react'
import { coverThumbnail, resolveCover, type Release } from './covers'
import type { Album } from './library'
import { hashId } from './themes'
import './artwork.css'

export const ArtworkAlbums = createContext<ReadonlyMap<string, Album | null>>(new Map())

// 印刷色按发行版复用。深色与纸色也用于标题，保证小尺寸下的对比度。
const palettes = [
  ['#121937', '#4a5ac5', '#fc8363', '#ffe7bc'],
  ['#20304b', '#518b9a', '#f9b08b', '#f7f4df'],
  ['#112f30', '#278277', '#f7bd4b', '#fcf2bf'],
  ['#432441', '#c55569', '#feac72', '#fff1cd'],
  ['#172442', '#4867a0', '#8de3d9', '#f7eac4'],
  ['#2f2230', '#a8493d', '#df966d', '#ffeebe'],
  ['#1e2436', '#576781', '#c3d5db', '#fffefa'],
  ['#2f174b', '#6944aa', '#ff7ead', '#ffe4b3'],
  ['#23214a', '#526cb2', '#f495aa', '#fff0db'],
  ['#1a293b', '#3c75bd', '#52d3b0', '#f6f7ea'],
  ['#321841', '#aa518a', '#fb9783', '#ffecb2'],
  ['#202522', '#567d63', '#c9d471', '#faf2d5'],
] as const

const marks = Array.from({ length: 14 }, (_, i) => i)

function Motif({ seed, kind }: { seed: number; kind: number }) {
  const [ink, sky, accent, paper] = palettes[(seed >>> 8) % palettes.length]
  const x = 62 + ((seed >>> 16) % 104)
  const y = 62 + ((seed >>> 10) % 36)
  const r = 32 + ((seed >>> 24) % 24)
  switch (kind) {
    case 0:
      return (
        <>
          <circle cx={x} cy={y} r={r} fill={paper} />
          <path fill={sky} opacity=".62" d={`M0 120 66 64 ${x} 115 188 71 240 124V240H0Z`} />
          <path fill={ink} opacity=".48" d="M0 114 40 85 100 143 125 131 163 154 241 101V240H0Z" />
          <path fill={ink} d="M0 122 49 147 75 140 135 171 200 135 240 130V240H0Z" />
          <path fill={accent} d="M85 163Q169 165 120 177T162 190H112Q80 184 118 175T85 163" />
        </>
      )
    case 1:
      return (
        <g transform={`translate(120 109) rotate(${(x % 50) - 25})`}>
          <circle r={r + 16} fill={accent} />
          <path
            d={`M0 -${r + 16}a${r + 16} ${r + 16} 0 0 0 0 ${2 * r + 32}Q${-r} 0 0 -${r + 16}`}
            fill={paper}
          />
          <g fill="none" stroke={paper}>
            <ellipse rx="128" ry="28" strokeWidth="2" />
            <ellipse rx="146" ry="34" />
            <circle r={r + 30} strokeDasharray="1 5" strokeWidth="1.8" />
          </g>
          <circle cx="92" cy="-19" r="7" fill={paper} />
          <circle cx="-79" cy="22" r="4" fill={paper} />
        </g>
      )
    case 2:
      return (
        <g transform={`translate(120 134) rotate(${(seed % 4) * 90}) translate(-120 -120)`}>
          <rect width="120" height="120" fill={ink} />
          <rect x="120" width="120" height="120" fill={paper} />
          <rect y="120" width="120" height="120" fill={accent} />
          <rect x="120" y="120" width="120" height="120" fill={sky} />
          <path d="M0 120A120 120 0 0 1 120 0V120Z" fill={sky} />
          <path d="M120 120A120 120 0 0 1 240 240H120Z" fill={paper} />
          <circle cx="180" cy="60" r="54" fill={accent} />
          <circle cx="60" cy="180" r={r} fill={ink} />
          <path d="M0 240L120 120V240Z" fill={sky} />
        </g>
      )
    case 3:
      return (
        <>
          <circle cx={x} cy={y + 20} r={r + 24} fill={accent} />
          <g transform={`rotate(${(x % 23) - 11} 120 120)`} stroke={paper} strokeWidth="1.6" fill={ink}>
            {marks.map((i) => (
              <path
                key={i}
                d={`M-32 ${90 + i * 8}Q40 ${-8 + i * 12} 112 ${86 + i * 8}T278 ${54 + i * 10}V294H-32Z`}
              />
            ))}
          </g>
        </>
      )
    case 4:
      return (
        <>
          <circle cx={x} cy={y + 10} r={r + 12} fill={paper} />
          <rect y="123" width="240" height="115" fill={sky} />
          {marks.map((i) => (
            <rect
              key={i}
              x={x - 30 + ((seed + i * i * 17) % 32)}
              y={125 + i * 5}
              height="2"
              width={12 + ((seed + i * i) % 34)}
              fill={paper}
            />
          ))}
          <path fill={ink} d="M0 96Q33 117 46 156L99 178Q199 166 240 130V240H0Z" />
          <path fill={accent} d="M158 112V49Q186 87 184 112ZM154 112V67L134 112Z" />
          <path fill={ink} d="M129 116H192L181 125H142Z" />
        </>
      )
    case 5:
      return (
        <>
          <circle cx={x} cy={y + 13} r={r + 10} fill={accent} />
          {marks.map((i) => (
            <g key={i} transform={`translate(${i * 18} ${83 + ((i * i * 5 + i * seed) % 67)})`}>
              <rect height="168" width="19" fill={ink} />
              <path
                d="M6 6V78M12 6V84"
                stroke={paper}
                strokeWidth="3"
                strokeDasharray={i % 2 ? '3 6 3 12' : '3 12 3 5 3 20'}
              />
            </g>
          ))}
          <path fill={ink} d="M0 150 91 169 156 161 240 171V240H0Z" />
        </>
      )
    default:
      return (
        <g transform={`translate(${114 + (x % 22)} 102) rotate(${(x % 32) - 16})`}>
          <path d="M-160 -30H160V30H-160Z" fill={paper} />
          <path d="M-160 -18H160M-160 0H160M-160 18H160" stroke={accent} strokeWidth="9" />
          <circle r="80" fill={ink} stroke={paper} strokeWidth="2" />
          <g fill="none" stroke={paper} opacity=".3">
            <circle r="73" />
            <circle r="60" strokeWidth="2" />
            <circle r="46" />
            <circle r="37" strokeDasharray="1 3" />
          </g>
          <path d="M-55 -51A75 75 0 0 1 -17 -73L17 73A75 75 0 0 1 55 51Z" fill={paper} opacity=".18" />
          <circle r="28" fill={accent} />
          <path d="M-28 0A28 28 0 0 1 28 0Z" fill={paper} />
          <circle r="5" fill={ink} />
        </g>
      )
  }
}

// 中日韩文字及宽字母按全宽预留。卡片和详情另有完整发行名。
function titleLabel(name: string) {
  let units = 0
  let value = ''
  for (const char of name) {
    units += /[a-zA-Z0-9 ,.'-]/.test(char) && !/[MW]/.test(char) ? 0.65 : 1
    if (units > 11) return { label: value.trimEnd() + '…', size: 16 }
    value += char
  }
  return { label: value, size: units <= 7 ? 25 : 18 }
}

function SleeveImage({ remote, local, eager = false }: { remote?: string; local?: string; eager?: boolean }) {
  const [failed, setFailed] = useState(false)
  const src = failed ? local : remote ?? local
  if (!src) return null
  return (
    <img
      key={src}
      ref={(el) => {
        // 已命中浏览器内存缓存的封面同步标为已加载，消除详情一镜到底或切页时的首帧底图闪烁
        if (el && el.complete && el.naturalWidth > 0) el.dataset.loaded = 'true'
      }}
      className="sleeve"
      alt=""
      src={src}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={(event) => { event.currentTarget.dataset.loaded = 'true' }}
      onError={(event) => {
        event.currentTarget.hidden = true
        if (src === remote) setFailed(true)
      }}
    />
  )
}

export const Artwork = memo(function Artwork({
  release,
  compact = false,
  thumb = false,
  eager = false,
}: {
  release: Release
  compact?: boolean
  thumb?: boolean
  eager?: boolean
}) {
  const { key, cover } = resolveCover(release, useContext(ArtworkAlbums))
  const remote = coverThumbnail(release.coverArt, thumb ? 'thumb' : 'full')
  const seed = hashId(key)
  const [ink, sky, accent, paper] = palettes[(seed >>> 8) % palettes.length]
  // 保留已有封套的种子，只将部分夜景变体换成双色黑胶。
  const kind = seed % 6 === 5 && seed >= 0x80000000 ? 6 : seed % 6
  const { label, size } = titleLabel('album' in release ? release.album : release.title)
  const bright = kind === 2 || kind === 4
  return (
    <span className="release-art" aria-hidden="true">
      <svg
        className="sleeve"
        viewBox="0 0 240 240"
        style={{ background: `linear-gradient(165deg, ${ink}, ${sky} 35%, ${accent} 65%, ${paper})` }}
      >
        <Motif seed={seed} kind={kind} />
        {!compact && (
          <>
            <rect y="188" width="240" height="52" fill={bright ? paper : ink} />
            <g fill={bright ? ink : paper} fontWeight="700">
              <text x={bright ? 120 : 18} y="222" textAnchor={bright ? 'middle' : 'start'} fontSize={size}>
                {label}
              </text>
            </g>
            <rect x="14" y="14" width="62" height="21" fill={ink} />
            <text
              x="45"
              y="29"
              textAnchor="middle"
              fontSize="14"
              fontWeight="700"
              fill={paper}
              letterSpacing="2"
            >
              {release.year}
            </text>
            <path d="M7 0V240" stroke="white" opacity=".22" />
          </>
        )}
      </svg>
      {(remote || cover) && <SleeveImage key={remote ?? cover} remote={remote} local={cover} eager={eager} />}
    </span>
  )
})
