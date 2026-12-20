import type { Rarity } from './game'

let audio: AudioContext | undefined

// Only short synthesized interface sounds, never a substitute for a song preview.
export function chime(kind: 'select' | 'open' | 'flip', rarity?: Rarity) {
  try {
    if (!audio || audio.state === 'closed') audio = new AudioContext()
    const ctx = audio
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    const isApex = rarity === 'UR' || rarity === 'SP' || rarity === 'SSP' || rarity === 'SEC'
    const isHigh = rarity === 'SR' || rarity === 'SSR'
    const notes =
      kind === 'select'
        ? [587]
        : kind === 'open'
          ? [330, 494, 659, 988]
          : isApex
            ? [659, 880, 1047, 1319, 1760]
            : isHigh
              ? [587, 740, 880, 1175]
              : [659, 880]
    const step = kind === 'flip' && (isApex || isHigh) ? 0.052 : 0.067
    const peak = kind === 'flip' && isApex ? 0.052 : kind === 'flip' && isHigh ? 0.048 : 0.045
    const decay = kind === 'select' ? 0.13 : isApex ? 0.68 : 0.54
    notes.forEach((hz, i) => {
      const t = ctx.currentTime + i * step
      const osc = ctx.createOscillator(),
        gain = ctx.createGain()
      osc.type = kind === 'flip' && isApex && i >= 2 ? 'triangle' : 'sine'
      osc.frequency.value = hz
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(peak, t + 0.016)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + decay)
      osc.connect(gain).connect(ctx.destination)
      osc.onended = () => {
        try {
          osc.disconnect?.()
          gain.disconnect?.()
        } catch {
          /* ignore already disconnected nodes */
        }
      }
      osc.start(t)
      osc.stop(t + decay + 0.03)
    })
  } catch {
    /* audio may be unavailable in an embedded browser */
  }
}
