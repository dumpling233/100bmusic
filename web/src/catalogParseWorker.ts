// Off-main-thread gzip decompression & JSON parsing for the 77k-track catalog index.
// Keeps the 3D WebGL stage and UI at 60fps during startup hydration.

const decoder = new TextDecoder('utf-8', { fatal: true })

async function unpackBytes(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  const prefix = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength))
  if (prefix[0] === 0x1f && prefix[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    return new Response(stream).arrayBuffer()
  }
  return bytes
}

self.onmessage = async (event: MessageEvent<{ id: number; bytes: ArrayBuffer }>) => {
  const { id, bytes } = event.data
  try {
    const raw = await unpackBytes(bytes)
    const data: unknown = JSON.parse(decoder.decode(raw))
    ;(self as unknown as Worker).postMessage({ id, data })
  } catch (err) {
    const message = err instanceof Error ? err.message : '曲库解析失败'
    ;(self as unknown as Worker).postMessage({ id, error: message })
  }
}
