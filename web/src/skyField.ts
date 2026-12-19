// 星尘只在初次布局和尺寸变化时绘制。两层合计最多约 120 万像素。
export function drawDust(canvas: HTMLCanvasElement, near: boolean) {
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  if (!w || !h) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const ratio = Math.min(window.devicePixelRatio || 1, 1.25, Math.sqrt(600_000 / (w * h)))
  canvas.width = Math.max(1, Math.round(w * ratio))
  canvas.height = Math.max(1, Math.round(h * ratio))
  ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
  ctx.fillStyle = near ? '#f4f0ff' : '#d7cdff'

  // 固定种子，切换卡包或从后台恢复时星空不会重新随机排列。
  let seed = near ? 51371 : 87103
  const random = () => (seed = Math.imul(48271, seed) >>> 0) / 4294967296
  const count = Math.min(near ? 240 : 620, (w * h) / (near ? 3100 : 1160))
  for (let i = 0; i < count; i++) {
    const x = random() * w
    const v = random()
    const size = near ? 1 + random() ** 3 * 1.5 : 0.7 + random() * 0.6
    // 将上下边缘的淡出烘进点阵，避免在动态层上叠加整屏遮罩。
    ctx.globalAlpha = (0.22 + random() * 0.48) * Math.min(1, v * 7, (1 - v) * 4)
    ctx.fillRect(x, v * h, size, size)
  }
}
