import { memo, useId } from 'react'

type ArtItem = { id: string; category: string; tier: number }
type Finish = { metal: string; enamel: string; edge: string; ink: string; shine: string }

// Each 32 × 32 engraving identifies a different sleeve, genre or milestone.
const dies: Record<string, [number, string]> = {
  basic: [263, 'M16 2L20 12L30 16L20 20L16 30L12 20L2 16L12 12Z'],
  mix: [164, 'M3 8H8C16 8 16 24 24 24H29M3 24H8L12 20M20 12L24 8H29M25 4L29 8L25 12M25 20L29 24L25 28'],
  rare: [211, 'M25 22A12 12 0 0 1 10 5A12 12 0 1 0 25 22ZM23 4V14M18 9H28'],
  studio: [324, 'M6 4V10M6 16V28M16 4V19M16 25V28M26 4V7M26 13V28M3 13H9M13 22H19M23 10H29'],
  mega: [285, 'M16 5A11 11 0 1 0 16 27A11 11 0 1 0 16 5M4 18Q-4 29 16 20Q36 11 28 10'],
  gold: [40, 'M6 22L3 9L11 15L16 5L21 15L29 9L26 22ZM7 27H25'],
  mandarin: [342, 'M16 8C3-3 0 12 9 14C-4 22 10 31 16 22C22 31 36 22 23 14C32 12 29-3 16 8ZM16 14V17'],
  global: [208, 'M16 4A12 12 0 1 0 16 28A12 12 0 1 0 16 4M16 4Q5 16 16 28Q27 16 16 4M4 16H28'],
  asia: [178, 'M2 26L12 9L23 26ZM19 18L23 13L30 26H23M21 5H22'],
  scores: [24, 'M3 8H29V24H3ZM8 8V24M24 8V24M3 16H8M24 16H29M14 13L18 16L14 19Z'],
  jpop: [329, 'M3 20H29M6 25H26M8 20A8 8 0 0 1 24 20M16 4V6M4 9L6 11M28 9L26 11'],
  rock: [353, 'M26 6L14 18M24 4L28 8M18 17Q21 20 16 22C11 40-8 19 9 16Q11 10 15 14M9 22L11 24'],
  groove: [190, 'M4 12V20M10 6V26M16 11V21M22 4V28M28 12V20'],
  acoustic: [77, 'M9 24Q0 8 28 5Q28 31 9 24ZM5 28L20 13'],
  retro: [34, 'M3 7H29V25H3ZM9 25L12 20H20L23 25M10 13H11M21 13H22'],
  fresh: [144, 'M4 24L13 14L18 19L28 7M19 7H28V16'],
  album: [255, 'M5 5H27V27H5ZM16 5V27M5 16H27'],
  pop: [343, 'M16 3L20 12L30 13L22 20L24 29L16 24L8 29L10 20L2 13L12 12Z'],
  game: [260, 'M11 4V8M21 4V8M7 12H25V17H29V24H24L21 20H11L8 24H3V17H7ZM10 16H11M21 16H22'],
  indie: [8, 'M4 16L16 4L28 16L16 28ZM16 14V18'],
  electronic: [180, 'M18 2L5 18H15L13 30L27 12H17Z'],
  hiphop: [18, 'M4 24V15A12 12 0 0 1 28 15V24M4 18H10V26H4ZM28 18H22V26H28Z'],
  rnb: [307, 'M16 26L6 16C-3 5 13 2 16 11C19 2 35 5 26 16Z'],
  jazz: [222, 'M24 4Q13 8 17 17C21 26 7 30 5 17L11 14M19 10L24 12M4 18L10 12'],
  radio: [32, 'M4 10H28V26H4ZM9 10L24 3M10 16V20M16 16H23M16 21H20'],
  signal: [48, 'M10 6Q0 16 10 26M22 6Q32 16 22 26M16 13V19'],
  ten: [24, 'M16 3L29 10L16 17L3 10ZM3 16L16 23L29 16M3 22L16 29L29 22'],
  crossfade: [302, 'M3 8Q16 8 16 16T29 24M3 24Q16 24 16 16T29 8'],
  harmony: [343, 'M12 24V8L25 5V21M12 13L25 10M12 24a4 3 0 1 1-8 0a4 3 0 1 1 8 0M25 21a4 3 0 1 1-8 0a4 3 0 1 1 8 0'],
}
const aliases: Record<string, string> = {
  score: 'scores', folk: 'acoustic', octave: 'groove', orchestra: 'gold',
  thousand: 'pop', airwaves: 'groove', encore: 'gold', maestro: 'gold', symphony: 'harmony',
  'a-side': 'indie', store: 'album', museum: 'ten', 'grand-hall': 'gold', vault: 'retro',
  archive: 'groove', atlas: 'global', cosmos: 'mega', chorus: 'harmony', festival: 'pop',
}
const hues: Record<string, number> = {
  开包: 36, 包种: 266, 录音: 203, 曲风: 338, 旋律: 169, 稀有度: 277,
  warmup: 38, thousand: 38, airwaves: 15, museum: 220, archive: 183, chorus: 246,
  atlas: 179, festival: 228, sketchbook: 146, symphony: 191, light: 43, starlight: 198,
  crimson: 350, obsidian: 33, spectrum: 166, spotlights: 310, platinum: 223, aurora: 183, supernova: 344,
}

function Engraving({ path, finish }: { path: string; finish: Finish }) {
  return (
    <g transform="translate(84 59)">
      <circle cx="16" cy="16" r="21" fill={finish.ink} stroke={finish.metal} strokeWidth="4" />
      <path d={path} fill="none" stroke={finish.edge} strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round" />
    </g>
  )
}

function Sculpture({ category, die, finish, large }: {
  category: string
  die: string
  finish: Finish
  large: boolean
}) {
  const { metal, enamel, edge, ink, shine } = finish
  switch (category) {
    case '包种':
      return (
        <>
          <path d="M65 32L24 46L53 131L99 115L147 131L176 46L135 32Z" fill={ink} stroke={metal} strokeWidth="5" />
          <path d="M40 51L60 44L71 114L62 118ZM160 51L140 44L129 114L138 118Z" fill={enamel} />
          <path d="M57 13H143L140 72L144 131H56L60 72Z" fill={enamel} stroke={metal} strokeWidth="4" />
          <path d="M57 12H143V25H57ZM56 119H144V132H56Z" fill={metal} />
          <path d="M60 19H141M60 125H141" stroke={ink} strokeWidth="10" strokeDasharray="2 4" opacity=".5" />
          <path d="M60 25H135L61 87ZM142 65L85 119H141Z" fill={shine} opacity=".22" />
          <circle cx="100" cy="75" r="32" fill={ink} stroke={edge} strokeWidth="2" />
          <path d="M76 54Q89 43 100 43V75L121 99Q110 108 100 107V75Z" fill={shine} opacity=".35" />
          <Engraving path={die} finish={finish} />
          <path d="M38 95L72 125L100 134L128 125L162 95L138 134L100 147L62 134Z" fill={metal} />
        </>
      )
    case '录音':
      return (
        <>
          <circle cx="100" cy="76" r="63" fill={ink} stroke={metal} strokeWidth="8" />
          <path d="M48 43Q60 23 84 17L100 76L152 109Q139 130 116 135L100 76Z" fill={enamel} opacity=".78" />
          <path d="M56 33L100 76L79 18ZM144 119L100 76L121 134Z" fill={shine} opacity=".35" />
          <circle cx="100" cy="76" r="51" stroke={edge} strokeOpacity=".46" fill="none" strokeWidth="1.6" />
          {large && <circle cx="100" cy="76" r="42" stroke={edge} strokeOpacity=".6" fill="none" strokeDasharray="1 3" />}
          <circle cx="100" cy="76" r="32" fill={enamel} stroke={metal} strokeWidth="4" />
          <Engraving path={die} finish={finish} />
          <path d="M21 81Q41 130 100 132Q159 130 179 81Q164 145 100 148Q36 145 21 81" fill={metal} />
          <path d="M159 37L148 82L129 99" stroke={edge} strokeWidth="6" fill="none" />
          <circle cx="159" cy="37" r="12" fill={enamel} stroke={metal} strokeWidth="4" />
          <path d="M118 99L135 86L145 99L126 112Z" fill={metal} />
        </>
      )
    case '曲风':
      return (
        <>
          <path d="M42 74V84A58 58 0 0 0 158 84V74" fill="none" stroke={metal} strokeWidth="13" />
          <path d="M29 64H171V86H29Z" fill={metal} />
          <rect x="59" y="9" width="82" height="113" rx="41" fill={metal} stroke={edge} strokeWidth="2" />
          <path d="M71 46Q76 14 100 18Q125 16 129 46V83Q125 113 100 113Q75 113 71 83Z" fill={enamel} />
          <path d="M84 31H116M76 43H124M73 55H127M70 68H130M70 81H130M76 93H124M86 105H114"
            fill="none" stroke={ink} strokeWidth="7" strokeLinecap="round" />
          <path d="M94 11H106V119H94Z" fill={metal} />
          <path d="M37 64H47V87H37ZM153 64H163V87H153Z" fill={ink} />
          <Engraving path={die} finish={finish} />
        </>
      )
    case '旋律':
      return (
        <>
          <path d="M66 41H134M75 41V113M87 41V123M100 41V131M113 41V123M125 41V113"
            fill="none" stroke={edge} strokeWidth="3" />
          <path d="M100 147C24 118 29 78 49 51C71 19 37 19 48 42C22 31 45 0 66 21C94 48 19 77 100 117C181 77 106 48 134 21C155 0 178 31 152 42C163 19 129 19 151 51C171 78 176 118 100 147Z"
            fill={metal} stroke={edge} strokeWidth="2" />
          <path d="M44 70Q38 112 100 128Q162 112 156 70Q176 116 100 143Q24 116 44 70" fill={enamel} />
          <path d="M58 39Q87 39 100 14Q113 39 142 39L140 47H60Z" fill={metal} />
          <path d="M90 36L100 16L110 36L100 46Z" fill={enamel} />
          <circle cx="100" cy="83" r="28" fill={ink} stroke={metal} strokeWidth="4" />
          {die === dies.basic[1] ? (
            <path d="M98 62L114 73Q117 82 109 84Q112 76 103 75V94C103 106 78 102 86 90Q91 84 98 87Z" fill={edge} />
          ) : (
            <path transform="translate(81 64) scale(1.2)" d={die} fill="none" stroke={edge} strokeWidth="3.2" strokeLinejoin="round" />
          )}
        </>
      )
    case '稀有度':
      return (
        <>
          <path d="M100 142L20 89L53 97L16 46L71 61L100 7L129 61L184 46L147 97L180 89Z" fill={metal} />
          <path d="M100 12L148 66L100 138L52 66Z" fill={enamel} stroke={edge} strokeWidth="3" />
          <path d="M52 66L100 12L80 66H120L100 138Z" fill={shine} opacity=".6" />
          <path d="M52 66H80L100 138ZM100 12L148 66H120Z" fill={ink} opacity=".45" />
          <path d="M100 12L80 66L100 138L120 66ZM52 66H148" fill="none" stroke={edge} strokeWidth="2" />
          <path d="M100 39Q101 65 123 66Q103 69 100 98Q97 69 77 66Q99 65 100 39Z" fill={shine} />
          <path d="M36 107L100 134L164 107L133 137L100 148L67 137Z" fill={metal} />
        </>
      )
    default:
      return (
        <>
          <path d="M63 42Q6 14 27 70Q35 92 80 104M137 42Q194 14 173 70Q165 92 120 104"
            stroke={metal} strokeWidth="11" fill="none" />
          <path d="M49 26H151Q145 126 100 143Q55 126 49 26" fill={metal} stroke={edge} strokeWidth="2" />
          <path d="M59 44Q100 53 141 44Q134 107 100 127Q66 107 59 44" fill={enamel} />
          <path d="M64 44L83 46Q73 85 94 120Q65 99 64 44" fill={shine} opacity=".42" />
          <ellipse cx="100" cy="26" rx="55" ry="12" fill={ink} stroke={metal} strokeWidth="7" />
          <path d="M49 26Q100 38 151 26Q139 45 100 44Q61 45 49 26Z" fill={metal} />
          <Engraving path={die} finish={finish} />
          {large && <path d="M88 103Q100 113 112 103M83 28Q100 32 117 28" stroke={edge} strokeWidth="1.5" fill="none" />}
        </>
      )
  }
}

// The number of inset stones remains legible on mobile, independent of the colour of the metal.
const stones = Array.from({ length: 5 }, (_, count) =>
  Array.from({ length: count }, (_, i) => `M${100 + (2 * i + 1 - count) * 9} 173l6 6-6 6-6-6Z`).join(''),
)
const trim = [0, 22, 218, 40, 266]

export const TrophyArt = memo(function TrophyArt({ item, won, large = false }: {
  item: ArtItem
  won: boolean
  large?: boolean
}) {
  const id = useId()
  const key = item.id.replace(/^(pack|genre)-/, '')
  const engraving = dies[aliases[key] ?? key]
  const die = engraving?.[1] ?? dies.basic[1]
  const hue = hues[item.id] ?? (/^(pack|genre)-/.test(item.id) ? engraving?.[0] : undefined) ?? hues[item.category] ?? 260
  const tier = item.tier
  const metalHue = trim[tier]
  const colour = (h: number, light: number) =>
    won ? `hsl(${h} 90% ${light}%)` : `hsl(${h} 28% ${light * .76}%)`
  const finish = {
    metal: `url(#${id}-metal)`,
    enamel: `url(#${id}-enamel)`,
    edge: colour(metalHue, 86),
    ink: '#161328',
    shine: won ? '#fffef4' : '#c2c4dc',
  }
  const { metal, enamel, edge, ink, shine } = finish
  return (
    <svg className="trophy-art" aria-hidden="true" focusable="false" viewBox="0 0 200 200"
      width="100%" height="100%" style={{ display: 'block' }}>
      <defs>
        <linearGradient id={id + '-metal'} x2="1" y2=".1">
          <stop stopColor={colour(metalHue, 38)} />
          <stop offset=".2" stopColor={shine} />
          <stop offset=".33" stopColor={colour(metalHue, 78)} />
          <stop offset=".58" stopColor={colour(metalHue, 36)} />
          <stop offset=".78" stopColor={colour(tier === 4 ? 42 : metalHue, 75)} />
          <stop offset=".88" stopColor={shine} />
          <stop offset="1" stopColor={colour(tier === 4 ? 193 : metalHue, 45)} />
        </linearGradient>
        <linearGradient id={id + '-enamel'} x1=".2" x2=".8" y2="1">
          <stop stopColor={colour(hue, 94)} />
          <stop offset=".27" stopColor={colour(hue, 64)} />
          <stop offset=".68" stopColor={colour(hue + 19, 27)} />
          <stop offset="1" stopColor={colour(hue, 75)} />
        </linearGradient>
      </defs>
      <path d="M84 132H116Q103 155 139 161H61Q97 155 84 132" fill={metal} />
      <Sculpture category={item.category} die={die} finish={finish} large={large} />
      <path d="M79 141H121L115 147H85ZM63 157H137L149 168H51ZM50 186H150L156 193H44Z" fill={metal} />
      <path d="M51 168H149L151 188H49Z" fill={ink} stroke={metal} strokeWidth="3" />
      <path d={stones[tier]} fill={enamel} stroke={edge} strokeWidth="1.5" />
      {large && <path d="M57 178H64M136 178H143M61 164H139" stroke={edge} strokeWidth="1.5" />}
      {won && (
        <path d="M38 11Q38 24 50 24Q38 24 38 37Q38 24 26 24Q38 24 38 11ZM159 109Q159 129 176 129Q159 129 159 149Q159 129 142 129Q159 129 159 109Z" fill={shine} />
      )}
    </svg>
  )
})
