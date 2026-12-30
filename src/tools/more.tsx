import { useEffect, useRef, useState, type ReactElement } from 'react'
import JSZip from 'jszip'
import mammoth from 'mammoth'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { decodeAudio, encodeWav } from '../lib/audio'
import { concatAudio, processAudio, spectrogramCanvas } from '../lib/audioFx'
import { extractGifFrames, gifFrameCount } from '../lib/gifFrames'
import { applyNamedEffect, extractPalette, fitImage, pngToIco, readJpegExif, renderTextImage, stripImageMetadata } from '../lib/imageTools'
import { decryptPdf, encryptPdf, permissionFlags } from '../lib/pdfCrypt'
import { bookletPdf, cropPdf, flattenPdf, inspectPdf, interleavePdfs, nUpPdf, pdfTextToXlsx, redactPdf, stampPdfMode, unlockPdf } from '../lib/pdfTools'
import { captureVideoFrames, recordProcessedVideo, videoToGif } from '../lib/videoTools'
import { canvasToBlob as canvasBlob } from '../lib/image'
import { detectFile } from '../lib/detect'
import { pemWrap } from '../lib/crypto'
import { lineDiff } from '../lib/logic'
import { randomBytes, toBase64 } from '../lib/crypto'
import { csvToObjects, objectsToCsv, parseCsv, toCsv } from '../lib/csv'
import { downloadBlob } from '../lib/download'
import { canvasToBlob, drawToCanvas, loadImage, processPixels } from '../lib/image'
import { extractPages, htmlToPdf, loadPdf, renderPdfPages, savePdf, slidesToPdf, textToPdf } from '../lib/pdf'
import { generateOpenSshKey } from '../lib/ssh'
import { ALIASES, MORE_TOOLS } from '../moreCatalog'
import { FILE_COMPONENTS } from './files'
import { IMAGE_COMPONENTS } from './images'
import { INTERACTIVE_COMPONENTS } from './interactive'
import { FilePick, Output, TransformTool, useStagedFile } from './kit'
import { PDF_COMPONENTS } from './pdf'
import { TRANSFORM_COMPONENTS } from './transforms'

const EXISTING = { ...TRANSFORM_COMPONENTS, ...IMAGE_COMPONENTS, ...PDF_COMPONENTS, ...FILE_COMPONENTS, ...INTERACTIVE_COMPONENTS }

function NumCalc({ fields, compute }: { fields: [string, string, number][]; compute: (v: Record<string, number>) => string }) {
  const [vals, setVals] = useState(Object.fromEntries(fields.map(([k, , n]) => [k, n])))
  let out = ''
  try { out = compute(vals) } catch (err) { out = err instanceof Error ? err.message : 'Error' }
  return (
    <div className="stack">
      {fields.map(([k, label]) => (
        <label key={k} className="field">{label}
          <input type="number" value={vals[k]} onChange={(e) => setVals({ ...vals, [k]: Number(e.target.value) })} />
        </label>
      ))}
      <Output value={out} />
    </div>
  )
}

function ImageFx({ mode }: { mode: string }) {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name))
  const [amount, setAmount] = useState(8)
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <input type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const img = await loadImage(file)
        let canvas = drawToCanvas(img, img.naturalWidth, img.naturalHeight)
        if (mode === 'border') {
          const next = document.createElement('canvas')
          next.width = canvas.width + amount * 2
          next.height = canvas.height + amount * 2
          const ctx = next.getContext('2d')!
          ctx.fillStyle = '#0f3d3e'
          ctx.fillRect(0, 0, next.width, next.height)
          ctx.drawImage(canvas, amount, amount)
          canvas = next
        } else {
          canvas = processPixels(img, (data, w, h) => {
            const copy = new Uint8ClampedArray(data)
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
              const i = (y * w + x) * 4
              const r = copy[i], g = copy[i + 1], b = copy[i + 2]
              if (mode === 'threshold') data[i] = data[i + 1] = data[i + 2] = (r + g + b) / 3 > amount * 16 ? 255 : 0
              else if (mode === 'posterize') { const step = Math.max(1, amount); data[i] = Math.round(r / step) * step; data[i + 1] = Math.round(g / step) * step; data[i + 2] = Math.round(b / step) * step }
              else if (mode === 'gamma') { const gma = Math.max(0.1, amount / 10); data[i] = 255 * (r / 255) ** (1 / gma); data[i + 1] = 255 * (g / 255) ** (1 / gma); data[i + 2] = 255 * (b / 255) ** (1 / gma) }
              else if (mode === 'hue') { data[i] = b; data[i + 2] = r }
              else if (mode === 'solarize') { if (r > 128) data[i] = 255 - r; if (g > 128) data[i + 1] = 255 - g; if (b > 128) data[i + 2] = 255 - b }
              else if (mode === 'vignette') { const dx = x / w - 0.5, dy = y / h - 0.5; const f = Math.min(1, Math.hypot(dx, dy) * (amount / 6)); data[i] *= 1 - f; data[i + 1] *= 1 - f; data[i + 2] *= 1 - f }
              else if (mode === 'grain') { const n = (Math.random() - 0.5) * amount * 4; data[i] += n; data[i + 1] += n; data[i + 2] += n }
              else if (mode === 'colorize') { data[i] = Math.min(255, r + amount); data[i + 2] = Math.max(0, b - amount) }
              else if (mode === 'green') { if (g > r + 30 && g > b + 30) data[i + 3] = 0 }
              else if (mode === 'sharpen' || mode === 'edge' || mode === 'emboss' || mode === 'sketch') {
                const j = (y * w + Math.min(w - 1, x + 1)) * 4
                const d = Math.abs(r - copy[j]) + Math.abs(g - copy[j + 1]) + Math.abs(b - copy[j + 2])
                if (mode === 'edge' || mode === 'sketch') data[i] = data[i + 1] = data[i + 2] = Math.min(255, d * 2)
                else if (mode === 'emboss') data[i] = data[i + 1] = data[i + 2] = Math.min(255, 128 + r - copy[j])
                else { data[i] = Math.min(255, r + d / 4); data[i + 1] = Math.min(255, g + d / 4); data[i + 2] = Math.min(255, b + d / 4) }
              } else if (mode === 'halftone' || mode === 'pixelart') {
                const block = Math.max(2, amount)
                const px = Math.floor(x / block) * block, py = Math.floor(y / block) * block
                const j = (Math.min(h - 1, py) * w + Math.min(w - 1, px)) * 4
                data[i] = copy[j]; data[i + 1] = copy[j + 1]; data[i + 2] = copy[j + 2]
              } else if (mode === 'blind') { data[i] = (r + g) / 2; data[i + 1] = (r + g) / 2 }
              else if (mode === 'duotone') { const l = (r + g + b) / 3; data[i] = l * 0.2; data[i + 1] = l * 0.5; data[i + 2] = l }
            }
          })
          if (['colorize', 'sketch', 'edge', 'pixelart', 'halftone', 'removebg', 'green'].includes(mode)) {
            const next = applyNamedEffect(img, mode, amount)
            canvas.width = next.width
            canvas.height = next.height
            canvas.getContext('2d')!.drawImage(next, 0, 0)
          }
        }
        downloadBlob(await canvasToBlob(canvas), `${mode}.png`)
      }}>Export</button>
    </div>
  )
}

function MultiImage({ mode }: { mode: string }) {
  const [files, setFiles] = useState<File[]>([])
  return (
    <div className="stack">
      <FilePick accept="image/*" multiple files={files} onFiles={setFiles} />
      <button className="btn" onClick={async () => {
        const imgs = await Promise.all(files.map(loadImage))
        if (!imgs.length) return
        const zip = new JSZip()
        for (const [i, img] of imgs.entries()) {
          let canvas = drawToCanvas(img, img.naturalWidth, img.naturalHeight)
          if (mode === 'rotate') {
            canvas = document.createElement('canvas')
            canvas.width = img.naturalHeight; canvas.height = img.naturalWidth
            const ctx = canvas.getContext('2d')!
            ctx.translate(canvas.width, 0); ctx.rotate(Math.PI / 2); ctx.drawImage(img, 0, 0)
          } else if (mode === 'crop') {
            const side = Math.min(img.naturalWidth, img.naturalHeight)
            canvas = document.createElement('canvas')
            canvas.width = side; canvas.height = side
            canvas.getContext('2d')!.drawImage(img, 0, 0, side, side, 0, 0, side, side)
          } else if (mode === 'compress') {
            downloadBlob(await canvasToBlob(canvas, 'image/jpeg', 0.7), `image-${i + 1}.jpg`)
            continue
          }
          zip.file(`image-${i + 1}.png`, await canvasToBlob(canvas))
        }
        if (mode === 'split') {
          const zipSplit = new JSZip()
          for (const [index, img] of imgs.entries()) {
            const tileW = Math.max(1, Math.floor(img.naturalWidth / 2))
            const tileH = Math.max(1, Math.floor(img.naturalHeight / 2))
            for (let row = 0; row < 2; row++) for (let col = 0; col < 2; col++) {
              const canvas = document.createElement('canvas')
              canvas.width = tileW
              canvas.height = tileH
              canvas.getContext('2d')!.drawImage(img, col * tileW, row * tileH, tileW, tileH, 0, 0, tileW, tileH)
              zipSplit.file(`image-${index + 1}-tile-${row + 1}-${col + 1}.png`, await canvasToBlob(canvas))
            }
          }
          downloadBlob(await zipSplit.generateAsync({ type: 'blob' }), 'split.zip')
          return
        }
        if (mode === 'sheet') {
          const cols = Math.ceil(Math.sqrt(imgs.length))
          const cellW = Math.max(...imgs.map((im) => im.naturalWidth))
          const cellH = Math.max(...imgs.map((im) => im.naturalHeight)) + 18
          const canvas = document.createElement('canvas')
          canvas.width = cols * cellW
          canvas.height = Math.ceil(imgs.length / cols) * cellH
          const ctx = canvas.getContext('2d')!
          ctx.fillStyle = '#f4f7f6'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          ctx.fillStyle = '#102426'
          ctx.font = '12px sans-serif'
          imgs.forEach((im, i) => {
            const x = (i % cols) * cellW
            const y = Math.floor(i / cols) * cellH
            ctx.drawImage(im, x, y)
            ctx.fillText(`Image ${i + 1}`, x + 4, y + im.naturalHeight + 14)
          })
          downloadBlob(await canvasToBlob(canvas), 'contact-sheet.png')
          return
        }
        if (mode === 'sprite') {
          const canvas = document.createElement('canvas')
          canvas.width = imgs.reduce((sum, im) => sum + im.naturalWidth + 2, 0)
          canvas.height = Math.max(...imgs.map((im) => im.naturalHeight))
          const ctx = canvas.getContext('2d')!
          let x = 0
          imgs.forEach((im) => { ctx.drawImage(im, x, 0); x += im.naturalWidth + 2 })
          downloadBlob(await canvasToBlob(canvas), 'sprite-sheet.png')
          return
        }
        if (mode === 'batch') {
          downloadBlob(await zip.generateAsync({ type: 'blob' }), 'batch-images.zip')
          return
        }
        if (mode === 'compare' && imgs.length >= 2) {
          const w = Math.max(imgs[0].naturalWidth, imgs[1].naturalWidth)
          const h = Math.max(imgs[0].naturalHeight, imgs[1].naturalHeight)
          const canvas = document.createElement('canvas')
          canvas.width = w
          canvas.height = h
          const ctx = canvas.getContext('2d')!
          ctx.drawImage(imgs[0], 0, 0, w, h)
          const a = ctx.getImageData(0, 0, w, h)
          ctx.drawImage(imgs[1], 0, 0, w, h)
          const b = ctx.getImageData(0, 0, w, h)
          for (let i = 0; i < a.data.length; i += 4) {
            a.data[i] = Math.abs(a.data[i] - b.data[i])
            a.data[i + 1] = Math.abs(a.data[i + 1] - b.data[i + 1])
            a.data[i + 2] = Math.abs(a.data[i + 2] - b.data[i + 2])
          }
          ctx.putImageData(a, 0, 0)
          downloadBlob(await canvasToBlob(canvas), 'compare-diff.png')
          return
        }
        if (mode === 'stitch-v' || mode === 'stitch-h') {
          const vertical = mode === 'stitch-v'
          const canvas = document.createElement('canvas')
          canvas.width = vertical ? Math.max(...imgs.map((im) => im.naturalWidth)) : imgs.reduce((s, im) => s + im.naturalWidth, 0)
          canvas.height = vertical ? imgs.reduce((s, im) => s + im.naturalHeight, 0) : Math.max(...imgs.map((im) => im.naturalHeight))
          const ctx = canvas.getContext('2d')!
          let x = 0, y = 0
          imgs.forEach((im) => { ctx.drawImage(im, x, y); if (vertical) y += im.naturalHeight; else x += im.naturalWidth })
          downloadBlob(await canvasToBlob(canvas), `${mode}.png`)
          return
        }
        if (mode !== 'compress') downloadBlob(await zip.generateAsync({ type: 'blob' }), 'batch.zip')
      }}>Process</button>
    </div>
  )
}

function ConvertImage({ to }: { to: string }) {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name))
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const img = await loadImage(file)
        const canvas = drawToCanvas(img, img.naturalWidth, img.naturalHeight)
        const mime = to === 'jpg' ? 'image/jpeg' : 'image/png'
        downloadBlob(await canvasToBlob(canvas, mime, 0.92), `converted.${to}`)
      }}>Convert</button>
    </div>
  )
}

function FrameMock({ kind }: { kind: string }) {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('image/'))
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const img = await loadImage(file)
        const phone = kind.includes('phone')
        const laptop = kind.includes('laptop') || kind.includes('mac')
        const browser = kind.includes('browser') || kind.includes('window')
        const pad = phone ? 18 : laptop ? 28 : 36
        const top = phone ? 36 : browser ? 42 : 28
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth + pad * 2
        canvas.height = img.naturalHeight + pad + top
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = phone ? '#1b1b1f' : laptop ? '#3a3f44' : '#d9e2e1'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.fillStyle = browser ? '#e07a3d' : '#8aa'
        ctx.beginPath()
        ctx.arc(16, 16, 5, 0, Math.PI * 2)
        ctx.fill()
        if (browser) {
          ctx.fillStyle = '#fff'
          ctx.fillRect(32, 10, canvas.width - 48, 16)
        }
        ctx.drawImage(img, pad, top)
        downloadBlob(await canvasToBlob(canvas), `${kind}.png`)
      }}>Frame</button>
    </div>
  )
}

function PdfPages({ mode }: { mode: string }) {
  const [file, setFile] = useStagedFile((f) => f.name.endsWith('.pdf') || f.type === 'application/pdf')
  const [other, setOther] = useState<File | null>(null)
  const [text, setText] = useState(mode === 'redact' ? 'CONFIDENTIAL' : 'Bellykit')
  const [parity, setParity] = useState(mode === 'odd' ? 'odd' : 'odd')
  const [out, setOut] = useState('')
  const [error, setError] = useState('')
  return (
    <div className="stack">
      <FilePick accept="application/pdf" file={file} onFile={setFile} />
      {(mode === 'compare' || mode === 'interleave') && <FilePick accept="application/pdf" file={other} onFile={setOther} />}
      <input type="text" value={text} onChange={(e) => setText(e.target.value)} />
      {mode === 'odd' && <select value={parity} onChange={(e) => setParity(e.target.value)}><option value="odd">Odd pages</option><option value="even">Even pages</option></select>}
      <button className="btn" onClick={async () => {
        if (!file) return
        try {
          setError('')
          if (['counter', 'dimensions', 'structure', 'size', 'version', 'fonts', 'attachments', 'color', 'compare', 'studio'].includes(mode)) {
            setOut(await inspectPdf(file, mode, other))
            return
          }
          if (mode === 'text' || mode === 'markdown' || mode === 'html' || mode === 'excel' || mode === 'words') {
            const pages = await renderPdfPages(file, 1)
            const joined = pages.map((p) => p.text).join('\n\n')
            if (mode === 'words') setOut(`Words: ${joined.trim().split(/\s+/).filter(Boolean).length}`)
            else if (mode === 'html') setOut(pages.map((p, i) => `<section><h2>Page ${i + 1}</h2><p>${p.text}</p></section>`).join('\n'))
            else if (mode === 'excel') downloadBlob(await pdfTextToXlsx(pages.map((p) => p.text)), 'pdf.xlsx')
            else setOut(joined)
            return
          }
          if (mode === 'images' || mode === 'jpg' || mode === 'png' || mode === 'webp' || mode === 'screenshot' || mode === 'presentation') {
            const scale = mode === 'screenshot' ? 2 : mode === 'presentation' ? 1.6 : 1.2
            const pages = await renderPdfPages(file, scale)
            const zip = new JSZip()
            const mime = mode === 'jpg' ? 'image/jpeg' : mode === 'webp' ? 'image/webp' : 'image/png'
            const prefix = mode === 'screenshot' ? 'screenshot' : mode === 'presentation' ? 'slide' : mode === 'images' ? 'image' : 'page'
            for (const [i, p] of pages.entries()) zip.file(`${prefix}-${i + 1}.${mode === 'jpg' ? 'jpg' : mode === 'webp' ? 'webp' : 'png'}`, await canvasToBlob(p.canvas, mime, 0.9))
            downloadBlob(await zip.generateAsync({ type: 'blob' }), `${prefix}s.zip`)
            return
          }
          if (mode === 'flatten') {
            downloadBlob(await flattenPdf(file), 'flatten.pdf')
            return
          }
          if (mode === 'redact') {
            downloadBlob(await redactPdf(file, text), 'redact.pdf')
            return
          }
          if (mode === 'crop') {
            downloadBlob(await cropPdf(file), 'crop.pdf')
            return
          }
          if (mode === 'nup') {
            downloadBlob(await nUpPdf(file), 'nup.pdf')
            return
          }
          if (mode === 'booklet') {
            downloadBlob(await bookletPdf(file), 'booklet.pdf')
            return
          }
          if (mode === 'interleave') {
            if (!other) throw new Error('Choose a second PDF to interleave')
            downloadBlob(await interleavePdfs(file, other), 'interleave.pdf')
            return
          }
          if (['sign', 'annotate', 'header', 'date', 'bates', 'editor'].includes(mode)) {
            downloadBlob(await stampPdfMode(file, mode, text), `${mode}.pdf`)
            return
          }
          const doc = await loadPdf(file)
          let indices = doc.getPageIndices()
          if (mode === 'odd' && parity === 'odd') indices = indices.filter((i) => i % 2 === 0)
          if (mode === 'odd' && parity === 'even') indices = indices.filter((i) => i % 2 === 1)
          if (mode === 'duplicate') indices = indices.flatMap((i) => [i, i])
          if (mode === 'blank') {
            const pages = await renderPdfPages(file, 0.4)
            indices = indices.filter((i) => {
              const data = pages[i].canvas.getContext('2d')!.getImageData(0, 0, pages[i].canvas.width, pages[i].canvas.height).data
              let dark = 0
              for (let n = 0; n < data.length; n += 16) if (data[n] < 250) dark++
              return dark > 8
            })
          }
          if (mode === 'reverse') indices = [...indices].reverse()
          const saved = await extractPages(file, indices)
          if (mode === 'resize' || mode === 'margins') {
            const edited = await loadPdf(saved)
            edited.getPages().forEach((page) => {
              const { width, height } = page.getSize()
              if (mode === 'margins') page.setSize(width + 80, height + 80)
              else page.setSize(width * 1.1, height * 1.1)
            })
            downloadBlob(await savePdf(edited), `${mode}.pdf`)
            return
          }
          downloadBlob(saved, `${mode}.pdf`)
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not process that PDF')
        }
      }}>Run</button>
      {error && <div className="error">{error}</div>}
      {out && <Output value={out} />}
    </div>
  )
}

function AudioFx({ mode }: { mode: string }) {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('audio/') || f.type.startsWith('video/') || /\.(wav|mp3|ogg|m4a|mp4|webm)$/i.test(f.name))
  const [second, setSecond] = useState<File | null>(null)
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <FilePick accept={mode === 'extract' ? 'video/*,audio/*' : 'audio/*'} file={file} onFile={setFile} />
      {mode === 'joiner' && <FilePick accept="audio/*" file={second} onFile={setSecond} />}
      <button className="btn" onClick={async () => {
        if (!file) return
        const buf = await decodeAudio(file)
        setOut(`${buf.duration.toFixed(2)}s · ${buf.sampleRate} Hz · ${buf.numberOfChannels} ch`)
        if (mode === 'spectrogram') {
          const canvas = spectrogramCanvas(buf)
          setOut(`${buf.duration.toFixed(2)}s · spectrogram ${canvas.width}×${canvas.height}`)
          downloadBlob(await canvasToBlob(canvas), 'spectrogram.png')
          return
        }
        const next = mode === 'joiner' && second ? concatAudio([buf, await decodeAudio(second)]) : processAudio(buf, mode)
        setOut(`${next.duration.toFixed(2)}s · ${next.sampleRate} Hz · ${next.numberOfChannels} ch`)
        downloadBlob(encodeWav(next), `${mode}.wav`)
      }}>Process</button>
      <div className="muted">{out}</div>
    </div>
  )
}

function VideoFx({ mode }: { mode: string }) {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('video/') || f.type.startsWith('image/'))
  const [info, setInfo] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!file) {
      setUrl('')
      return
    }
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return (
    <div className="stack">
      <FilePick accept="video/*,image/*" file={file} onFile={setFile} />
      <video ref={videoRef} className="preview" controls src={url || undefined} />
      <button className="btn" onClick={async () => {
        const video = videoRef.current
        if (!video || !file) return
        setInfo(`${video.videoWidth}×${video.videoHeight} · ${Number(video.duration || 0).toFixed(2)}s`)
        if (mode === 'thumbnails' || mode === 'thumbs') {
          const zip = new JSZip()
          const frames = await captureThumbs(video)
          for (const [i, frame] of frames.entries()) zip.file(`thumb-${i + 1}.png`, frame)
          downloadBlob(await zip.generateAsync({ type: 'blob' }), 'thumbs.zip')
          setInfo(`${frames.length} thumbnails`)
          return
        }
        if (mode === 'gif' || mode === 'to-gif' || mode === 'maker-media' || mode === 'frames') {
          downloadBlob(await videoToGif(video), `${mode}.gif`)
          return
        }
        try {
          const result = await recordProcessedVideo(video, mode === 'mute' ? 'mute' : mode)
          downloadBlob(result.blob, result.name)
          setInfo(`${result.name} · ${result.type}`)
        } catch (err) {
          setInfo(err instanceof Error ? err.message : 'Could not export that video')
        }
      }}>Export</button>
      <div className="muted">{info}</div>
    </div>
  )
}

async function captureThumbs(video: HTMLVideoElement) {
  const frames = await captureVideoFrames(video, 4)
  const blobs: Blob[] = []
  for (const frame of frames) {
    const canvas = document.createElement('canvas')
    canvas.width = frame.width
    canvas.height = frame.height
    canvas.getContext('2d')!.putImageData(frame, 0, 0)
    blobs.push(await canvasBlob(canvas))
  }
  return blobs
}

function DocxPdf() {
  const [file, setFile] = useState<File | null>(null)
  return (
    <div className="stack">
      <FilePick accept=".docx" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })
        const text = result.value
          .replace(/<\/(p|h[1-6]|li)>/g, '\n')
          .replace(/<h1[^>]*>/g, '# ')
          .replace(/<h2[^>]*>/g, '## ')
          .replace(/<[^>]+>/g, '')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
        downloadBlob(await textToPdf(text, file.name), 'document.pdf')
      }}>Convert text to PDF</button>
    </div>
  )
}

function PptxPdf() {
  const [file, setFile] = useState<File | null>(null)
  return (
    <div className="stack">
      <FilePick accept=".pptx" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const zip = await JSZip.loadAsync(file)
        const slides = Object.keys(zip.files).filter((n) => /ppt\/slides\/slide\d+\.xml$/.test(n)).sort()
        const texts: string[] = []
        for (const name of slides) {
          const xml = await zip.file(name)!.async('string')
          texts.push(xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
        }
        downloadBlob(await slidesToPdf(texts), 'slides.pdf')
      }}>Convert slide text to PDF</button>
    </div>
  )
}

function PdfSecurity({ mode }: { mode: string }) {
  const [file, setFile] = useState<File | null>(null)
  const [password, setPassword] = useState('')
  const [nextPassword, setNextPassword] = useState('')
  const [print, setPrint] = useState(true)
  const [modify, setModify] = useState(true)
  const [copy, setCopy] = useState(false)
  const [error, setError] = useState('')
  return (
    <div className="stack">
      <FilePick accept="application/pdf" file={file} onFile={setFile} />
      {mode === 'pdf-change-password' && <input type="password" placeholder="Current password" value={password} onChange={(e) => setPassword(e.target.value)} />}
      <input type="password" placeholder={mode === 'pdf-change-password' ? 'New password' : 'Password'} value={mode === 'pdf-change-password' ? nextPassword : password} onChange={(e) => mode === 'pdf-change-password' ? setNextPassword(e.target.value) : setPassword(e.target.value)} />
      {mode === 'pdf-restrict' && <>
        <label><input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} /> Allow printing</label>
        <label><input type="checkbox" checked={modify} onChange={(e) => setModify(e.target.checked)} /> Allow modifying</label>
        <label><input type="checkbox" checked={copy} onChange={(e) => setCopy(e.target.checked)} /> Allow copying</label>
      </>}
      <button className="btn" onClick={async () => {
        if (!file) return
        try {
          setError('')
          const bytes = new Uint8Array(await file.arrayBuffer())
          const source = mode === 'pdf-change-password' ? await decryptPdf(bytes, password) : bytes
          const secret = mode === 'pdf-change-password' ? nextPassword : password
          if (!secret) throw new Error('Enter a password')
          const flags = mode === 'pdf-restrict' ? permissionFlags({ print, modify, copy }) : -4
          downloadBlob(new Blob([await encryptPdf(source, secret, flags)], { type: 'application/pdf' }), `${mode}.pdf`)
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not update that PDF')
        }
      }}>Apply</button>
      {error && <div className="error">{error}</div>}
    </div>
  )
}

function UnlockPdf() {
  const [file, setFile] = useState<File | null>(null)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  return (
    <div className="stack">
      <FilePick accept="application/pdf" file={file} onFile={setFile} />
      <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <button className="btn" onClick={async () => {
        if (!file) return
        try {
          setError('')
          const unlocked = await unlockPdf(file, password)
          setError(unlocked.note)
          downloadBlob(unlocked.blob, 'unlocked.pdf')
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not unlock that PDF')
        }
      }}>Unlock</button>
      {error && <div className="error">{error}</div>}
    </div>
  )
}

function TextBits({ run }: { run: (s: string) => string }) {
  return <TransformTool run={run} />
}

function CsvOp({ run }: { run: (rows: string[][]) => string }) {
  return <TransformTool run={(s) => run(parseCsv(s))} />
}

const TEXT_RUN: Record<string, (s: string) => string> = {
  'constant-case': (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w.toUpperCase()).join('_'),
  'dot-case': (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w.toLowerCase()).join('.'),
  'path-case': (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w.toLowerCase()).join('/'),
  'kebab-case': (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w.toLowerCase()).join('-'),
  'pascal-case': (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(''),
  'snake-case': (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w.toLowerCase()).join('_'),
  lowercase: (s) => s.toLowerCase(),
  uppercase: (s) => s.toUpperCase(),
  'title-case': (s) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()),
  'sentence-case': (s) => s.toLowerCase().replace(/(^\s*\w|[.!?]\s*\w)/g, (c) => c.toUpperCase()),
  'remove-empty-lines': (s) => s.split('\n').filter((l) => l.trim()).join('\n'),
  'remove-extra-spaces': (s) => s.replace(/[ \t]+/g, ' '),
  'extract-mentions': (s) => [...new Set(s.match(/@\w+/g) ?? [])].join('\n'),
  'extract-numbers': (s) => (s.match(/-?\d+(?:\.\d+)?/g) ?? []).join('\n'),
  'extract-phone-numbers': (s) => (s.match(/\+?\(?\d[\d\s().-]{7,}\d/g) ?? []).join('\n'),
  'line-counter': (s) => `lines ${s.split('\n').length}\nnon-empty ${s.split('\n').filter((l) => l.trim()).length}`,
  'sentence-counter': (s) => `sentences ${s.split(/[.!?]+/).filter((x) => x.trim()).length}`,
  'paragraph-counter': (s) => `paragraphs ${s.split(/\n\s*\n/).filter((x) => x.trim()).length}`,
  'duplicate-word-finder': (s) => Object.entries(s.toLowerCase().split(/\W+/).filter(Boolean).reduce<Record<string, number>>((m, w) => ({ ...m, [w]: (m[w] ?? 0) + 1 }), {})).filter(([, n]) => n > 1).map(([w, n]) => `${w}: ${n}`).join('\n'),
  'repeated-phrase-finder': (s) => { const words = s.toLowerCase().split(/\s+/); const map = new Map<string, number>(); for (let i = 0; i < words.length - 1; i++) { const p = `${words[i]} ${words[i + 1]}`; map.set(p, (map.get(p) ?? 0) + 1) } return [...map].filter(([, n]) => n > 1).map(([p, n]) => `${p}: ${n}`).join('\n') },
  'whitespace-visualizer': (s) => s.replace(/ /g, '·').replace(/\t/g, '→\t').replace(/\n/g, '↵\n'),
  'smart-quotes': (s) => s.replace(/(^|[\s([{])"/g, '$1“').replace(/"/g, '”').replace(/(^|[\s([{])'/g, '$1‘').replace(/'/g, '’'),
  'small-caps-text': (s) => s.toLowerCase().replace(/[a-z]/g, (ch) => {
    const map: Record<string, string> = { a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ꜰ', g: 'ɢ', h: 'ʜ', i: 'ɪ', j: 'ᴊ', k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ', s: 'ꜱ', t: 'ᴛ', u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ' }
    return map[ch] ?? ch
  }),
  'strikethrough-text': (s) => [...s].map((c) => c + '\u0336').join(''),
  'italic-text-generator': (s) => [...s].map((ch) => {
    const c = ch.charCodeAt(0)
    if (c >= 65 && c <= 90) return String.fromCodePoint(0x1d434 + c - 65)
    if (c >= 97 && c <= 122) return String.fromCodePoint(0x1d44e + c - 97)
    return ch
  }).join(''),
  'cursive-text-generator': (s) => [...s].map((ch) => {
    const c = ch.charCodeAt(0)
    if (c >= 65 && c <= 90) return String.fromCodePoint(0x1d49c + c - 65)
    if (c >= 97 && c <= 122) return String.fromCodePoint(0x1d4b6 + c - 97)
    return ch
  }).join(''),
  'fancy-to-plain-text': (s) => s.normalize('NFKD').replace(/[^\x00-\x7F]/g, ''),
  'text-analyzer': (s) => `chars ${s.length}\nwords ${s.trim() ? s.trim().split(/\s+/).length : 0}`,
  'markdown-toc': (s) => s.split('\n').filter((l) => /^#{1,6}\s/.test(l)).map((l) => `- ${l.replace(/^#+\s/, '')}`).join('\n'),
  'markdown-link-extractor': (s) => [...s.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)].map((m) => `${m[1]} ${m[2]}`).join('\n'),
  'markdown-formatter': (s) => s.replace(/\n{3,}/g, '\n\n').trim() + '\n',
  'markdown-diff': (s) => s.split('\n---\n').length === 2 ? s.split('\n---\n').map((part, i) => `${i ? '+' : '-'} ${part}`).join('\n') : 'Separate the two drafts with a line containing only ---',
  'hashtag-formatter': (s) => {
    const found = s.match(/#[\p{L}0-9_]+/gu)
    if (found?.length) return [...new Set(found.map((t) => t.toLowerCase()))].join(' ')
    return s.split(/\s+/).filter(Boolean).map((word) => `#${word.replace(/[^\p{L}0-9_]/gu, '').toLowerCase()}`).join(' ')
  },
  'line-break-formatter': (s) => s.replace(/\n/g, '\n\u200b'),
  'regex-escape': (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  'regex-splitter': (s) => s.split(/[\s,]+/).filter(Boolean).join('\n'),
  'regex-match-extractor': (s) => (s.match(/\w+/g) ?? []).join('\n'),
  'json-escape': (s) => JSON.stringify(s),
  'json-unescape': (s) => JSON.parse(s.startsWith('"') ? s : JSON.stringify(s)),
  'json-unflatten': (s) => {
    const src = JSON.parse(s) as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(src)) {
      const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean)
      let cur: Record<string, unknown> | unknown[] = out
      parts.forEach((part, i) => {
        const last = i === parts.length - 1
        const nextIsIndex = /^\d+$/.test(parts[i + 1] ?? '')
        if (last) {
          ;(cur as Record<string, unknown>)[part] = value
          return
        }
        const holder = cur as Record<string, unknown>
        if (holder[part] == null) holder[part] = nextIsIndex ? [] : {}
        cur = holder[part] as Record<string, unknown>
      })
    }
    return JSON.stringify(out, null, 2)
  },
  'json-schema': (s) => JSON.stringify({ type: Array.isArray(JSON.parse(s)) ? 'array' : typeof JSON.parse(s), example: JSON.parse(s) }, null, 2),
  'json-viewer': (s) => JSON.stringify(JSON.parse(s), null, 2),
  'html-minifier': (s) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').trim(),
  'css-minifier': (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').trim(),
  'sql-minifier': (s) => s.replace(/--.*$/gm, '').replace(/\s+/g, ' ').trim(),
  'xml-validator': (s) => { const doc = new DOMParser().parseFromString(s, 'application/xml'); return doc.querySelector('parsererror') ? 'Invalid XML' : 'Well-formed XML' },
  'html-decode': (s) => { const el = document.createElement('textarea'); el.innerHTML = s; return el.value },
  'base64-decode': (s) => new TextDecoder().decode(Uint8Array.from(atob(s.trim()), (c) => c.charCodeAt(0))),
  'hex-decoder': (s) => { const clean = s.replace(/[^0-9a-f]/gi, ''); const bytes = new Uint8Array(clean.length / 2); for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16); return new TextDecoder().decode(bytes) },
  'binary-converter': (s) => [...s].map((c) => c.charCodeAt(0).toString(2).padStart(8, '0')).join(' '),
  'octal-converter': (s) => /^\d+$/.test(s.trim()) ? Number(s.trim()).toString(8) : [...s].map((c) => c.charCodeAt(0).toString(8)).join(' '),
  'ascii-converter': (s) => [...s].map((c) => `${c} ${c.charCodeAt(0)}`).join('\n'),
  'unicode-converter': (s) => [...s].map((c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')).join(''),
  'code-point-converter': (s) => [...s].map((c) => `U+${c.codePointAt(0)!.toString(16).toUpperCase()}`).join('\n'),
  'utm-cleaner': (s) => { const u = new URL(s); [...u.searchParams.keys()].filter((k) => k.startsWith('utm_')).forEach((k) => u.searchParams.delete(k)); return u.toString() },
  'query-string-builder': (s) => new URLSearchParams(Object.fromEntries(s.split('\n').map((l) => l.split('=').map((x) => x.trim())) as [string, string][])).toString(),
  'sql-in-clause': (s) => `(${s.split(/[\s,]+/).filter(Boolean).map((v) => `'${v.replace(/'/g, "''")}'`).join(', ')})`,
  'git-branch-name': (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  'curl-converter': (s) => {
    const url = (s.match(/https?:\/\/[^\s'"]+/) ?? ['https://example.com'])[0]
    const method = (s.match(/-X\s+([A-Z]+)/)?.[1] || (/\s-d\s|\s--data\s/.test(s) ? 'POST' : 'GET'))
    const headers = [...s.matchAll(/-H\s+['"]([^'"]+)['"]/g)].map((m) => m[1])
    const body = s.match(/(?:-d|--data(?:-raw|-binary)?)\s+(?:'([^']*)'|"((?:\\.|[^"\\])*)"|(\S+))/)?.slice(1).find((part) => part != null)
    return `await fetch(${JSON.stringify(url)}, ${JSON.stringify({ method, headers, body }, null, 2)})`
  },
  'fetch-generator': (s) => `await fetch(${JSON.stringify(s.trim() || 'https://example.com')})`,
  'axios-generator': (s) => `axios.get(${JSON.stringify(s.trim() || 'https://example.com')})`,
  'httpie-generator': (s) => `http GET ${s.trim() || 'https://example.com'}`,
}

const CALCS: Record<string, { fields: [string, string, number][]; compute: (v: Record<string, number>) => string }> = {
  'average-calculator': { fields: [['a', 'A', 2], ['b', 'B', 4], ['c', 'C', 6]], compute: (v) => String((v.a + v.b + v.c) / 3) },
  'percentage-change': { fields: [['a', 'Start', 50], ['b', 'End', 80]], compute: (v) => `${(((v.b - v.a) / v.a) * 100).toFixed(2)}%` },
  'percentile-calculator': { fields: [['n', 'Value', 80], ['p', 'Percentile', 90]], compute: (v) => String(v.n * (v.p / 100)) },
  'standard-deviation': { fields: [['a', 'A', 2], ['b', 'B', 4], ['c', 'C', 6]], compute: (v) => { const xs = [v.a, v.b, v.c]; const m = xs.reduce((s, n) => s + n, 0) / 3; return Math.sqrt(xs.reduce((s, n) => s + (n - m) ** 2, 0) / 3).toFixed(4) } },
  'weighted-average': { fields: [['a', 'Value', 80], ['w', 'Weight', 2], ['b', 'Value', 90], ['x', 'Weight', 1]], compute: (v) => String((v.a * v.w + v.b * v.x) / (v.w + v.x)) },
  'prime-checker': { fields: [['n', 'Integer', 29]], compute: (v) => { const n = Math.floor(v.n); if (n < 2) return 'not prime'; for (let i = 2; i * i <= n; i++) if (n % i === 0) return 'not prime'; return 'prime' } },
  'gcd-lcm': { fields: [['a', 'A', 12], ['b', 'B', 18]], compute: (v) => { const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : Math.abs(a); const g = gcd(v.a, v.b); return `gcd ${g}\nlcm ${Math.abs(v.a * v.b) / g}` } },
  'factorial-calculator': { fields: [['n', 'N', 6]], compute: (v) => { let n = 1; for (let i = 2; i <= v.n; i++) n *= i; return String(n) } },
  'exponent-calculator': { fields: [['a', 'Base', 2], ['b', 'Exponent', 10]], compute: (v) => String(v.a ** v.b) },
  'logarithm-calculator': { fields: [['n', 'Value', 100], ['b', 'Base', 10]], compute: (v) => String(Math.log(v.n) / Math.log(v.b)) },
  'modulo-calculator': { fields: [['a', 'A', 17], ['b', 'B', 5]], compute: (v) => String(v.a % v.b) },
  'quadratic-solver': { fields: [['a', 'A', 1], ['b', 'B', -3], ['c', 'C', 2]], compute: (v) => { const d = v.b ** 2 - 4 * v.a * v.c; return d < 0 ? 'complex' : `${(-v.b + Math.sqrt(d)) / (2 * v.a)}, ${(-v.b - Math.sqrt(d)) / (2 * v.a)}` } },
  'fraction-calculator': { fields: [['a', 'A', 1], ['b', 'B', 2], ['c', 'C', 1], ['d', 'D', 3]], compute: (v) => `${v.a / v.b + v.c / v.d}` },
  'proportion-calculator': { fields: [['a', 'A', 2], ['b', 'B', 4], ['c', 'C', 3]], compute: (v) => String((v.b * v.c) / v.a) },
  'ratio-calculator': { fields: [['a', 'A', 8], ['b', 'B', 12]], compute: (v) => { const g = (x: number, y: number): number => y ? g(y, x % y) : x; const d = g(v.a, v.b); return `${v.a / d}:${v.b / d}` } },
  'emi-calculator': { fields: [['p', 'Principal', 100000], ['r', 'Rate', 8], ['y', 'Years', 5]], compute: (v) => { const r = v.r / 1200; const n = v.y * 12; return ((v.p * r) / (1 - (1 + r) ** -n)).toFixed(2) } },
  'simple-interest': { fields: [['p', 'Principal', 1000], ['r', 'Rate', 5], ['y', 'Years', 2]], compute: (v) => String((v.p * v.r * v.y) / 100) },
  'sip-calculator': { fields: [['m', 'Monthly', 500], ['r', 'Rate', 12], ['y', 'Years', 10]], compute: (v) => { const i = v.r / 1200; const n = v.y * 12; return (v.m * (((1 + i) ** n - 1) / i) * (1 + i)).toFixed(2) } },
  'inflation-calculator': { fields: [['a', 'Amount', 100], ['r', 'Inflation', 3], ['y', 'Years', 10]], compute: (v) => (v.a * (1 + v.r / 100) ** v.y).toFixed(2) },
  'savings-goal': { fields: [['g', 'Goal', 10000], ['m', 'Months', 20]], compute: (v) => (v.g / v.m).toFixed(2) },
  'rule-of-72': { fields: [['r', 'Rate', 6]], compute: (v) => (72 / v.r).toFixed(2) },
  'unit-price': { fields: [['p', 'Price', 5], ['q', 'Quantity', 2]], compute: (v) => (v.p / v.q).toFixed(2) },
  'split-bill': { fields: [['b', 'Bill', 90], ['n', 'People', 3]], compute: (v) => (v.b / v.n).toFixed(2) },
  'salary-calculator': { fields: [['a', 'Annual', 60000]], compute: (v) => `monthly ${(v.a / 12).toFixed(2)}\nhourly ${(v.a / 2080).toFixed(2)}` },
  'freelance-rate-calculator': { fields: [['i', 'Income', 80000], ['h', 'Hours', 1200]], compute: (v) => (v.i / v.h).toFixed(2) },
  'fuel-cost-calculator': { fields: [['d', 'Distance', 100], ['e', 'Efficiency', 25], ['p', 'Price', 3.5]], compute: (v) => ((v.d / v.e) * v.p).toFixed(2) },
  'electricity-cost-calculator': { fields: [['w', 'Watts', 100], ['h', 'Hours', 5], ['r', 'Rate', 0.2]], compute: (v) => ((v.w / 1000) * v.h * v.r).toFixed(2) },
  'calorie-calculator': { fields: [['w', 'kg', 70], ['h', 'cm', 175], ['a', 'Age', 30]], compute: (v) => String(Math.round(10 * v.w + 6.25 * v.h - 5 * v.a + 5)) },
  'pace-calculator': { fields: [['d', 'km', 5], ['m', 'Minutes', 25]], compute: (v) => `${(v.m / v.d).toFixed(2)} min/km` },
  'bmi-calculator': { fields: [['w', 'kg', 70], ['h', 'cm', 175]], compute: (v) => (v.w / (v.h / 100) ** 2).toFixed(1) },
  'commission-calculator': { fields: [['p', 'Price', 200], ['r', 'Rate', 5]], compute: (v) => ((v.p * v.r) / 100).toFixed(2) },
  'conversion-rate': { fields: [['c', 'Conversions', 20], ['n', 'Clicks', 400]], compute: (v) => `${((v.c / v.n) * 100).toFixed(2)}%` },
  'ctr-calculator': { fields: [['c', 'Clicks', 40], ['i', 'Impressions', 2000]], compute: (v) => `${((v.c / v.i) * 100).toFixed(2)}%` },
  'cpm-calculator': { fields: [['s', 'Spend', 50], ['i', 'Impressions', 10000]], compute: (v) => ((v.s / v.i) * 1000).toFixed(2) },
  'cpc-calculator': { fields: [['s', 'Spend', 50], ['c', 'Clicks', 25]], compute: (v) => (v.s / v.c).toFixed(2) },
  'revenue-calculator': { fields: [['p', 'Price', 20], ['q', 'Qty', 15]], compute: (v) => String(v.p * v.q) },
  'invoice-hours': { fields: [['h', 'Hours', 12], ['r', 'Rate', 80]], compute: (v) => String(v.h * v.r) },
  'dpi-calculator': { fields: [['px', 'Pixels', 1920], ['in', 'Inches', 24]], compute: (v) => (v.px / v.in).toFixed(1) },
  'resolution-calculator': { fields: [['w', 'Width', 1920], ['h', 'Height', 1080], ['nw', 'New width', 1280]], compute: (v) => String(Math.round((v.nw / v.w) * v.h)) },
  'viewport-calculator': { fields: [['px', 'Pixels', 320], ['vw', 'Viewport', 1280]], compute: (v) => `${((v.px / v.vw) * 100).toFixed(2)}vw` },
  'grid-calculator': { fields: [['w', 'Width', 1200], ['c', 'Columns', 12], ['g', 'Gutter', 16]], compute: (v) => String(((v.w - v.g * (v.c - 1)) / v.c).toFixed(2)) },
  'spacing-calculator': { fields: [['b', 'Base', 8], ['n', 'Steps', 4]], compute: (v) => Array.from({ length: v.n }, (_, i) => v.b * (i + 1)).join(', ') },
  'responsive-font-calculator': { fields: [['min', 'Min', 16], ['max', 'Max', 32]], compute: (v) => `clamp(${v.min}px, 2vw, ${v.max}px)` },
  'bytes-converter': { fields: [['n', 'Bytes', 1048576]], compute: (v) => `${(v.n / 1024).toFixed(2)} KiB` },
  'area-converter': { fields: [['n', 'Square meters', 10]], compute: (v) => `${(v.n * 10.7639).toFixed(2)} sq ft` },
  'volume-converter': { fields: [['n', 'Liters', 2]], compute: (v) => `${(v.n * 0.264172).toFixed(3)} gal` },
  'speed-converter': { fields: [['n', 'km/h', 100]], compute: (v) => `${(v.n / 1.60934).toFixed(2)} mph` },
  'time-calculator': { fields: [['h', 'Hours', 1], ['m', 'Minutes', 30]], compute: (v) => `${v.h * 60 + v.m} minutes` },
  'duration-calculator': { fields: [['a', 'Start hour', 9], ['b', 'End hour', 17]], compute: (v) => `${v.b - v.a} hours` },
  'date-difference': { fields: [['a', 'Start day', 1], ['b', 'End day', 10]], compute: (v) => `${v.b - v.a} days` },
  'add-days': { fields: [['d', 'Day of month', 10], ['n', 'Add', 5]], compute: (v) => String(v.d + v.n) },
  'working-days': { fields: [['d', 'Days', 10]], compute: (v) => String(Math.round(v.d * 5 / 7)) },
  'week-number': { fields: [['d', 'Day of year', 40]], compute: (v) => String(Math.ceil(v.d / 7)) },
  'scientific-calculator-pro': { fields: [['n', 'Degrees', 90]], compute: (v) => String(Math.sin((v.n * Math.PI) / 180)) },
}

function makeMore(slug: string): () => ReactElement {
  if (ALIASES[slug] && EXISTING[ALIASES[slug]]) return EXISTING[ALIASES[slug]]
  if (TEXT_RUN[slug]) return () => <TextBits run={TEXT_RUN[slug]} />
  if (CALCS[slug]) return () => <NumCalc fields={CALCS[slug].fields} compute={CALCS[slug].compute} />
  if (slug === 'docx-to-pdf') return DocxPdf
  if (slug === 'pptx-to-pdf') return PptxPdf
  if (slug === 'pdf-unlock') return UnlockPdf
  if (slug === 'pdf-protect' || slug === 'pdf-change-password' || slug === 'pdf-restrict') return () => <PdfSecurity mode={slug} />
  if (slug === 'html-to-pdf') return HtmlPdf
  if (slug.startsWith('pdf-')) {
    const modes: Record<string, string> = {
      'pdf-to-png': 'png', 'pdf-to-jpg': 'jpg', 'pdf-to-webp': 'webp', 'pdf-to-text': 'text', 'pdf-to-html': 'html',
      'pdf-to-markdown': 'markdown', 'pdf-to-excel': 'excel', 'pdf-word-counter': 'words', 'pdf-page-counter': 'counter',
      'pdf-page-dimensions': 'dimensions', 'pdf-size-analyzer': 'size', 'pdf-structure': 'structure', 'pdf-version': 'version',
      'pdf-fonts': 'fonts', 'pdf-attachments': 'attachments', 'pdf-color-space': 'color', 'pdf-compare': 'compare',
      'pdf-images': 'images', 'pdf-screenshot': 'screenshot', 'pdf-presentation': 'presentation', 'pdf-flatten': 'flatten',
      'pdf-redact': 'redact', 'pdf-extract-odd-even': 'odd', 'pdf-delete-blank': 'blank', 'pdf-duplicate': 'duplicate',
      'pdf-sign': 'sign', 'pdf-annotate': 'annotate', 'pdf-header-footer': 'header', 'pdf-add-date': 'date',
      'pdf-bates': 'bates', 'pdf-editor': 'editor', 'pdf-crop': 'crop', 'pdf-resize': 'resize', 'pdf-margins': 'margins',
      'pdf-n-up': 'nup', 'pdf-booklet': 'booklet', 'pdf-organizer': 'reverse', 'pdf-studio': 'studio', 'pdf-interleave': 'interleave',
    }
    return () => <PdfPages mode={modes[slug] ?? 'structure'} />
  }
  if (slug.startsWith('audio-') || ['normalize-audio', 'remove-silence', 'stereo-to-mono', 'extract-audio', 'audio-converter'].includes(slug)) {
    const mode = slug === 'normalize-audio' ? 'normalize' : slug === 'remove-silence' ? 'silence' : slug === 'stereo-to-mono' ? 'mono' : slug === 'extract-audio' ? 'extract' : slug === 'audio-converter' ? 'converter' : slug === 'audio-joiner' ? 'joiner' : slug.replace('audio-', '')
    return () => <AudioFx mode={mode} />
  }
  if (slug.startsWith('video-') || slug === 'mute-video' || slug === 'webcam-recorder' || slug === 'gif-maker-media') {
    const mode = slug === 'mute-video' ? 'mute' : slug === 'gif-maker-media' ? 'maker-media' : slug === 'webcam-recorder' ? 'webcam' : slug === 'video-to-gif' ? 'to-gif' : slug.replace('video-', '')
    return () => mode === 'webcam' ? <WebcamRecord /> : <VideoFx mode={mode} />
  }
  if (['bmp-to-png', 'gif-to-png', 'avif-to-png'].includes(slug)) return () => <ConvertImage to="png" />
  if (slug === 'avif-to-jpg') return () => <ConvertImage to="jpg" />
  if (['batch-images', 'batch-compress', 'batch-crop', 'batch-rotate', 'image-compare', 'image-split', 'contact-sheet', 'screenshot-stitch-vertical', 'screenshot-stitch-horizontal', 'sprite-sheet-generator'].includes(slug)) {
    const mode = slug === 'batch-images' ? 'batch' : slug.includes('rotate') ? 'rotate' : slug.includes('crop') ? 'crop' : slug.includes('compress') ? 'compress' : slug.includes('compare') ? 'compare' : slug.includes('split') ? 'split' : slug.includes('vertical') ? 'stitch-v' : slug.includes('horizontal') ? 'stitch-h' : slug.includes('sprite') ? 'sprite' : 'sheet'
    return () => <MultiImage mode={mode} />
  }
  if (slug === 'gif-frames') return GifFrames
  if (slug.includes('mockup') || slug.includes('frame') || slug === 'screenshot-studio') return () => <FrameMock kind={slug} />
  if (slug === 'background-generator' || slug === 'mesh-gradient-generator' || slug === 'pattern-generator' || slug === 'css-pattern-generator' || slug === 'noise-texture-generator' || slug === 'css-blob-generator' || slug === 'css-noise-generator' || slug === 'css-playground' || slug === 'font-pairing' || slug === 'svg-inspector' || slug === 'svg-tools' || slug === 'neo-brutalism-generator') {
    return () => <LabeledPreview slug={slug} />
  }
  if (slug.startsWith('csv-') || slug === 'mock-csv') {
    return () => <CsvOp run={(rows) => {
      if (slug === 'csv-validator') return rows.every((r) => r.length === rows[0].length) ? 'Consistent columns' : 'Column count mismatch'
      if (slug === 'csv-formatter' || slug === 'csv-delimiter-converter') return toCsv(rows)
      if (slug === 'csv-cleaner') return toCsv(rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean)))
      if (slug === 'csv-duplicates') return String(rows.length - new Set(rows.map((r) => r.join('\u0001'))).size)
      if (slug === 'csv-sort-filter') return toCsv([rows[0], ...rows.slice(1).sort((a, b) => a[0].localeCompare(b[0]))])
      if (slug === 'csv-analyzer') return `rows ${Math.max(0, rows.length - 1)}\ncols ${rows[0]?.length ?? 0}`
      if (slug === 'csv-missing') return String(rows.flat().filter((c) => !c).length)
      if (slug === 'csv-chart') return rows.slice(1).map((r) => `${r[0]} ${'#'.repeat(Math.min(20, Number(r[1]) || 1))}`).join('\n')
      if (slug === 'csv-split-column') return toCsv(rows.map((r) => r.flatMap((c) => c.split(' '))))
      if (slug === 'csv-merge-columns') return toCsv(rows.map((r) => [r.join(' ')]))
      if (slug === 'mock-csv') return 'name,role,city\nAda Lovelace,engineer,London\nLin Chen,designer,Taipei'
      return objectsToCsv(csvToObjects(toCsv(rows)))
    }} />
  }
  if (slug === 'remove-background') return () => <ImageFx mode="removebg" />
  if (slug === 'pixel-art-maker' || slug === 'photo-to-sketch' || slug === 'color-blindness-simulator' || slug.includes('image') || slug.includes('photo') || slug.includes('filter') || slug.includes('background') || /gamma|hue-shift|film-grain|colorize|edge-detection|emboss|sharpen|halftone|threshold|vignette|solarize|posterize|green-screen|duotone/.test(slug)) {
    if (['image-viewer', 'image-metadata', 'image-optimizer', 'image-palette', 'image-redact', 'image-transform', 'image-to-ico', 'image-effects', 'image-filters', 'exif-viewer', 'remove-metadata', 'add-text-to-image', 'code-to-image', 'social-image-maker', 'social-image-resizer', 'instagram-story-image', 'x-post-image', 'linkedin-post-image', 'youtube-banner-image'].includes(slug)) {
      // dedicated tools are routed above
    } else {
      const mode = slug.includes('border') ? 'border' : slug.includes('threshold') ? 'threshold' : slug.includes('poster') ? 'posterize' : slug.includes('gamma') ? 'gamma' : slug.includes('hue') ? 'hue' : slug.includes('solar') ? 'solarize' : slug.includes('vignette') ? 'vignette' : slug.includes('grain') ? 'grain' : slug.includes('colorize') ? 'colorize' : slug.includes('green') ? 'green' : slug.includes('edge') ? 'edge' : slug.includes('emboss') ? 'emboss' : slug.includes('sketch') ? 'sketch' : slug.includes('sharp') ? 'sharpen' : slug.includes('pixel-art') ? 'pixelart' : slug.includes('pixel') ? 'pixel' : slug.includes('half') ? 'halftone' : slug.includes('blind') ? 'blind' : slug.includes('duo') ? 'duotone' : 'viewer'
      return () => <ImageFx mode={mode} />
    }
  }
  if (slug === 'random-string' || slug === 'random-base64' || slug === 'random-color' || slug === 'random-name' || slug === 'random-picker') {
    return () => <TransformTool live={false} run={(s) => {
      if (slug === 'random-color') return `#${[...randomBytes(3)].map((b) => b.toString(16).padStart(2, '0')).join('')}`
      if (slug === 'random-base64') return toBase64(randomBytes(24))
      if (slug === 'random-name') return ['Ada Lovelace', 'Lin Chen', 'Omar Haddad'][randomBytes(1)[0] % 3]
      if (slug === 'random-picker') return s.split('\n').filter(Boolean)[randomBytes(1)[0] % Math.max(1, s.split('\n').filter(Boolean).length)] ?? ''
      return [...randomBytes(16)].map((b) => 'abcdefghijkmnopqrstuvwxyz23456789'[b % 32]).join('')
    }} />
  }
  if (slug === 'http-status') return () => <Output value={'200 OK\n301 Moved Permanently\n404 Not Found\n500 Internal Server Error'} />
  if (slug === 'http-headers-reference') return () => <Output value={'Content-Type\nAuthorization\nCache-Control\nAccept'} />
  if (slug === 'git-commands') return () => <Output value={'git status\ngit switch -c branch\ngit commit -m "message"\ngit rebase main'} />
  if (slug === 'keyboard-tester') return KeyboardTool
  if (slug === 'font-inspector') return FontTool
  if (slug === 'exif-viewer' || slug === 'image-metadata') return () => <ImageInfo exif={slug === 'exif-viewer'} />
  if (slug === 'remove-metadata') return RemoveMeta
  if (slug === 'file-compare') return FileCompare
  if (slug === 'file-size-analyzer') return FileSizes
  if (slug === 'file-type-detector') return FileTypes
  if (slug === 'folder-inspector') return FolderInspect
  if (slug === 'zip-browser') return EXISTING['zip-extract'] ?? FileMeta
  if (slug === 'dxf-to-pdf') return DxfPdf
  if (slug === 'ssh-key-generator') return () => <KeyTool format="openssh" />
  if (slug === 'key-pair-generator') return () => <KeyTool format="pem" />
  if (slug === 'jwt-inspect') return EXISTING['jwt-decoder']
  if (slug === 'relative-time') return () => <TransformTool run={(s) => relativeTime(s)} />
  if (slug === 'unix-timestamp' || slug === 'iso-8601-formatter') return () => <TransformTool run={(s) => {
    const raw = s.trim()
    const date = !raw ? new Date() : /^\d+$/.test(raw) ? new Date(raw.length > 11 ? Number(raw) : Number(raw) * 1000) : new Date(raw)
    if (Number.isNaN(date.getTime())) throw new Error('Invalid time value')
    return date.toISOString()
  }} />
  if (slug === 'timer') return TimerTool
  if (slug === 'code-to-image') return CodeImage
  if (slug === 'text-favicon') return TextFavicon
  if (slug === 'image-to-ico') return ImageIco
  if (slug === 'app-icon-generator') return AppIcon
  if (slug === 'social-image-maker') return () => <SocialSize w={1200} h={630} name="social" />
  if (slug === 'social-image-resizer') return () => <SocialSize w={1080} h={1080} name="resized" />
  if (slug === 'instagram-story-image') return () => <SocialSize w={1080} h={1920} name="story" />
  if (slug === 'x-post-image') return () => <SocialSize w={1600} h={900} name="x-post" />
  if (slug === 'linkedin-post-image') return () => <SocialSize w={1200} h={627} name="linkedin" />
  if (slug === 'youtube-banner-image') return () => <SocialSize w={2560} h={1440} name="youtube-banner" />
  if (slug === 'bill-generator') return () => <InvoiceDoc title="Bill" />
  if (slug === 'credit-note') return () => <InvoiceDoc title="Credit Note" />
  if (slug === 'proforma-invoice') return () => <InvoiceDoc title="Proforma Invoice" />
  if (slug === 'ean-barcode' || slug === 'upc-barcode') return EXISTING['barcode-generator']
  if (slug === 'cidr-splitter') return () => <TransformTool run={(s) => {
    const [ip, bits] = s.trim().split('/')
    const next = Number(bits) + 1
    return `${ip}/${next}\n${ip.replace(/\.\d+$/, '.128')}/${next}`
  }} />
  if (slug === 'ip-range-to-cidr') return () => <TransformTool run={(s) => rangeToCidr(s)} />
  if (slug === 'ipv6-calculator') return () => <TransformTool run={(s) => s.includes('::') ? s.replace('::', ':0:0:') : s} />
  if (slug === 'semver-parser') return () => <TransformTool run={(s) => JSON.stringify(s.split(/[.+-]/))} />
  if (slug === 'sql-insert-generator') return () => <TransformTool run={(s) => `INSERT INTO items (value) VALUES ('${s.replace(/'/g, "''")}');`} />
  if (slug === 'mock-json') return () => <Output value={JSON.stringify([{ id: 1, name: 'Ada' }], null, 2)} />
  if (slug === 'dtmf-generator') return DtmfTool
  if (slug === 'audio-joiner') return () => <AudioFx mode="joiner" />
  if (slug === 'video-to-gif') return () => <VideoFx mode="to-gif" />
  if (slug === 'signature-extractor') return SignatureExtract
  if (slug === 'text-diff') return TextDiff
  if (slug === 'markdown-editor') return MarkdownEditor
  if (slug === 'scientific-calculator') return Scientific
  if (slug === 'add-caption' || slug === 'add-text-to-image') return () => <CaptionImage label={slug} />
  if (slug === 'image-redact') return ImageRedact
  if (slug === 'image-palette') return ImagePalette
  if (slug === 'image-optimizer') return ImageOptimize
  if (slug === 'image-viewer') return ImageViewer
  if (slug === 'image-transform') return ImageTransform
  if (slug === 'image-effects' || slug === 'image-filters') return () => <ImageFx mode={slug === 'image-filters' ? 'posterize' : 'vignette'} />
  return () => <TransformTool run={(s) => s} />
}

function TimerTool() {
  const [left, setLeft] = useState(60)
  const [run, setRun] = useState(false)
  useEffect(() => {
    if (!run) return
    const id = setInterval(() => setLeft((n) => Math.max(0, n - 1)), 1000)
    return () => clearInterval(id)
  }, [run])
  return (
    <div className="stack">
      <input type="number" value={left} onChange={(e) => setLeft(Number(e.target.value))} />
      <button className="btn" onClick={() => setRun(true)}>Start</button>
      <Output value={`${left}s`} />
    </div>
  )
}

function KeyboardTool() {
  const [info, setInfo] = useState('Press a key')
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => setInfo(`${e.key} · ${e.code} · ${e.keyCode}`)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return <Output value={info} />
}

function FontTool() {
  const [file, setFile] = useState<File | null>(null)
  const [out, setOut] = useState('')
  const [error, setError] = useState('')
  return (
    <div className="stack">
      <FilePick accept=".ttf,.otf,.woff,.woff2" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        try {
          setError('')
          const bytes = new Uint8Array(await file.arrayBuffer())
          const font = new FontFace(file.name, bytes.buffer)
          await font.load()
          document.fonts.add(font)
          setOut(describeFont(bytes, file.name, font.family, font.status))
        } catch (err) {
          setOut('')
          setError(err instanceof Error ? err.message : 'Invalid font data')
        }
      }}>Inspect</button>
      {error && <div className="error">{error}</div>}
      <Output value={out} />
    </div>
  )
}

function describeFont(bytes: Uint8Array, name: string, family: string, status: string) {
  if (bytes.length < 12) throw new Error('Invalid font data')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tables = view.getUint16(4)
  let glyphs = 'unknown'
  for (let i = 0; i < tables; i++) {
    const offset = 12 + i * 16
    if (offset + 16 > bytes.length) break
    const tag = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3])
    const tableOffset = view.getUint32(offset + 8)
    if (tag === 'maxp' && tableOffset + 6 <= bytes.length) glyphs = String(view.getUint16(tableOffset + 4))
  }
  return `${name}\nfamily ${family}\nstatus ${status}\ntables ${tables}\nglyphs ${glyphs}`
}

function FileMeta() {
  const [files, setFiles] = useState<File[]>([])
  return (
    <div className="stack">
      <FilePick multiple files={files} onFiles={setFiles} />
      <Output value={files.map((f) => `${f.name} ${f.size} ${f.type || 'unknown'}`).join('\n')} />
    </div>
  )
}

function DxfPdf() {
  const [file, setFile] = useState<File | null>(null)
  return (
    <div className="stack">
      <FilePick accept=".dxf" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const canvas = drawDxf(await file.text())
        const pdf = await PDFDocument.create()
        const png = await pdf.embedPng(await (await canvasToBlob(canvas)).arrayBuffer())
        const page = pdf.addPage([png.width, png.height])
        page.drawImage(png, { x: 0, y: 0, width: png.width, height: png.height })
        downloadBlob(await savePdf(pdf), 'dxf.pdf')
      }}>Export PDF</button>
    </div>
  )
}

function KeyTool({ format = 'pem' }: { format?: 'pem' | 'openssh' }) {
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <button className="btn" onClick={async () => {
        if (format === 'openssh') {
          const key = await generateOpenSshKey()
          setOut(`${key.publicKey}\n\n${key.privateKey}`)
          return
        }
        const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
        const pub = await crypto.subtle.exportKey('spki', pair.publicKey)
        const priv = await crypto.subtle.exportKey('pkcs8', pair.privateKey)
        setOut(`${pemWrap('PUBLIC KEY', pub)}\n\n${pemWrap('PRIVATE KEY', priv)}`)
      }}>Generate</button>
      <Output value={out} />
    </div>
  )
}

function DtmfTool() {
  const keys: [string, number, number][] = [
    ['1', 697, 1209], ['2', 697, 1336], ['3', 697, 1477],
    ['4', 770, 1209], ['5', 770, 1336], ['6', 770, 1477],
    ['7', 852, 1209], ['8', 852, 1336], ['9', 852, 1477],
    ['*', 941, 1209], ['0', 941, 1336], ['#', 941, 1477],
  ]
  const [last, setLast] = useState('')
  return (
    <div className="stack">
      <div className="row">
        {keys.map(([label, low, high]) => (
          <button key={label} className="btn" onClick={() => {
            const ctx = new AudioContext()
            for (const freq of [low, high]) {
              const osc = ctx.createOscillator()
              osc.frequency.value = freq
              osc.connect(ctx.destination)
              osc.start()
              osc.stop(ctx.currentTime + 0.25)
            }
            setLast(`${label}: ${low} Hz + ${high} Hz`)
          }}>{label}</button>
        ))}
      </div>
      <Output value={last} />
    </div>
  )
}

function LabeledPreview({ slug }: { slug: string }) {
  const [value, setValue] = useState('#0f3d3e')
  const [svg, setSvg] = useState('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#0f3d3e"/></svg>')
  const css = designCss(slug, value)
  return (
    <div className="stack">
      {slug.includes('svg') ? <textarea value={svg} onChange={(e) => setSvg(e.target.value)} /> : <label className="field">Color<input type="text" value={value} onChange={(e) => setValue(e.target.value)} /></label>}
      {slug.includes('svg') ? <div className="preview" dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="swatch" style={{ height: 120, background: css.background }} />}
      <Output value={slug.includes('svg') ? svgInfo(svg) : css.text} />
      {!slug.includes('svg') && <button className="btn" onClick={async () => {
        const canvas = document.createElement('canvas')
        canvas.width = 640
        canvas.height = 360
        paintDesign(canvas, slug, value)
        downloadBlob(await canvasToBlob(canvas), `${slug}.png`)
      }}>Download PNG</button>}
    </div>
  )
}

function relativeTime(input: string) {
  const raw = input.trim()
  const date = !raw ? new Date() : /^\d+$/.test(raw) ? new Date(raw.length > 11 ? Number(raw) : Number(raw) * 1000) : new Date(raw)
  if (Number.isNaN(date.getTime())) throw new Error('Invalid time value')
  const delta = Math.round((date.getTime() - Date.now()) / 1000)
  const abs = Math.abs(delta)
  const unit = abs < 60 ? `${abs} seconds` : abs < 3600 ? `${Math.round(abs / 60)} minutes` : abs < 86400 ? `${Math.round(abs / 3600)} hours` : `${Math.round(abs / 86400)} days`
  return delta === 0 ? 'just now' : delta < 0 ? `${unit} ago` : `in ${unit}`
}

function rangeToCidr(input: string) {
  const [startRaw, endRaw] = input.split(/\s*-\s*|\s+/)
  const start = ipv4(startRaw)
  const end = ipv4(endRaw || startRaw)
  if (end < start) throw new Error('Range end is before the start')
  const out: string[] = []
    let cursor = start
    while (cursor <= end) {
      let bits = 32
      while (bits > 0) {
        const next = bits - 1
        const size = 2 ** (32 - next)
        if (cursor % size !== 0 || cursor + size - 1 > end) break
        bits = next
      }
      out.push(`${intToIp(cursor)}/${bits}`)
      cursor += 2 ** (32 - bits)
    }
  return out.join('\n')
}

function ipv4(ip: string) {
  const parts = ip.trim().split('.').map(Number)
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) throw new Error('Invalid IPv4')
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]
}

function intToIp(n: number) {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
}

function designCss(slug: string, color: string) {
  if (slug === 'mesh-gradient-generator') return { background: `radial-gradient(circle at 20% 20%, ${color}, transparent 40%), radial-gradient(circle at 80% 30%, #e07a3d, transparent 42%), #102426`, text: `background: radial-gradient(circle at 20% 20%, ${color}, transparent 40%), radial-gradient(circle at 80% 30%, #e07a3d, transparent 42%), #102426;` }
  if (slug === 'pattern-generator' || slug === 'css-pattern-generator') return { background: `repeating-linear-gradient(45deg, ${color} 0 12px, #e07a3d 12px 24px)`, text: `background: repeating-linear-gradient(45deg, ${color} 0 12px, #e07a3d 12px 24px);` }
  if (slug === 'css-blob-generator') return { background: color, text: `border-radius: 42% 58% 63% 37% / 41% 44% 56% 59%; background: ${color};` }
  if (slug === 'font-pairing') return { background: '#f4f7f6', text: `Heading: Fraunces\nBody: Outfit\nAccent: ${color}` }
  if (slug === 'neo-brutalism-generator') return { background: color, text: `border: 3px solid #102426; box-shadow: 6px 6px 0 #102426; background: ${color};` }
  if (slug === 'css-playground') return { background: color, text: `.card {\n  background: ${color};\n  color: white;\n  padding: 16px;\n}` }
  if (slug === 'noise-texture-generator' || slug === 'css-noise-generator') return { background: color, text: `background-color: ${color};\nbackground-image: repeating-radial-gradient(circle at 20% 30%, rgba(255,255,255,.18) 0 1px, transparent 1px 3px);` }
  return { background: `linear-gradient(135deg, ${color}, #e07a3d)`, text: `background: linear-gradient(135deg, ${color}, #e07a3d);` }
}

function svgInfo(svg: string) {
  const width = svg.match(/\bwidth="([^"]+)"/)?.[1] ?? 'auto'
  const height = svg.match(/\bheight="([^"]+)"/)?.[1] ?? 'auto'
  const tags = [...svg.matchAll(/<([a-zA-Z][\w:-]*)/g)].map((m) => m[1])
  return `width ${width}\nheight ${height}\nelements ${tags.length}\n${[...new Set(tags)].join(', ')}`
}

function paintDesign(canvas: HTMLCanvasElement, slug: string, color: string) {
  const ctx = canvas.getContext('2d')!
  if (slug === 'mesh-gradient-generator') {
    ctx.fillStyle = '#102426'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    for (const [x, y, fill] of [[120, 80, color], [480, 90, '#e07a3d'], [300, 260, '#7ec8c4']] as const) {
      const glow = ctx.createRadialGradient(x, y, 10, x, y, 180)
      glow.addColorStop(0, fill)
      glow.addColorStop(1, 'transparent')
      ctx.fillStyle = glow
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    return
  }
  if (slug.includes('pattern')) {
    ctx.fillStyle = color
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.strokeStyle = '#e07a3d'
    ctx.lineWidth = 8
    for (let x = -canvas.height; x < canvas.width; x += 28) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x + canvas.height, canvas.height)
      ctx.stroke()
    }
    return
  }
  if (slug === 'css-blob-generator') {
    ctx.fillStyle = '#f4f7f6'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(320, 180, 180, 120, 0.4, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  if (slug === 'css-playground') {
    ctx.fillStyle = '#eef3f2'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = color
    ctx.fillRect(80, 70, 480, 220)
    ctx.fillStyle = '#fff'
    ctx.font = '28px sans-serif'
    ctx.fillText('Playground card', 120, 190)
    return
  }
  if (slug === 'font-pairing') {
    ctx.fillStyle = '#f4f7f6'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = color
    ctx.font = '48px serif'
    ctx.fillText('Fraunces heading', 48, 140)
    ctx.fillStyle = '#102426'
    ctx.font = '24px sans-serif'
    ctx.fillText('Outfit body text for the pairing.', 48, 200)
    return
  }
  if (slug === 'neo-brutalism-generator') {
    ctx.fillStyle = '#f4f7f6'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = '#102426'
    ctx.fillRect(78, 78, 300, 160)
    ctx.fillStyle = color
    ctx.fillRect(64, 64, 300, 160)
    ctx.strokeStyle = '#102426'
    ctx.lineWidth = 4
    ctx.strokeRect(64, 64, 300, 160)
    return
  }
  if (slug.includes('noise')) {
    ctx.fillStyle = color
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.18)'
      ctx.fillRect((i * 47) % canvas.width, (i * 91) % canvas.height, 2, 2)
    }
    return
  }
  const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height)
  gradient.addColorStop(0, color)
  gradient.addColorStop(1, '#e07a3d')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, canvas.width, canvas.height)
}

function drawDxf(text: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 800
  canvas.height = 500
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.strokeStyle = '#102426'
  const lines = text.split(/\r?\n/)
  const ents: { type: string; pts: number[] }[] = []
  for (let i = 0; i < lines.length; i++) {
    const code = lines[i].trim()
    const val = lines[i + 1]?.trim()
    if (code === '0' && (val === 'LINE' || val === 'CIRCLE' || val === 'LWPOLYLINE')) ents.push({ type: val, pts: [] })
    if (ents.length && ['10', '20', '11', '21', '40'].includes(code)) ents.at(-1)!.pts.push(Number(val))
  }
  ents.forEach((ent) => {
    ctx.beginPath()
    if (ent.type === 'LINE' && ent.pts.length >= 4) {
      ctx.moveTo(40 + ent.pts[0] * 8, 460 - ent.pts[1] * 8)
      ctx.lineTo(40 + ent.pts[2] * 8, 460 - ent.pts[3] * 8)
    } else if (ent.type === 'CIRCLE' && ent.pts.length >= 3) {
      ctx.arc(40 + ent.pts[0] * 8, 460 - ent.pts[1] * 8, Math.max(2, ent.pts[2] * 8), 0, Math.PI * 2)
    } else {
      ent.pts.forEach((v, i) => {
        if (i % 2) return
        const x = 40 + v * 8
        const y = 460 - (ent.pts[i + 1] ?? 0) * 8
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
    }
    ctx.stroke()
  })
  return canvas
}

function HtmlPdf() {
  const [html, setHtml] = useState('<h1>Bellykit</h1><p>Local HTML to PDF.</p>')
  return (
    <div className="stack">
      <textarea value={html} onChange={(e) => setHtml(e.target.value)} />
      <button className="btn" onClick={async () => {
        downloadBlob(await htmlToPdf(html), 'page.pdf')
      }}>Export PDF</button>
    </div>
  )
}

function GifFrames() {
  const [file, setFile] = useState<File | null>(null)
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <FilePick accept="image/gif" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const frames = await extractGifFrames(file)
        const zip = new JSZip()
        frames.forEach((frame, i) => zip.file(`frame-${i + 1}.png`, frame))
        setOut(`Frames: ${frames.length || gifFrameCount(new Uint8Array(await file.arrayBuffer()))}`)
        downloadBlob(await zip.generateAsync({ type: 'blob' }), 'gif-frames.zip')
      }}>Extract frames</button>
      <Output value={out} />
    </div>
  )
}

function ImageInfo({ exif }: { exif: boolean }) {
  const [file, setFile] = useState<File | null>(null)
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const img = await loadImage(file)
        const bytes = new Uint8Array(await file.arrayBuffer())
        setOut(`${file.name}\n${img.naturalWidth} × ${img.naturalHeight}\n${file.type || 'unknown'}\n${file.size} bytes${exif ? `\n${readJpegExif(bytes)}` : ''}`)
      }}>Inspect</button>
      <Output value={out} />
    </div>
  )
}

function RemoveMeta() {
  const [file, setFile] = useState<File | null>(null)
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const jpeg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name)
        downloadBlob(await stripImageMetadata(file), jpeg ? 'stripped.jpg' : 'stripped.png')
      }}>Remove metadata</button>
    </div>
  )
}

function FileCompare() {
  const [files, setFiles] = useState<File[]>([])
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <FilePick multiple files={files} onFiles={setFiles} />
      <button className="btn" onClick={async () => {
        if (files.length < 2) { setOut('Choose two files'); return }
        const a = new Uint8Array(await files[0].arrayBuffer())
        const b = new Uint8Array(await files[1].arrayBuffer())
        let diff = -1
        const n = Math.max(a.length, b.length)
        for (let i = 0; i < n; i++) if (a[i] !== b[i]) { diff = i; break }
        setOut(diff < 0 ? `Identical\n${files[0].name}\n${files[1].name}` : `Different at byte ${diff}\n${files[0].name} ${a.length} bytes\n${files[1].name} ${b.length} bytes`)
      }}>Compare</button>
      <Output value={out} />
    </div>
  )
}

function FileSizes() {
  const [files, setFiles] = useState<File[]>([])
  const total = files.reduce((sum, file) => sum + file.size, 0)
  const largest = [...files].sort((a, b) => b.size - a.size)[0]
  return (
    <div className="stack">
      <FilePick multiple files={files} onFiles={setFiles} />
      <Output value={files.length ? `Files: ${files.length}\nTotal bytes: ${total}\nLargest: ${largest.name} (${largest.size})\n${files.map((f) => `${f.name}: ${f.size}`).join('\n')}` : ''} />
    </div>
  )
}

function FileTypes() {
  const [files, setFiles] = useState<File[]>([])
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <FilePick multiple files={files} onFiles={setFiles} />
      <button className="btn" onClick={async () => {
        const lines = []
        for (const file of files) {
          const detected = await detectFile(file)
          lines.push(`${file.name}: ${detected.kind} · ${detected.label} · ${detected.mime}`)
        }
        setOut(lines.join('\n'))
      }}>Detect</button>
      <Output value={out} />
    </div>
  )
}

function FolderInspect() {
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <input type="file" multiple ref={(el) => { if (el) el.setAttribute('webkitdirectory', '') }} onChange={(e) => {
        const files = [...(e.target.files ?? [])]
        const total = files.reduce((sum, file) => sum + file.size, 0)
        setOut(`Files: ${files.length}\nTotal bytes: ${total}\n${files.map((f) => `${(f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name} (${f.size})`).join('\n')}`)
      }} />
      <Output value={out} />
    </div>
  )
}

function InvoiceDoc({ title }: { title: string }) {
  const [party, setParty] = useState('Client Co.')
  const [item, setItem] = useState('Design sprint')
  const [qty, setQty] = useState(2)
  const [price, setPrice] = useState(150)
  return (
    <div className="stack">
      <div className="muted">{title}</div>
      <input value={party} onChange={(e) => setParty(e.target.value)} />
      <input value={item} onChange={(e) => setItem(e.target.value)} />
      <input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} />
      <input type="number" value={price} onChange={(e) => setPrice(Number(e.target.value))} />
      <button className="btn" onClick={async () => {
        const doc = await PDFDocument.create()
        const page = doc.addPage([595, 842])
        const font = await doc.embedFont(StandardFonts.Helvetica)
        const bold = await doc.embedFont(StandardFonts.HelveticaBold)
        const amount = qty * price
        page.drawText(title, { x: 48, y: 780, size: 22, font: bold })
        page.drawText(`Date ${new Date().toISOString().slice(0, 10)}`, { x: 48, y: 752, size: 12, font })
        page.drawText(party, { x: 48, y: 732, size: 12, font })
        page.drawText(`${item}  x${qty}  ${amount.toFixed(2)}`, { x: 48, y: 690, size: 12, font })
        page.drawText(`${title === 'Credit Note' ? 'Credit' : 'Total'} ${amount.toFixed(2)}`, { x: 48, y: 650, size: 14, font: bold })
        downloadBlob(await savePdf(doc), `${title.toLowerCase().replace(/\s+/g, '-')}.pdf`)
      }}>Export PDF</button>
    </div>
  )
}

function SocialSize({ w, h, name }: { w: number; h: number; name: string }) {
  const [file, setFile] = useState<File | null>(null)
  return (
    <div className="stack">
      <div className="muted">{w}×{h}</div>
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => file && downloadBlob(await canvasToBlob(await fitImage(file, w, h)), `${name}.png`)}>Resize</button>
    </div>
  )
}

function CaptionImage({ label }: { label: string }) {
  const [file, setFile] = useState<File | null>(null)
  const [text, setText] = useState('Bellykit')
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <input value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const img = await loadImage(file)
        const canvas = drawToCanvas(img, img.naturalWidth, img.naturalHeight)
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = 'rgba(16,36,38,0.72)'
        ctx.fillRect(0, canvas.height - 48, canvas.width, 48)
        ctx.fillStyle = 'white'
        ctx.font = '24px sans-serif'
        ctx.fillText(text, 16, canvas.height - 16)
        downloadBlob(await canvasToBlob(canvas), `${label}.png`)
      }}>Add text</button>
    </div>
  )
}

function CodeImage() {
  const [text, setText] = useState('const belly = "kit"')
  return (
    <div className="stack">
      <textarea value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn" onClick={async () => downloadBlob(await canvasToBlob(await renderTextImage(text, 800, 420)), 'code.png')}>Export PNG</button>
    </div>
  )
}

function TextFavicon() {
  const [text, setText] = useState('BK')
  return (
    <div className="stack">
      <input value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn" onClick={async () => {
        const png = await canvasToBlob(await renderTextImage(text.slice(0, 2), 64, 64, '#e07a3d'))
        downloadBlob(pngToIco(await png.arrayBuffer(), 64, 64), 'favicon.ico')
      }}>Export favicon</button>
    </div>
  )
}

function ImageIco() {
  const [file, setFile] = useState<File | null>(null)
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const canvas = await fitImage(file, 32, 32)
        const png = await canvasToBlob(canvas)
        downloadBlob(pngToIco(await png.arrayBuffer(), 32, 32), 'image.ico')
      }}>Export ICO</button>
    </div>
  )
}

function AppIcon() {
  const [file, setFile] = useState<File | null>(null)
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const zip = new JSZip()
        for (const size of [48, 72, 96, 144, 192, 512]) zip.file(`icon-${size}.png`, await canvasToBlob(await fitImage(file, size, size)))
        downloadBlob(await zip.generateAsync({ type: 'blob' }), 'app-icons.zip')
      }}>Export icons</button>
    </div>
  )
}

function ImageRedact() {
  const [file, setFile] = useState<File | null>(null)
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const img = await loadImage(file)
        const canvas = drawToCanvas(img, img.naturalWidth, img.naturalHeight)
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#000'
        ctx.fillRect(canvas.width * 0.1, canvas.height * 0.1, canvas.width * 0.35, canvas.height * 0.2)
        downloadBlob(await canvasToBlob(canvas), 'redacted.png')
      }}>Redact</button>
    </div>
  )
}

function ImagePalette() {
  const [file, setFile] = useState<File | null>(null)
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const img = await loadImage(file)
        const canvas = drawToCanvas(img, img.naturalWidth, img.naturalHeight)
        const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
        setOut(extractPalette(data).join('\n'))
      }}>Extract palette</button>
      <Output value={out} />
    </div>
  )
}

function ImageOptimize() {
  const [file, setFile] = useState<File | null>(null)
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const img = await loadImage(file)
        const blob = await canvasToBlob(drawToCanvas(img, img.naturalWidth, img.naturalHeight), 'image/jpeg', 0.72)
        setOut(`${file.size} → ${blob.size} bytes`)
        downloadBlob(blob, 'optimized.jpg')
      }}>Optimize</button>
      <div className="muted">{out}</div>
    </div>
  )
}

function ImageViewer() {
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState('')
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={(next) => { setFile(next); setUrl(next ? URL.createObjectURL(next) : '') }} />
      {url && <img className="preview" src={url} alt="Viewer" />}
    </div>
  )
}

function ImageTransform() {
  const [file, setFile] = useState<File | null>(null)
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const img = await loadImage(file)
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalHeight
        canvas.height = img.naturalWidth
        const ctx = canvas.getContext('2d')!
        ctx.translate(canvas.width, 0)
        ctx.rotate(Math.PI / 2)
        ctx.drawImage(img, 0, 0)
        downloadBlob(await canvasToBlob(canvas), 'transformed.png')
      }}>Rotate 90°</button>
    </div>
  )
}

function SignatureExtract() {
  const [file, setFile] = useState<File | null>(null)
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const img = await loadImage(file)
        const canvas = processPixelsSafe(img)
        downloadBlob(await canvasToBlob(canvas), 'signature.png')
      }}>Extract signature</button>
    </div>
  )
}

function processPixelsSafe(img: HTMLImageElement) {
  const canvas = drawToCanvas(img, img.naturalWidth, img.naturalHeight)
  const ctx = canvas.getContext('2d')!
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const gray = new Float32Array(canvas.width * canvas.height)
  for (let i = 0, p = 0; i < image.data.length; i += 4, p++) gray[p] = (image.data[i] + image.data[i + 1] + image.data[i + 2]) / 3
  for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
    const p = y * canvas.width + x
    let sum = 0
    let count = 0
    for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) {
      const xx = Math.min(canvas.width - 1, Math.max(0, x + ox))
      const yy = Math.min(canvas.height - 1, Math.max(0, y + oy))
      sum += gray[yy * canvas.width + xx]
      count++
    }
    const ink = gray[p] < 140 && sum / count > gray[p] + 18
    const i = p * 4
    image.data[i + 3] = ink ? 255 : 0
    if (ink) image.data[i] = image.data[i + 1] = image.data[i + 2] = 16
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

function TextDiff() {
  const [left, setLeft] = useState('alpha\nbeta')
  const [right, setRight] = useState('alpha\ngamma')
  return (
    <div className="stack">
      <textarea value={left} onChange={(e) => setLeft(e.target.value)} />
      <textarea value={right} onChange={(e) => setRight(e.target.value)} />
      <Output value={lineDiff(left, right)} />
    </div>
  )
}

function LiveMarkdown({ text, onHtml }: { text: string; onHtml: (html: string) => void }) {
  useEffect(() => {
    let live = true
    import('marked').then(({ marked }) => marked.parse(text)).then((html) => { if (live) onHtml(html) })
    return () => { live = false }
  }, [text, onHtml])
  return null
}

function MarkdownEditor() {
  const [text, setText] = useState('# Bellykit\n\n**Local** markdown.')
  const [html, setHtml] = useState('')
  return (
    <div className="stack">
      <textarea value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn" onClick={async () => {
        const { marked } = await import('marked')
        setHtml(await marked.parse(text))
      }}>Preview</button>
      <LiveMarkdown text={text} onHtml={setHtml} />
      <div className="out" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  )
}

function Scientific() {
  const [expr, setExpr] = useState('sqrt(9)+sin(0)')
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <input value={expr} onChange={(e) => setExpr(e.target.value)} />
      <button className="btn" onClick={() => {
        try { setOut(String(evalSci(expr))) } catch (err) { setOut(err instanceof Error ? err.message : 'Invalid expression') }
      }}>Calculate</button>
      <Output value={out} />
    </div>
  )
}

function evalSci(expr: string) {
  const safe = expr.replace(/\s+/g, '')
  if (!/^[-+*/^().,0-9a-z]+$/i.test(safe)) throw new Error('Unsupported expression')
  const rewritten = safe
    .replace(/sqrt\(/g, 'Math.sqrt(')
    .replace(/sin\(/g, 'Math.sin(')
    .replace(/cos\(/g, 'Math.cos(')
    .replace(/tan\(/g, 'Math.tan(')
    .replace(/log\(/g, 'Math.log(')
    .replace(/\^/g, '**')
  return Function(`"use strict"; return (${rewritten})`)() as number
}

function WebcamRecord() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const [url, setUrl] = useState('')
  return (
    <div className="stack">
      <video ref={videoRef} className="preview" autoPlay muted />
      <button className="btn" onClick={async () => {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
        if (videoRef.current) videoRef.current.srcObject = stream
        chunks.current = []
        const rec = new MediaRecorder(stream)
        rec.ondataavailable = (e) => chunks.current.push(e.data)
        rec.onstop = () => setUrl(URL.createObjectURL(new Blob(chunks.current, { type: 'video/webm' })))
        recorder.current = rec
        rec.start()
      }}>Start</button>
      <button className="ghost" onClick={() => recorder.current?.stop()}>Stop</button>
      {url && <a className="btn" href={url} download="webcam.webm">Download</a>}
    </div>
  )
}

export const MORE_COMPONENTS: Record<string, () => ReactElement> = Object.fromEntries(
  MORE_TOOLS.map((tool) => [tool.slug, makeMore(tool.slug)]),
)
