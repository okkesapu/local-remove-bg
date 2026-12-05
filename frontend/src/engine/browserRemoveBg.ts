import { removeBackground } from '@imgly/background-removal'
import type { ProcessSettings } from '../types'

export type BrowserRemoveBgResult = {
  dataUrl: string
  inferenceMs: number
  deviceLabel: string
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Failed to decode image'))
    img.src = src
  })
}

function fileToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error || new Error('Failed to read blob'))
    reader.readAsDataURL(blob)
  })
}

function cleanInnerCutoutsOnCanvas(
  fgData: ImageData,
  srcData: ImageData,
  width: number,
  height: number,
): void {
  const alpha = fgData.data
  const src = srcData.data
  let rSum = 0
  let gSum = 0
  let bSum = 0
  let bgCount = 0

  for (let i = 0; i < alpha.length; i += 4) {
    if (alpha[i + 3] < 25) {
      rSum += src[i]
      gSum += src[i + 1]
      bSum += src[i + 2]
      bgCount++
    }
  }
  if (bgCount < 100) return

  const avgR = rSum / bgCount
  const avgG = gSum / bgCount
  const avgB = bSum / bgCount
  const distSqLimit = 12 * 12 * 3

  const total = width * height
  const candidate = new Uint8Array(total)
  for (let p = 0; p < total; p++) {
    const idx = p * 4
    if (alpha[idx + 3] < 25) continue
    const dr = src[idx] - avgR
    const dg = src[idx + 1] - avgG
    const db = src[idx + 2] - avgB
    if (dr * dr + dg * dg + db * db <= distSqLimit) {
      candidate[p] = 1
    }
  }

  const visited = new Uint8Array(total)
  const queue = new Int32Array(total)
  const maxArea = Math.floor(0.04 * total)

  for (let start = 0; start < total; start++) {
    if (!candidate[start] || visited[start]) continue
    let head = 0
    let tail = 0
    queue[tail++] = start
    visited[start] = 1

    while (head < tail) {
      const pos = queue[head++]
      const x = pos % width
      const y = (pos - x) / width
      if (x > 0 && candidate[pos - 1] && !visited[pos - 1]) {
        visited[pos - 1] = 1
        queue[tail++] = pos - 1
      }
      if (x + 1 < width && candidate[pos + 1] && !visited[pos + 1]) {
        visited[pos + 1] = 1
        queue[tail++] = pos + 1
      }
      if (y > 0 && candidate[pos - width] && !visited[pos - width]) {
        visited[pos - width] = 1
        queue[tail++] = pos - width
      }
      if (y + 1 < height && candidate[pos + width] && !visited[pos + width]) {
        visited[pos + width] = 1
        queue[tail++] = pos + width
      }
    }

    if (tail >= 16 && tail <= maxArea) {
      for (let i = 0; i < tail; i++) {
        alpha[queue[i] * 4 + 3] = 0
      }
    }
  }
}

export async function runBrowserRemoveBg(
  file: File,
  sourceDataUrl: string,
  settings: ProcessSettings & { clean_inner_cutouts?: boolean },
): Promise<BrowserRemoveBgResult> {
  const t0 = performance.now()
  const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator
  let deviceUsed: 'gpu' | 'cpu' = hasWebGpu ? 'gpu' : 'cpu'
  let fgBlob: Blob
  try {
    fgBlob = await removeBackground(file, {
      device: deviceUsed,
      output: { format: 'image/png', quality: 1 },
    })
  } catch {
    deviceUsed = 'cpu'
    fgBlob = await removeBackground(file, {
      device: 'cpu',
      output: { format: 'image/png', quality: 1 },
    })
  }
  const inferenceMs = performance.now() - t0

  const fgUrl = await fileToDataUrl(fgBlob)
  const [fgImg, srcImg] = await Promise.all([loadImage(fgUrl), loadImage(sourceDataUrl)])

  const w = fgImg.naturalWidth
  const h = fgImg.naturalHeight

  const fgCanvas = document.createElement('canvas')
  fgCanvas.width = w
  fgCanvas.height = h
  const fgCtx = fgCanvas.getContext('2d', { willReadFrequently: true })
  if (!fgCtx) throw new Error('Canvas 2D context unavailable')
  fgCtx.drawImage(fgImg, 0, 0, w, h)

  if (settings.clean_inner_cutouts) {
    const srcCanvas = document.createElement('canvas')
    srcCanvas.width = w
    srcCanvas.height = h
    const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true })
    if (srcCtx) {
      srcCtx.drawImage(srcImg, 0, 0, w, h)
      const fgData = fgCtx.getImageData(0, 0, w, h)
      const srcData = srcCtx.getImageData(0, 0, w, h)
      cleanInnerCutoutsOnCanvas(fgData, srcData, w, h)
      fgCtx.putImageData(fgData, 0, 0)
    }
  }

  const outCanvas = document.createElement('canvas')
  outCanvas.width = w
  outCanvas.height = h
  const outCtx = outCanvas.getContext('2d')
  if (!outCtx) throw new Error('Canvas 2D context unavailable')

  if (settings.bg_mode === 'color') {
    outCtx.fillStyle = settings.bg_color || '#ffffff'
    outCtx.fillRect(0, 0, w, h)
  } else if (settings.bg_mode === 'blur') {
    outCtx.save()
    outCtx.filter = `blur(${Math.max(1, settings.blur_radius)}px)`
    outCtx.drawImage(srcImg, 0, 0, w, h)
    outCtx.restore()
  } else if (settings.bg_mode === 'image' && settings.custom_bg_file) {
    const bgUrl = await fileToDataUrl(settings.custom_bg_file)
    const bgImg = await loadImage(bgUrl)
    outCtx.drawImage(bgImg, 0, 0, w, h)
  }

  outCtx.drawImage(fgCanvas, 0, 0, w, h)

  const mime = settings.output_format === 'webp' ? 'image/webp' : 'image/png'
  const dataUrl = outCanvas.toDataURL(mime, 0.92)
  return {
    dataUrl,
    inferenceMs,
    deviceLabel: deviceUsed === 'gpu' ? 'Browser WebGPU' : 'Browser WASM',
  }
}
