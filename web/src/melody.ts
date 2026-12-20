import type { Melody } from './game'

const scenes = [
  '暮色',
  '浅夏',
  '月光',
  '花火',
  '雪夜',
  '星屑',
  '晚霞',
  '青空',
  '微雨',
  '霓虹',
  '雾中',
  '风铃',
  '山间',
  '海上',
  '清晨',
  '日暮',
]
const objects = [
  '电台',
  '来信',
  '岛屿',
  '列车',
  '航线',
  '回声',
  '诗篇',
  '庭院',
  '涟漪',
  '慢舞',
  '漫游',
  '梦境',
  '唱片',
  '花园',
  '灯塔',
  '絮语',
]
const styles = ['玻璃琴', '柔光电钢', '木琴', '星空合成器'] as const
const keys = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']
const sampleRate = 22050
const DESCRIBE_CACHE_MAX = 512
const RENDER_CACHE_MAX = 16

export type MelodyDescription = {
  title: string
  style: (typeof styles)[number]
  bpm: number
  tonic: number
  minor: boolean
  key: string
}

const describeCache = new Map<number, MelodyDescription>()
const renderCache = new Map<number, Float32Array<ArrayBuffer>>()

function setBounded<K, V>(cache: Map<K, V>, key: K, value: V, limit: number) {
  if (cache.has(key)) cache.delete(key)
  else if (cache.size >= limit) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(key, value)
}

// Derive the same arrangement from the stored seed on every visit.
function randomSequence(seed: number) {
  // Nearby seeds should not all share the same key.
  let state = Math.imul(seed ^ (seed >>> 16), 0x85ebca6b)
  state = Math.imul(state ^ (state >>> 13), 0xc2b2ae35)
  return (limit: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 4294967296) * limit)
  }
}

export function describeMelody({ seed }: Melody): MelodyDescription {
  const cached = describeCache.get(seed)
  if (cached) {
    describeCache.delete(seed)
    describeCache.set(seed, cached)
    return cached
  }
  const pick = randomSequence(seed)
  const tonic = 56 + pick(12)
  const minor = pick(2) === 1
  const bpm = 88 + pick(36)
  const style = styles[pick(styles.length)]
  const info: MelodyDescription = {
    title: scenes[pick(scenes.length)] + objects[pick(objects.length)],
    style,
    bpm,
    tonic,
    minor,
    key: keys[tonic % 12] + (minor ? ' 小调' : ' 大调'),
  }
  setBounded(describeCache, seed, info, DESCRIBE_CACHE_MAX)
  return info
}

// Exact synthesized duration in seconds without computing waveform samples.
export function melodyDuration(melody: Melody): number {
  const { bpm } = describeMelody(melody)
  return Math.ceil(sampleRate * (12 * (60 / bpm) + 0.5)) / sampleRate
}

// Four 3/4 bars. Reprise the opening motif in bar three and resolve to the tonic.
export function renderMelody(melody: Melody): Float32Array<ArrayBuffer> {
  const cached = renderCache.get(melody.seed)
  if (cached) {
    renderCache.delete(melody.seed)
    renderCache.set(melody.seed, cached)
    return cached
  }
  const { tonic, minor, style, bpm } = describeMelody(melody)
  const pick = randomSequence(melody.seed ^ 0x9e3779b9)
  const scale = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]
  const progression = [
    [0, 3, 4, 0],
    [0, 5, 3, 0],
    [3, 0, 4, 0],
    [5, 3, 4, 0],
  ][pick(4)]
  const motif = [pick(3), pick(3), 1 + pick(2), pick(2)]
  const pattern = [
    [0, 1, 2, 4],
    [0, 2, 3, 5],
    [0, 2, 4, 5],
    [0, 1, 3, 4],
  ][pick(4)]
  const beat = 60 / bpm
  const sound = new Float32Array(Math.ceil(sampleRate * (12 * beat + 0.5)))
  const harmonic = { 玻璃琴: 3.01, 柔光电钢: 2, 木琴: 4.03, 星空合成器: 1.006 }[style]
  const sustain = { 玻璃琴: 0.85, 柔光电钢: 0.7, 木琴: 0.42, 星空合成器: 0.95 }[style]

  function tone(degree: number, at: number, length: number, volume: number, lead = false) {
    const midi = tonic + 12 * Math.floor(degree / 7) + scale[(degree + 14) % 7]
    const omega = (2 * Math.PI * 440 * 2 ** ((midi - 69) / 12)) / sampleRate
    const offset = Math.round(at * beat * sampleRate)
    const size = Math.min(Math.round(length * beat * sampleRate), sound.length - offset)
    const attack = sampleRate * (lead ? 0.008 : 0.03)
    for (let i = 0; i < size; i++) {
      const envelope = Math.min(1, i / attack) * (1 - i / size) ** 2
      const phase = i * omega
      const overtones = lead ? 0.24 * Math.sin(harmonic * phase) * envelope : 0
      sound[offset + i] += volume * envelope * (Math.sin(phase) + overtones)
    }
  }

  progression.forEach((root, bar) => {
    const at = bar * 3
    tone(root - 14, at, 3, 0.084)
    for (let n = 0; n < 3; n++) {
      const delayed = style === '木琴' || style === '玻璃琴'
      tone(root + 2 * n - 7, at + n * (delayed ? 0.5 : 0.06), delayed ? 1.5 : 3, 0.042)
    }
    if (bar === 3) {
      tone(4, at, 1, 0.11, true)
      tone(0, at + 1, 2.1, 0.13, true)
      return
    }
    pattern.forEach((step, i) => {
      const note = bar === 1 ? pick(3) : motif[i]
      const degree = root + 2 * note
      tone(
        degree > 7 ? degree - 7 : degree,
        at + step / 2,
        sustain * (i === 3 ? 1.5 : 1),
        i ? 0.112 : 0.13,
        true,
      )
    })
  })
  // A short, quiet echo gives the last note a natural tail.
  const delay = Math.round(beat * sampleRate * 0.75)
  for (let i = delay; i < sound.length; i++) {
    sound[i] += 0.15 * sound[i - delay]
  }
  setBounded(renderCache, melody.seed, sound, RENDER_CACHE_MAX)
  return sound
}

let audio: AudioContext | undefined
let stopActive: (() => void) | undefined

export function stopMelody() {
  stopActive?.()
}

// A user starts a preview or a queue. Only a natural end may advance the queue.
export function playMelody(
  melody: Melody,
  onEnd: (failed: boolean, completed: boolean) => void,
  offset = 0,
): (() => void) & { position?: () => number } {
  stopActive?.()
  let source: AudioBufferSourceNode | undefined
  let ended = false
  function finish(failed: boolean, completed = false) {
    if (ended) return
    ended = true
    if (stopActive === stop) stopActive = undefined
    if (source) {
      source.onended = null
      try {
        source.disconnect()
      } catch {
        /* ignore disconnect error on already-released nodes */
      }
    }
    onEnd(failed, completed)
  }
  function stop() {
    if (ended) return
    if (source) {
      source.onended = null
      try {
        source.stop()
      } catch {
        /* ignore InvalidStateError if source has already ended */
      }
    }
    finish(false)
  }
  try {
    if (!audio || audio.state === 'closed') audio = new AudioContext()
    if (audio.state !== 'running') void audio.resume().catch(() => finish(true))
    const samples = renderMelody(melody)
    const buffer = audio.createBuffer(1, samples.length, sampleRate)
    buffer.copyToChannel(samples, 0)
    source = audio.createBufferSource()
    source.buffer = buffer
    source.connect(audio.destination)
    source.onended = () => finish(false, true)
    // The audio clock stands still while the device is suspended, unlike the UI clock.
    const context = audio
    const startedAt = context.currentTime
    const duration = samples.length / sampleRate
    const start = Math.min(Math.max(0, offset), duration)
    if (Number.isFinite(startedAt)) {
      stop.position = () => Math.min(duration, start + Math.max(0, context.currentTime - startedAt))
    }
    source.start(0, start)
    stopActive = stop
  } catch {
    finish(true)
  }
  return stop
}
