let audio: AudioContext | undefined

// Only short synthesized interface sounds, never a substitute for a song preview.
export function chime(kind: 'select' | 'open' | 'flip') {
  try {
    audio ??= new AudioContext()
    const ctx = audio
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    const notes = { select: [587], open: [330, 494, 659, 988], flip: [659, 880] }[kind]
    notes.forEach((hz, i) => {
      const t = ctx.currentTime + i * 0.067
      const osc = ctx.createOscillator(),
        gain = ctx.createGain()
      osc.frequency.value = hz
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(0.045, t + 0.016)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'select' ? 0.13 : 0.54))
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.56)
    })
  } catch {
    /* audio may be unavailable in an embedded browser */
  }
}
