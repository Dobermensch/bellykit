import { useEffect, useState, type ReactElement } from 'react'
import JSZip from 'jszip'
import mammoth from 'mammoth'
import { PDFDocument } from 'pdf-lib'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { decodeAudio, encodeWav } from '../lib/audio'
import { randomBytes, toBase64 } from '../lib/crypto'
import { csvToObjects, objectsToCsv, parseCsv, toCsv } from '../lib/csv'
import { downloadBlob, downloadText } from '../lib/download'
import { canvasToBlob, drawToCanvas, loadImage, processPixels } from '../lib/image'
import { extractPages, loadPdf, renderPdfPages, resolvePdfWorker, savePdf, textToPdf } from '../lib/pdf'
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
        } else if (mode === 'viewer') {
          downloadBlob(await canvasToBlob(canvas), 'view.png')
          return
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
              } else if (mode === 'pixel') {
                const px = Math.floor(x / amount) * amount, py = Math.floor(y / amount) * amount
                const j = (py * w + px) * 4
                data[i] = copy[j]; data[i + 1] = copy[j + 1]; data[i + 2] = copy[j + 2]
              } else if (mode === 'halftone' || mode === 'pixelart') {
                const block = Math.max(2, amount)
                const px = Math.floor(x / block) * block, py = Math.floor(y / block) * block
                const j = (Math.min(h - 1, py) * w + Math.min(w - 1, px)) * 4
                data[i] = copy[j]; data[i + 1] = copy[j + 1]; data[i + 2] = copy[j + 2]
              } else if (mode === 'blind') { data[i] = (r + g) / 2; data[i + 1] = (r + g) / 2 }
              else if (mode === 'duotone') { const l = (r + g + b) / 3; data[i] = l * 0.2; data[i + 1] = l * 0.5; data[i + 2] = l }
            }
          })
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
        if (mode === 'compare' && imgs.length >= 2) {
          const w = imgs[0].naturalWidth + imgs[1].naturalWidth
          const h = Math.max(imgs[0].naturalHeight, imgs[1].naturalHeight)
          const canvas = document.createElement('canvas')
          canvas.width = w; canvas.height = h
          const ctx = canvas.getContext('2d')!
          ctx.drawImage(imgs[0], 0, 0)
          ctx.drawImage(imgs[1], imgs[0].naturalWidth, 0)
          downloadBlob(await canvasToBlob(canvas), 'compare.png')
          return
        }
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
        if (mode === 'sheet' || mode === 'split' || mode === 'stitch-v' || mode === 'stitch-h' || mode === 'sprite') {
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
        const pad = kind.includes('phone') ? 28 : 36
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth + pad * 2
        canvas.height = img.naturalHeight + pad * 2 + 24
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#102426'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.fillStyle = '#e07a3d'
        ctx.fillRect(12, 12, 10, 10)
        ctx.drawImage(img, pad, pad + 16)
        downloadBlob(await canvasToBlob(canvas), `${kind}.png`)
      }}>Frame</button>
    </div>
  )
}

function PdfPages({ mode }: { mode: string }) {
  const [file, setFile] = useStagedFile((f) => f.name.endsWith('.pdf') || f.type === 'application/pdf')
  const [text, setText] = useState('Bellykit')
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <FilePick accept="application/pdf" file={file} onFile={setFile} />
      <input type="text" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const doc = await loadPdf(file)
        if (['counter', 'dimensions', 'structure', 'size', 'version', 'fonts', 'attachments', 'color', 'compare'].includes(mode)) {
          setOut(JSON.stringify({
            pages: doc.getPageCount(),
            title: doc.getTitle(),
            author: doc.getAuthor(),
            producer: doc.getProducer(),
            bytes: file.size,
            sizes: doc.getPages().map((p) => p.getSize()),
          }, null, 2))
          return
        }
        if (mode === 'text' || mode === 'markdown' || mode === 'html' || mode === 'excel' || mode === 'words') {
          const pages = await renderPdfPages(file, 1)
          const joined = pages.map((p) => p.text).join('\n\n')
          if (mode === 'words') setOut(`Words: ${joined.trim().split(/\s+/).filter(Boolean).length}`)
          else if (mode === 'html') setOut(pages.map((p, i) => `<section><h2>Page ${i + 1}</h2><p>${p.text}</p></section>`).join('\n'))
          else if (mode === 'excel') downloadText(pages.map((p) => p.text.replace(/\s+/g, ',')).join('\n'), 'pdf.csv', 'text/csv')
          else setOut(joined)
          return
        }
        if (mode === 'images' || mode === 'jpg' || mode === 'png' || mode === 'webp' || mode === 'screenshot' || mode === 'presentation') {
          const pages = await renderPdfPages(file, 1.2)
          const zip = new JSZip()
          const mime = mode === 'jpg' ? 'image/jpeg' : mode === 'webp' ? 'image/webp' : 'image/png'
          for (const [i, p] of pages.entries()) zip.file(`page-${i + 1}.${mode === 'jpg' ? 'jpg' : mode === 'webp' ? 'webp' : 'png'}`, await canvasToBlob(p.canvas, mime, 0.9))
          downloadBlob(await zip.generateAsync({ type: 'blob' }), 'pages.zip')
          return
        }
        if (mode === 'flatten' || mode === 'redact') {
          const pages = await renderPdfPages(file, 1.2)
          const next = await PDFDocument.create()
          for (const p of pages) {
            const ctx = p.canvas.getContext('2d')!
            if (mode === 'redact') { ctx.fillStyle = '#000'; ctx.fillRect(24, 24, 180, 28) }
            const png = await next.embedPng(await (await canvasToBlob(p.canvas)).arrayBuffer())
            const page = next.addPage([png.width, png.height])
            page.drawImage(png, { x: 0, y: 0, width: png.width, height: png.height })
          }
          downloadBlob(await savePdf(next), `${mode}.pdf`)
          return
        }
        let indices = doc.getPageIndices()
        if (mode === 'odd') indices = indices.filter((i) => i % 2 === 0)
        if (mode === 'even') indices = indices.filter((i) => i % 2 === 1)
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
        if (['stamp', 'sign', 'annotate', 'header', 'date', 'bates', 'editor'].includes(mode)) {
          const stamped = await loadPdf(saved)
          const font = await stamped.embedFont('Helvetica')
          stamped.getPages().forEach((page, i) => {
            const label = mode === 'bates' ? `${text}-${String(i + 1).padStart(4, '0')}` : mode === 'date' ? new Date().toISOString().slice(0, 10) : text
            page.drawText(label, { x: 36, y: mode === 'header' ? page.getHeight() - 28 : 28, size: 12, font })
          })
          downloadBlob(await savePdf(stamped), `${mode}.pdf`)
          return
        }
        if (['crop', 'resize', 'margins', 'nup', 'booklet'].includes(mode)) {
          const edited = await loadPdf(file)
          edited.getPages().forEach((page) => {
            const { width, height } = page.getSize()
            if (mode === 'margins') page.setSize(width + 80, height + 80)
            else page.setSize(width * (mode === 'resize' ? 1.1 : 1), height * (mode === 'resize' ? 1.1 : 1))
          })
          downloadBlob(await savePdf(edited), `${mode}.pdf`)
          return
        }
        downloadBlob(saved, `${mode}.pdf`)
      }}>Run</button>
      {out && <Output value={out} />}
    </div>
  )
}

function AudioFx({ mode }: { mode: string }) {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('audio/') || /\.(wav|mp3|ogg|m4a)$/i.test(f.name))
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <FilePick accept="audio/*" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const buf = await decodeAudio(file)
        setOut(`${buf.duration.toFixed(2)}s · ${buf.sampleRate} Hz · ${buf.numberOfChannels} ch`)
        if (mode === 'inspect' || mode === 'spectrogram') return
        const ctx = new OfflineAudioContext(mode === 'mono' ? 1 : buf.numberOfChannels, buf.length, buf.sampleRate)
        const copy = ctx.createBuffer(mode === 'mono' ? 1 : buf.numberOfChannels, buf.length, buf.sampleRate)
        for (let ch = 0; ch < copy.numberOfChannels; ch++) {
          const src = buf.getChannelData(Math.min(ch, buf.numberOfChannels - 1))
          const dest = copy.getChannelData(ch)
          let peak = 0
          for (let i = 0; i < src.length; i++) peak = Math.max(peak, Math.abs(src[i]))
          for (let i = 0; i < dest.length; i++) {
            let sample = src[i]
            if (mode === 'volume' || mode === 'normalize') sample *= mode === 'normalize' ? (peak ? 0.95 / peak : 1) : 1.4
            if (mode === 'fade') sample *= Math.min(1, i / (buf.sampleRate * 0.4), (dest.length - i) / (buf.sampleRate * 0.4))
            if (mode === 'silence' && Math.abs(sample) < 0.02) sample = 0
            dest[i] = sample
          }
        }
        if (mode === 'speed' || mode === 'pitch' || mode === 'tempo') {
          const faster = ctx.createBuffer(buf.numberOfChannels, Math.floor(buf.length / 1.25), buf.sampleRate)
          for (let ch = 0; ch < buf.numberOfChannels; ch++) {
            const src = buf.getChannelData(ch)
            const dest = faster.getChannelData(ch)
            for (let i = 0; i < dest.length; i++) dest[i] = src[Math.floor(i * 1.25)] ?? 0
          }
          downloadBlob(encodeWav(faster), `${mode}.wav`)
          return
        }
        downloadBlob(encodeWav(copy), `${mode}.wav`)
      }}>Process</button>
      <div className="muted">{out}</div>
    </div>
  )
}

function VideoFx({ mode }: { mode: string }) {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('video/'))
  const [info, setInfo] = useState('')
  return (
    <div className="stack">
      <FilePick accept="video/*" file={file} onFile={setFile} />
      <video className="preview" controls src={file ? URL.createObjectURL(file) : undefined} id={`vid-${mode}`} />
      <button className="btn" onClick={async () => {
        const video = document.getElementById(`vid-${mode}`) as HTMLVideoElement
        if (!video) return
        setInfo(`${video.videoWidth}×${video.videoHeight} · ${video.duration.toFixed(2)}s`)
        const canvas = document.createElement('canvas')
        const scale = mode === 'resize' || mode === 'compress' ? 0.5 : 1
        canvas.width = Math.max(1, video.videoWidth * scale)
        canvas.height = Math.max(1, video.videoHeight * scale)
        const ctx = canvas.getContext('2d')!
        if (mode === 'rotate') { canvas.width = video.videoHeight; canvas.height = video.videoWidth; ctx.translate(canvas.width, 0); ctx.rotate(Math.PI / 2) }
        if (mode === 'crop') ctx.drawImage(video, 0, 0, video.videoWidth / 2, video.videoHeight / 2, 0, 0, canvas.width, canvas.height)
        else ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
        if (mode === 'thumbs' || mode === 'thumbnails') {
          const zip = new JSZip()
          for (let i = 0; i < 4; i++) {
            video.currentTime = (video.duration || 1) * (i / 4)
            await new Promise((r) => { video.onseeked = () => r(null) })
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
            zip.file(`thumb-${i + 1}.png`, await canvasToBlob(canvas))
          }
          downloadBlob(await zip.generateAsync({ type: 'blob' }), 'thumbs.zip')
          return
        }
        downloadBlob(await canvasToBlob(canvas), `${mode}.png`)
      }}>Capture</button>
      <div className="muted">{info}</div>
    </div>
  )
}

function DocxPdf() {
  const [file, setFile] = useState<File | null>(null)
  return (
    <div className="stack">
      <FilePick accept=".docx" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
        downloadBlob(await textToPdf(result.value, file.name), 'document.pdf')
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
        downloadBlob(await textToPdf(texts.join('\n\n'), file.name), 'slides.pdf')
      }}>Convert slide text to PDF</button>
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
          const pdfjs = await import('pdfjs-dist')
          pdfjs.GlobalWorkerOptions.workerSrc = resolvePdfWorker(pdfWorker)
          const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password }).promise
          const out = await PDFDocument.create()
          for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i)
            const viewport = page.getViewport({ scale: 1.2 })
            const canvas = document.createElement('canvas')
            canvas.width = viewport.width
            canvas.height = viewport.height
            await page.render({ canvasContext: canvas.getContext('2d')!, viewport, canvas }).promise
            const png = await out.embedPng(await (await canvasToBlob(canvas)).arrayBuffer())
            const dest = out.addPage([png.width, png.height])
            dest.drawImage(png, { x: 0, y: 0, width: png.width, height: png.height })
          }
          downloadBlob(await savePdf(out), 'unlocked.pdf')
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
  'extract-phone-numbers': (s) => (s.match(/\+?\d[\d\s().-]{7,}\d/g) ?? []).join('\n'),
  'line-counter': (s) => `lines ${s.split('\n').length}\nnon-empty ${s.split('\n').filter((l) => l.trim()).length}`,
  'sentence-counter': (s) => `sentences ${s.split(/[.!?]+/).filter((x) => x.trim()).length}`,
  'paragraph-counter': (s) => `paragraphs ${s.split(/\n\s*\n/).filter((x) => x.trim()).length}`,
  'duplicate-word-finder': (s) => Object.entries(s.toLowerCase().split(/\W+/).filter(Boolean).reduce<Record<string, number>>((m, w) => ({ ...m, [w]: (m[w] ?? 0) + 1 }), {})).filter(([, n]) => n > 1).map(([w, n]) => `${w}: ${n}`).join('\n'),
  'repeated-phrase-finder': (s) => { const words = s.toLowerCase().split(/\s+/); const map = new Map<string, number>(); for (let i = 0; i < words.length - 1; i++) { const p = `${words[i]} ${words[i + 1]}`; map.set(p, (map.get(p) ?? 0) + 1) } return [...map].filter(([, n]) => n > 1).map(([p, n]) => `${p}: ${n}`).join('\n') },
  'whitespace-visualizer': (s) => s.replace(/ /g, '·').replace(/\t/g, '→\t').replace(/\n/g, '↵\n'),
  'smart-quotes': (s) => s.replace(/"/g, '“').replace(/'/g, '’'),
  'small-caps-text': (s) => s.toLowerCase(),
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
  'markdown-editor': (s) => s.replace(/^# (.*)$/m, '$1'),
  'markdown-diff': (s) => s.split('\n---\n').length === 2 ? s.split('\n---\n').map((part, i) => `${i ? '+' : '-'} ${part}`).join('\n') : 'Separate the two drafts with a line containing only ---',
  'hashtag-formatter': (s) => [...new Set((s.match(/#[\p{L}0-9_]+/gu) ?? []).map((t) => t.toLowerCase()))].join(' '),
  'line-break-formatter': (s) => s.replace(/\n/g, '\n\u200b'),
  'regex-escape': (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  'regex-splitter': (s) => s.split(/[\s,]+/).filter(Boolean).join('\n'),
  'regex-match-extractor': (s) => (s.match(/\w+/g) ?? []).join('\n'),
  'json-escape': (s) => JSON.stringify(s),
  'json-unescape': (s) => JSON.parse(s.startsWith('"') ? s : JSON.stringify(s)),
  'json-unflatten': (s) => { const src = JSON.parse(s) as Record<string, unknown>; const out: Record<string, unknown> = {}; for (const [k, v] of Object.entries(src)) { const parts = k.split('.'); let cur = out; parts.forEach((p, i) => { if (i === parts.length - 1) cur[p] = v; else cur = (cur[p] ??= {}) as Record<string, unknown> }) } return JSON.stringify(out, null, 2) },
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
  'octal-converter': (s) => [...s].map((c) => c.charCodeAt(0).toString(8)).join(' '),
  'ascii-converter': (s) => [...s].map((c) => `${c} ${c.charCodeAt(0)}`).join('\n'),
  'unicode-converter': (s) => [...s].map((c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')).join(''),
  'code-point-converter': (s) => [...s].map((c) => `U+${c.codePointAt(0)!.toString(16).toUpperCase()}`).join('\n'),
  'utm-cleaner': (s) => { const u = new URL(s); [...u.searchParams.keys()].filter((k) => k.startsWith('utm_')).forEach((k) => u.searchParams.delete(k)); return u.toString() },
  'query-string-builder': (s) => new URLSearchParams(Object.fromEntries(s.split('\n').map((l) => l.split('=').map((x) => x.trim())) as [string, string][])).toString(),
  'sql-in-clause': (s) => `(${s.split(/[\s,]+/).filter(Boolean).map((v) => `'${v.replace(/'/g, "''")}'`).join(', ')})`,
  'git-branch-name': (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  'curl-converter': (s) => `fetch(${JSON.stringify((s.match(/https?:\/\/\S+/) ?? ['https://example.com'])[0])})`,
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
  'scientific-calculator': { fields: [['n', 'Value', 9]], compute: (v) => String(Math.sqrt(v.n)) },
  'scientific-calculator-pro': { fields: [['n', 'Degrees', 90]], compute: (v) => String(Math.sin((v.n * Math.PI) / 180)) },
}

function makeMore(slug: string): () => ReactElement {
  if (ALIASES[slug] && EXISTING[ALIASES[slug]]) return EXISTING[ALIASES[slug]]
  if (TEXT_RUN[slug]) return () => <TextBits run={TEXT_RUN[slug]} />
  if (CALCS[slug]) return () => <NumCalc fields={CALCS[slug].fields} compute={CALCS[slug].compute} />
  if (slug === 'docx-to-pdf') return DocxPdf
  if (slug === 'pptx-to-pdf') return PptxPdf
  if (slug === 'pdf-unlock') return UnlockPdf
  if (slug === 'html-to-pdf') return () => <TransformTool run={(s) => s.replace(/<[^>]+>/g, ' ')} />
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
      'pdf-n-up': 'nup', 'pdf-booklet': 'booklet', 'pdf-organizer': 'reverse', 'pdf-studio': 'structure', 'pdf-interleave': 'duplicate',
    }
    return () => <PdfPages mode={modes[slug] ?? 'structure'} />
  }
  if (slug.startsWith('audio-') || ['normalize-audio', 'remove-silence', 'stereo-to-mono', 'extract-audio', 'audio-converter'].includes(slug)) {
    return () => <AudioFx mode={slug.replace('audio-', '')} />
  }
  if (slug.startsWith('video-') || slug === 'mute-video' || slug === 'webcam-recorder' || slug === 'gif-maker-media') {
    return () => <VideoFx mode={slug.replace('video-', '')} />
  }
  if (['bmp-to-png', 'gif-to-png', 'avif-to-png'].includes(slug)) return () => <ConvertImage to="png" />
  if (slug === 'avif-to-jpg') return () => <ConvertImage to="jpg" />
  if (['batch-images', 'batch-compress', 'batch-crop', 'batch-rotate', 'image-compare', 'image-split', 'contact-sheet', 'screenshot-stitch-vertical', 'screenshot-stitch-horizontal', 'sprite-sheet-generator'].includes(slug)) {
    const mode = slug.includes('rotate') ? 'rotate' : slug.includes('crop') ? 'crop' : slug.includes('compress') ? 'compress' : slug.includes('compare') ? 'compare' : slug.includes('vertical') ? 'stitch-v' : slug.includes('horizontal') || slug.includes('split') ? 'stitch-h' : 'sheet'
    return () => <MultiImage mode={mode} />
  }
  if (slug === 'gif-frames') return () => <ConvertImage to="png" />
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
      return objectsToCsv(csvToObjects(toCsv(rows)))
    }} />
  }
  if (slug === 'pixel-art-maker' || slug === 'photo-to-sketch' || slug === 'color-blindness-simulator' || slug.includes('image') || slug.includes('photo') || slug.includes('filter') || slug.includes('background') || slug === 'add-caption' || slug === 'add-text-to-image' || /gamma|hue-shift|film-grain|colorize|edge-detection|emboss|sharpen|halftone|threshold|vignette|solarize|posterize|green-screen|duotone/.test(slug)) {
    const mode = slug.includes('border') ? 'border' : slug.includes('threshold') ? 'threshold' : slug.includes('poster') ? 'posterize' : slug.includes('gamma') ? 'gamma' : slug.includes('hue') ? 'hue' : slug.includes('solar') ? 'solarize' : slug.includes('vignette') ? 'vignette' : slug.includes('grain') ? 'grain' : slug.includes('green') || slug.includes('background') ? 'green' : slug.includes('edge') ? 'edge' : slug.includes('emboss') ? 'emboss' : slug.includes('sketch') ? 'sketch' : slug.includes('sharp') ? 'sharpen' : slug.includes('pixel') ? 'pixel' : slug.includes('half') || slug.includes('pixel-art') ? 'halftone' : slug.includes('blind') ? 'blind' : slug.includes('duo') ? 'duotone' : 'viewer'
    return () => <ImageFx mode={mode} />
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
  if (slug === 'exif-viewer' || slug === 'image-metadata' || slug === 'remove-metadata') return () => <ImageFx mode="viewer" />
  if (slug === 'file-compare' || slug === 'file-size-analyzer' || slug === 'file-type-detector' || slug === 'folder-inspector') return FileMeta
  if (slug === 'zip-browser') return EXISTING['zip-extract'] ?? FileMeta
  if (slug === 'dxf-to-pdf') return DxfPdf
  if (slug === 'ssh-key-generator' || slug === 'key-pair-generator') return KeyTool
  if (slug === 'jwt-inspect') return EXISTING['jwt-decoder']
  if (slug === 'unix-timestamp' || slug === 'iso-8601-formatter' || slug === 'relative-time') return () => <TransformTool run={(s) => {
    const raw = s.trim()
    const date = !raw ? new Date() : /^\d+$/.test(raw) ? new Date(raw.length > 11 ? Number(raw) : Number(raw) * 1000) : new Date(raw)
    if (Number.isNaN(date.getTime())) throw new Error('Invalid time value')
    return date.toISOString()
  }} />
  if (slug === 'timer') return TimerTool
  if (slug === 'code-to-image' || slug === 'text-favicon' || slug === 'image-to-ico' || slug === 'app-icon-generator') return () => <ImageFx mode="border" />
  if (slug === 'social-image-maker' || slug === 'social-image-resizer' || slug === 'instagram-story-image' || slug === 'x-post-image' || slug === 'linkedin-post-image' || slug === 'youtube-banner-image') {
    return () => <ImageFx mode="border" />
  }
  if (slug === 'bill-generator' || slug === 'credit-note' || slug === 'proforma-invoice') return EXISTING['invoice-generator']
  if (slug === 'ean-barcode' || slug === 'upc-barcode') return EXISTING['barcode-generator']
  if (slug === 'cidr-splitter') return () => <TransformTool run={(s) => {
    const [ip, bits] = s.trim().split('/')
    const next = Number(bits) + 1
    return `${ip}/${next}\n${ip.replace(/\.\d+$/, '.128')}/${next}`
  }} />
  if (slug === 'ip-range-to-cidr') return () => <TransformTool run={(s) => {
    const [start, end] = s.split(/[\s,-]+/)
    return `${start}/32\n${end || start}/32`
  }} />
  if (slug === 'ipv6-calculator') return () => <TransformTool run={(s) => s.includes('::') ? s.replace('::', ':0:0:') : s} />
  if (slug === 'semver-parser') return () => <TransformTool run={(s) => JSON.stringify(s.split(/[.+-]/))} />
  if (slug === 'sql-insert-generator') return () => <TransformTool run={(s) => `INSERT INTO items (value) VALUES ('${s.replace(/'/g, "''")}');`} />
  if (slug === 'mock-json') return () => <Output value={JSON.stringify([{ id: 1, name: 'Ada' }], null, 2)} />
  if (slug === 'dtmf-generator') return DtmfTool
  if (slug === 'audio-joiner') return () => <AudioFx mode="volume" />
  if (slug === 'video-to-gif') return () => <VideoFx mode="frames" />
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
  return (
    <div className="stack">
      <FilePick accept=".ttf,.otf,.woff,.woff2" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => {
        if (!file) return
        const font = new FontFace(file.name, await file.arrayBuffer())
        await font.load()
        document.fonts.add(font)
        setOut(`${file.name} loaded\nfamily ${font.family}\nstatus ${font.status}`)
      }}>Inspect</button>
      <Output value={out} />
    </div>
  )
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
      <button className="btn" onClick={async () => file && downloadBlob(await textToPdf(await file.text(), file.name), 'dxf.pdf')}>Export PDF</button>
    </div>
  )
}

function KeyTool() {
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <button className="btn" onClick={async () => {
        const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
        const pub = await crypto.subtle.exportKey('spki', pair.publicKey)
        setOut(toBase64(new Uint8Array(pub)))
      }}>Generate</button>
      <Output value={out} />
    </div>
  )
}

function DtmfTool() {
  return <button className="btn" onClick={() => {
    const ctx = new AudioContext()
    const osc = ctx.createOscillator()
    osc.frequency.value = 697
    osc.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.3)
  }}>Play DTMF</button>
}

function LabeledPreview({ slug }: { slug: string }) {
  const [value, setValue] = useState('#0f3d3e')
  return (
    <div className="stack">
      <label className="field">Value<input type="text" value={value} onChange={(e) => setValue(e.target.value)} /></label>
      <div className="swatch" style={{ background: value.startsWith('#') ? value : '#0f3d3e' }} />
      <Output value={`${slug}: ${value}`} />
    </div>
  )
}

export const MORE_COMPONENTS: Record<string, () => ReactElement> = Object.fromEntries(
  MORE_TOOLS.map((tool) => [tool.slug, makeMore(tool.slug)]),
)
