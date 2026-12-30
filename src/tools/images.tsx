import { useEffect, useRef, useState, type ReactElement } from 'react'
import JSZip from 'jszip'
import { canvasToBlob, drawToCanvas, extForFormat, loadImage, mimeForFormat, processPixels } from '../lib/image'
import { downloadBlob, formatBytes, readFileAsDataURL } from '../lib/download'
import { FilePick, useStagedFile } from './kit'

async function fileToImage(file: File) {
  return loadImage(file)
}

function ImageTool({
  accept = 'image/*',
  run,
}: {
  accept?: string
  run: (img: HTMLImageElement, file: File, canvas: HTMLCanvasElement) => Promise<void> | void
}) {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('image/') || f.name.endsWith('.svg'))
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  const canvasRef = useRef<HTMLCanvasElement>(null)

  async function process(next = file) {
    if (!next) return
    try {
      setError('')
      const img = await fileToImage(next)
      const canvas = canvasRef.current ?? document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      canvas.getContext('2d')!.drawImage(img, 0, 0)
      await run(img, next, canvas)
      setPreview(canvas.toDataURL('image/png'))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed')
    }
  }

  useEffect(() => {
    if (file) void process(file)
  }, [file])

  return (
    <div className="stack">
      <FilePick accept={accept} file={file} onFile={setFile} />
      <canvas ref={canvasRef} className="preview" />
      {preview && <img className="preview" src={preview} alt="Result" />}
      {error && <div className="error">{error}</div>}
      <button
        className="btn"
        onClick={async () => {
          const canvas = canvasRef.current
          if (!canvas) return
          downloadBlob(await canvasToBlob(canvas), 'bellykit.png')
        }}
      >
        Download PNG
      </button>
    </div>
  )
}

function CompressTool() {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('image/'))
  const [quality, setQuality] = useState(0.7)
  const [format, setFormat] = useState('jpeg')
  const [info, setInfo] = useState('')
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <label className="field">Quality {quality}
        <input type="range" min={0.1} max={1} step={0.05} value={quality} onChange={(e) => setQuality(Number(e.target.value))} />
      </label>
      <select value={format} onChange={(e) => setFormat(e.target.value)}>
        <option value="jpeg">JPEG</option>
        <option value="webp">WebP</option>
        <option value="png">PNG</option>
      </select>
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const img = await loadImage(file)
          const canvas = drawToCanvas(img, img.naturalWidth, img.naturalHeight)
          const blob = await canvasToBlob(canvas, mimeForFormat(format), quality)
          setInfo(`${formatBytes(file.size)} → ${formatBytes(blob.size)}`)
          downloadBlob(blob, `compressed.${extForFormat(format)}`)
        }}
      >
        Compress
      </button>
      <div className="muted">{info}</div>
    </div>
  )
}

function ResizeTool() {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('image/'))
  const [w, setW] = useState(800)
  const [h, setH] = useState(600)
  const [lock, setLock] = useState(true)
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <div className="row">
        <input type="number" value={w} onChange={(e) => setW(Number(e.target.value))} />
        <input type="number" value={h} onChange={(e) => setH(Number(e.target.value))} />
        <label><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} /> lock ratio</label>
      </div>
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const img = await loadImage(file)
          const height = lock ? Math.round((w / img.naturalWidth) * img.naturalHeight) : h
          const canvas = drawToCanvas(img, w, height)
          downloadBlob(await canvasToBlob(canvas), 'resized.png')
        }}
      >
        Resize
      </button>
    </div>
  )
}

function ConvertTool({ from, to }: { from?: string; to: string }) {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('image/') || f.name.endsWith('.svg'))
  return (
    <div className="stack">
      <FilePick accept={from ?? 'image/*'} file={file} onFile={setFile} />
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const img = await loadImage(file)
          const canvas = drawToCanvas(img, img.naturalWidth, img.naturalHeight)
          if (to === 'jpeg') {
            const ctx = canvas.getContext('2d')!
            ctx.globalCompositeOperation = 'destination-over'
            ctx.fillStyle = '#ffffff'
            ctx.fillRect(0, 0, canvas.width, canvas.height)
          }
          downloadBlob(await canvasToBlob(canvas, mimeForFormat(to), 0.92), `converted.${extForFormat(to)}`)
        }}
      >
        Convert to {to.toUpperCase()}
      </button>
    </div>
  )
}

function CropTool() {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('image/'))
  const [x, setX] = useState(0)
  const [y, setY] = useState(0)
  const [w, setW] = useState(200)
  const [h, setH] = useState(200)
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <div className="row">
        <input type="number" value={x} onChange={(e) => setX(Number(e.target.value))} />
        <input type="number" value={y} onChange={(e) => setY(Number(e.target.value))} />
        <input type="number" value={w} onChange={(e) => setW(Number(e.target.value))} />
        <input type="number" value={h} onChange={(e) => setH(Number(e.target.value))} />
      </div>
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const img = await loadImage(file)
          const canvas = document.createElement('canvas')
          canvas.width = w
          canvas.height = h
          canvas.getContext('2d')!.drawImage(img, x, y, w, h, 0, 0, w, h)
          downloadBlob(await canvasToBlob(canvas), 'cropped.png')
        }}
      >
        Crop
      </button>
    </div>
  )
}

function FilterTool({ kind }: { kind: string }) {
  return (
    <ImageTool
      run={(img, _file, canvas) => {
        if (kind === 'grayscale') {
          const next = processPixels(img, (data) => {
            for (let i = 0; i < data.length; i += 4) {
              const g = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
              data[i] = data[i + 1] = data[i + 2] = g
            }
          })
          canvas.width = next.width
          canvas.height = next.height
          canvas.getContext('2d')!.drawImage(next, 0, 0)
        } else if (kind === 'invert') {
          const next = processPixels(img, (data) => {
            for (let i = 0; i < data.length; i += 4) {
              data[i] = 255 - data[i]
              data[i + 1] = 255 - data[i + 1]
              data[i + 2] = 255 - data[i + 2]
            }
          })
          canvas.getContext('2d')!.drawImage(next, 0, 0)
        } else if (kind === 'sepia') {
          const next = processPixels(img, (data) => {
            for (let i = 0; i < data.length; i += 4) {
              const r = data[i], g = data[i + 1], b = data[i + 2]
              data[i] = Math.min(255, r * 0.393 + g * 0.769 + b * 0.189)
              data[i + 1] = Math.min(255, r * 0.349 + g * 0.686 + b * 0.168)
              data[i + 2] = Math.min(255, r * 0.272 + g * 0.534 + b * 0.131)
            }
          })
          canvas.getContext('2d')!.drawImage(next, 0, 0)
        } else if (kind === 'pixelate') {
          const ctx = canvas.getContext('2d')!
          const size = 12
          ctx.imageSmoothingEnabled = false
          const small = drawToCanvas(img, Math.max(1, img.naturalWidth / size), Math.max(1, img.naturalHeight / size))
          ctx.drawImage(small, 0, 0, canvas.width, canvas.height)
        } else if (kind === 'blur') {
          const ctx = canvas.getContext('2d')!
          ctx.filter = 'blur(4px)'
          ctx.drawImage(img, 0, 0)
        } else if (kind === 'flip-h') {
          const ctx = canvas.getContext('2d')!
          ctx.translate(canvas.width, 0)
          ctx.scale(-1, 1)
          ctx.drawImage(img, 0, 0)
        } else if (kind === 'rotate') {
          canvas.width = img.naturalHeight
          canvas.height = img.naturalWidth
          const ctx = canvas.getContext('2d')!
          ctx.translate(canvas.width, 0)
          ctx.rotate(Math.PI / 2)
          ctx.drawImage(img, 0, 0)
        } else if (kind === 'white') {
          const next = processPixels(img, (data) => {
            for (let i = 0; i < data.length; i += 4) {
              if (data[i] > 240 && data[i + 1] > 240 && data[i + 2] > 240) data[i + 3] = 0
            }
          })
          canvas.getContext('2d')!.drawImage(next, 0, 0)
        } else if (kind === 'circle') {
          const size = Math.min(img.naturalWidth, img.naturalHeight)
          canvas.width = size
          canvas.height = size
          const ctx = canvas.getContext('2d')!
          ctx.beginPath()
          ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2)
          ctx.closePath()
          ctx.clip()
          ctx.drawImage(img, (img.naturalWidth - size) / 2, (img.naturalHeight - size) / 2, size, size, 0, 0, size, size)
        } else if (kind === 'round') {
          const ctx = canvas.getContext('2d')!
          const r = 32
          ctx.clearRect(0, 0, canvas.width, canvas.height)
          ctx.beginPath()
          ctx.roundRect(0, 0, canvas.width, canvas.height, r)
          ctx.clip()
          ctx.drawImage(img, 0, 0)
        }
      }}
    />
  )
}

function PhotoEditor() {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('image/'))
  const [bright, setBright] = useState(100)
  const [contrast, setContrast] = useState(100)
  const [sat, setSat] = useState(100)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!file || !canvasRef.current) return
    void loadImage(file).then((img) => {
      const canvas = canvasRef.current!
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')!
      ctx.filter = `brightness(${bright}%) contrast(${contrast}%) saturate(${sat}%)`
      ctx.drawImage(img, 0, 0)
    })
  }, [file, bright, contrast, sat])
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <label>Brightness <input type="range" min={20} max={200} value={bright} onChange={(e) => setBright(Number(e.target.value))} /></label>
      <label>Contrast <input type="range" min={20} max={200} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} /></label>
      <label>Saturation <input type="range" min={0} max={200} value={sat} onChange={(e) => setSat(Number(e.target.value))} /></label>
      <canvas ref={canvasRef} className="preview" />
      <button className="btn" onClick={async () => canvasRef.current && downloadBlob(await canvasToBlob(canvasRef.current), 'edited.png')}>Download</button>
    </div>
  )
}

function WatermarkTool({ meme = false }: { meme?: boolean }) {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('image/'))
  const [top, setTop] = useState(meme ? 'WHEN THE BUILD' : 'BELLYKIT')
  const [bottom, setBottom] = useState(meme ? 'FINALLY PASSES' : '')
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <input type="text" value={top} onChange={(e) => setTop(e.target.value)} />
      {meme && <input type="text" value={bottom} onChange={(e) => setBottom(e.target.value)} />}
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const img = await loadImage(file)
          const canvas = drawToCanvas(img, img.naturalWidth, img.naturalHeight)
          const ctx = canvas.getContext('2d')!
          ctx.fillStyle = 'white'
          ctx.strokeStyle = 'black'
          ctx.lineWidth = 4
          ctx.font = `bold ${Math.max(24, canvas.width / 12)}px Outfit, sans-serif`
          ctx.textAlign = 'center'
          ctx.strokeText(top, canvas.width / 2, 48)
          ctx.fillText(top, canvas.width / 2, 48)
          if (bottom) {
            ctx.strokeText(bottom, canvas.width / 2, canvas.height - 24)
            ctx.fillText(bottom, canvas.width / 2, canvas.height - 24)
          }
          downloadBlob(await canvasToBlob(canvas), meme ? 'meme.png' : 'watermark.png')
        }}
      >
        Export
      </button>
    </div>
  )
}

function DimensionsTool() {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('image/'))
  const [info, setInfo] = useState('')
  useEffect(() => {
    if (!file) return
    void loadImage(file).then((img) => {
      setInfo(`${img.naturalWidth} × ${img.naturalHeight}\nratio ${(img.naturalWidth / img.naturalHeight).toFixed(3)}\n${file.type}\n${formatBytes(file.size)}`)
    })
  }, [file])
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <pre className="out">{info}</pre>
    </div>
  )
}

function Base64Image() {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('image/'))
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <button className="btn" onClick={async () => file && setOut(await readFileAsDataURL(file))}>Encode</button>
      <pre className="out">{out}</pre>
    </div>
  )
}

function ColorExtractor() {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('image/'))
  const [color, setColor] = useState('')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!file || !canvasRef.current) return
    void loadImage(file).then((img) => {
      const canvas = canvasRef.current!
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      canvas.getContext('2d')!.drawImage(img, 0, 0)
    })
  }, [file])
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <canvas
        ref={canvasRef}
        className="preview"
        onClick={(e) => {
          const canvas = canvasRef.current!
          const rect = canvas.getBoundingClientRect()
          const x = Math.floor(((e.clientX - rect.left) / rect.width) * canvas.width)
          const y = Math.floor(((e.clientY - rect.top) / rect.height) * canvas.height)
          const [r, g, b] = canvas.getContext('2d')!.getImageData(x, y, 1, 1).data
          setColor(`#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')} rgb(${r}, ${g}, ${b})`)
        }}
      />
      <div className="out">{color || 'Click the image'}</div>
    </div>
  )
}

function Placeholder() {
  const [w, setW] = useState(800)
  const [h, setH] = useState(400)
  const [label, setLabel] = useState('Bellykit')
  const [bg, setBg] = useState('#0f3d3e')
  return (
    <div className="stack">
      <div className="row">
        <input type="number" value={w} onChange={(e) => setW(Number(e.target.value))} />
        <input type="number" value={h} onChange={(e) => setH(Number(e.target.value))} />
        <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} />
        <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} />
      </div>
      <button
        className="btn"
        onClick={async () => {
          const canvas = document.createElement('canvas')
          canvas.width = w
          canvas.height = h
          const ctx = canvas.getContext('2d')!
          ctx.fillStyle = bg
          ctx.fillRect(0, 0, w, h)
          ctx.fillStyle = 'white'
          ctx.font = '32px Outfit, sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText(`${label} ${w}×${h}`, w / 2, h / 2)
          downloadBlob(await canvasToBlob(canvas), 'placeholder.png')
        }}
      >
        Download
      </button>
    </div>
  )
}

function FaviconTool() {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('image/'))
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const img = await loadImage(file)
          const zip = new JSZip()
          for (const size of [16, 32, 48, 180]) {
            const canvas = drawToCanvas(img, size, size)
            zip.file(`favicon-${size}.png`, await canvasToBlob(canvas))
          }
          downloadBlob(await zip.generateAsync({ type: 'blob' }), 'favicons.zip')
        }}
      >
        Export ZIP
      </button>
    </div>
  )
}

function CombineTool() {
  const [files, setFiles] = useState<File[]>([])
  return (
    <div className="stack">
      <FilePick accept="image/*" multiple files={files} onFiles={setFiles} />
      <button
        className="btn"
        onClick={async () => {
          const imgs = await Promise.all(files.map(loadImage))
          const height = Math.max(...imgs.map((i) => i.naturalHeight))
          const width = imgs.reduce((s, i) => s + i.naturalWidth, 0)
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          const ctx = canvas.getContext('2d')!
          let x = 0
          imgs.forEach((img) => {
            ctx.drawImage(img, x, 0)
            x += img.naturalWidth
          })
          downloadBlob(await canvasToBlob(canvas), 'combined.png')
        }}
      >
        Combine
      </button>
    </div>
  )
}

function BatchTool({ mode }: { mode: 'resize' | 'convert' }) {
  const [files, setFiles] = useState<File[]>([])
  const [w, setW] = useState(800)
  const [upscale, setUpscale] = useState(false)
  return (
    <div className="stack">
      <FilePick accept="image/*" multiple files={files} onFiles={setFiles} />
      {mode === 'resize' && <input type="number" value={w} onChange={(e) => setW(Number(e.target.value))} />}
      {mode === 'resize' && (
        <label>
          <input type="checkbox" checked={upscale} onChange={(e) => setUpscale(e.target.checked)} /> Allow upscaling
        </label>
      )}
      <button
        className="btn"
        onClick={async () => {
          const zip = new JSZip()
          for (const file of files) {
            const img = await loadImage(file)
            const targetW = mode === 'resize' ? (upscale ? w : Math.min(w, img.naturalWidth)) : img.naturalWidth
            const height = Math.round((targetW / img.naturalWidth) * img.naturalHeight)
            const canvas = mode === 'resize' ? drawToCanvas(img, targetW, height) : drawToCanvas(img, img.naturalWidth, img.naturalHeight)
            const blob = await canvasToBlob(canvas, mode === 'convert' ? 'image/webp' : 'image/png', 0.85)
            zip.file(file.name.replace(/\.\w+$/, mode === 'convert' ? '.webp' : '.png'), blob)
          }
          downloadBlob(await zip.generateAsync({ type: 'blob' }), 'batch.zip')
        }}
      >
        Process ZIP
      </button>
    </div>
  )
}

function AsciiTool() {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('image/'))
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <FilePick accept="image/*" file={file} onFile={setFile} />
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const img = await loadImage(file)
          const w = 80
          const h = Math.round((img.naturalHeight / img.naturalWidth) * w * 0.5)
          const canvas = drawToCanvas(img, w, h)
          const data = canvas.getContext('2d')!.getImageData(0, 0, w, h).data
          const chars = ' .:-=+*#%@'
          let text = ''
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const i = (y * w + x) * 4
              const g = (data[i] + data[i + 1] + data[i + 2]) / 3
              text += chars[Math.floor((g / 255) * (chars.length - 1))]
            }
            text += '\n'
          }
          setOut(text)
        }}
      >
        Convert
      </button>
      <pre className="out">{out}</pre>
    </div>
  )
}

function SvgToPng() {
  const [file, setFile] = useStagedFile((f) => f.name.endsWith('.svg') || f.type.includes('svg'))
  const [markup, setMarkup] = useState('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><rect width="200" height="80" fill="#0f3d3e"/><text x="20" y="48" fill="white">Bellykit</text></svg>')
  return (
    <div className="stack">
      <FilePick accept=".svg,image/svg+xml" file={file} onFile={async (f) => {
        setFile(f)
        if (f) setMarkup(await f.text())
      }} />
      <textarea value={markup} onChange={(e) => setMarkup(e.target.value)} />
      <button
        className="btn"
        onClick={async () => {
          const blob = new Blob([markup], { type: 'image/svg+xml' })
          const img = await loadImage(blob)
          const canvas = drawToCanvas(img, img.naturalWidth || 512, img.naturalHeight || 512)
          downloadBlob(await canvasToBlob(canvas), 'svg.png')
        }}
      >
        Export PNG
      </button>
    </div>
  )
}

export const IMAGE_COMPONENTS: Record<string, () => ReactElement> = {
  'image-compress': CompressTool,
  'image-resize': ResizeTool,
  'image-convert': () => <ConvertTool to="webp" />,
  'image-crop': CropTool,
  'image-rotate': () => <FilterTool kind="rotate" />,
  'image-flip': () => <FilterTool kind="flip-h" />,
  'photo-editor': PhotoEditor,
  grayscale: () => <FilterTool kind="grayscale" />,
  'invert-image': () => <FilterTool kind="invert" />,
  sepia: () => <FilterTool kind="sepia" />,
  'blur-image': () => <FilterTool kind="blur" />,
  pixelate: () => <FilterTool kind="pixelate" />,
  'image-watermark': () => <WatermarkTool />,
  'meme-generator': () => <WatermarkTool meme />,
  'circle-crop': () => <FilterTool kind="circle" />,
  'rounded-corners': () => <FilterTool kind="round" />,
  'color-extractor': ColorExtractor,
  'image-dimensions': DimensionsTool,
  'image-to-base64': Base64Image,
  'svg-to-png': SvgToPng,
  'jpg-to-png': () => <ConvertTool from="image/jpeg" to="png" />,
  'png-to-jpg': () => <ConvertTool from="image/png" to="jpeg" />,
  'jpg-to-webp': () => <ConvertTool from="image/jpeg" to="webp" />,
  'png-to-webp': () => <ConvertTool from="image/png" to="webp" />,
  'webp-to-jpg': () => <ConvertTool from="image/webp" to="jpeg" />,
  'webp-to-png': () => <ConvertTool from="image/webp" to="png" />,
  'placeholder-image': Placeholder,
  'favicon-generator': FaviconTool,
  'image-combine': CombineTool,
  'batch-resize': () => <BatchTool mode="resize" />,
  'batch-convert': () => <BatchTool mode="convert" />,
  'remove-white-background': () => <FilterTool kind="white" />,
  'image-to-ascii': AsciiTool,
  'exif-remover': () => <ConvertTool to="png" />,
  'profile-picture': () => <FilterTool kind="circle" />,
}
