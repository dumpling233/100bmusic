import { memo, useId, useMemo } from 'react'

// A printed waveform with an orbital motif. Its paths are stable across redraws.
// Collapses 32 stars + 45 waveform bars into 3 SVG paths (85 -> 13 DOM nodes) for 60fps bulk reveals.
export const WaveArt = memo(function WaveArt({ seed }: { seed: number }) {
  const id = useId()
  const hue = (seed >>> 0) % 360
  const center = 86 + ((seed >>> 8) % 65)
  const waves = 2 + ((seed >>> 12) % 4)
  const tilt = 14 + ((seed >>> 16) % 15)
  const { bigStars, smallStars, wavePath } = useMemo(() => {
    let big = ''
    let small = ''
    for (let i = 0; i < 32; i++) {
      const cx = (i * i * 29 + center) % 240
      const cy = (i * 41 + tilt) % 182
      if (i % 9 === 0) big += `M${cx} ${cy}h.01`
      else small += `M${cx} ${cy}h.01`
    }
    let bars = ''
    for (let i = 0; i < 45; i++) {
      const x = +(i * 4.7 + 16).toFixed(1)
      const h = 1 + Math.abs(Math.sin(i * waves * 0.08 + tilt) * Math.sin(i + center)) * 17
      bars += `M${x} ${(147 - h).toFixed(1)}v${(h * 2).toFixed(1)}`
    }
    return { bigStars: big, smallStars: small, wavePath: bars }
  }, [center, waves, tilt])
  return (
    <svg className="mel-art" aria-hidden="true" viewBox="0 0 240 182">
      <defs>
        <linearGradient id={id} x2=".8" y2="1">
          <stop stopColor={`hsl(${hue + 35} 70% 15%)`} />
          <stop offset=".68" stopColor={`hsl(${hue} 64% 52%)`} />
          <stop offset="1" stopColor={`hsl(${hue - 40} 85% 72%)`} />
        </linearGradient>
        <linearGradient id={id + 'moon'} x2=".38" y2="1">
          <stop stopColor="#ffffed" />
          <stop offset=".6" stopColor="var(--card-color)" />
          <stop offset="1" stopColor="var(--card-color)" stopOpacity=".08" />
        </linearGradient>
      </defs>
      <rect width="240" height="182" fill={'url(#' + id + ')'} />
      <path d={smallStars} stroke="#fff" opacity=".8" strokeWidth="1.4" strokeLinecap="round" fill="none" />
      <path d={bigStars} stroke="#fff" opacity=".8" strokeWidth="3" strokeLinecap="round" fill="none" />
      <circle cx={center} cy="73" r="47" fill={'url(#' + id + 'moon)'} />
      <g stroke="#fff" fill="none" opacity=".8" transform={`rotate(${-tilt} ${center} 73)`}>
        <ellipse cx={center} cy="73" rx="86" ry="16" />
        <ellipse cx={center} cy="73" rx="108" ry="22" strokeDasharray="1 4" />
      </g>
      <path d={`M${center - 58} 48l2 10 10 2-10 2-2 10-2-10-10-2 10-2z`} fill="white" />
      <path d="M0 116 Q45 78 102 114 T240 94 V182H0Z" fill="#141129" opacity=".48" />
      <path d="M0 130 Q54 90 117 122 T240 105 V182H0Z" fill="#141129" opacity=".84" />
      <path
        d="M10 24V10H24 M216 10H230V24 M10 158V172H24 M216 172H230V158"
        fill="none"
        stroke="white"
        opacity=".65"
      />
      <path d="M16 123H224 M16 171H224" stroke="#fff" strokeDasharray="1 6" opacity=".48" />
      <path className="mel-wave" d={wavePath} stroke="var(--card-color)" strokeWidth="2.5" strokeLinecap="round" fill="none" />
    </svg>
  )
})
