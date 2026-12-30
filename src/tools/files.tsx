import { useState, type ReactElement } from 'react'
import JSZip from 'jszip'
import { decryptBytes, encryptBytes } from '../lib/crypto'
import { detectFile } from '../lib/detect'
import { downloadBlob, formatBytes } from '../lib/download'
import { md5, sha } from '../lib/hash'
import { FilePick, useStagedFile } from './kit'

function ZipCreate() {
  const [files, setFiles] = useState<File[]>([])
  return (
    <div className="stack">
      <FilePick multiple files={files} onFiles={setFiles} />
      <button
        className="btn"
        onClick={async () => {
          const zip = new JSZip()
          files.forEach((f) => zip.file(f.name, f))
          downloadBlob(await zip.generateAsync({ type: 'blob' }), 'archive.zip')
        }}
      >
        Create ZIP
      </button>
    </div>
  )
}

function ZipExtract() {
  const [file, setFile] = useStagedFile((f) => f.name.endsWith('.zip') || f.type.includes('zip'))
  const [names, setNames] = useState<string[]>([])
  const [zip, setZip] = useState<JSZip | null>(null)
  return (
    <div className="stack">
      <FilePick accept=".zip,application/zip" file={file} onFile={async (f) => {
        setFile(f)
        if (!f) return
        const loaded = await JSZip.loadAsync(f)
        setZip(loaded)
        setNames(Object.keys(loaded.files))
      }} />
      <ul>{names.map((n) => <li key={n}>{n}</li>)}</ul>
      <button
        className="btn"
        onClick={async () => {
          if (!zip) return
          for (const name of names) {
            const entry = zip.files[name]
            if (entry.dir) continue
            downloadBlob(await entry.async('blob'), name.split('/').pop() || name)
          }
        }}
      >
        Download files
      </button>
    </div>
  )
}

function FileHash() {
  const [file, setFile] = useStagedFile()
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <FilePick file={file} onFile={setFile} />
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const buf = await file.arrayBuffer()
          const bytes = new Uint8Array(buf)
          setOut(`MD5 ${md5(bytes)}\nSHA-1 ${await sha('SHA-1', buf)}\nSHA-256 ${await sha('SHA-256', buf)}\nSHA-512 ${await sha('SHA-512', buf)}`)
        }}
      >
        Hash
      </button>
      <pre className="out">{out}</pre>
    </div>
  )
}

function HexViewer() {
  const [file, setFile] = useStagedFile()
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <FilePick file={file} onFile={setFile} />
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const bytes = new Uint8Array(await file.slice(0, 1024).arrayBuffer())
          const lines: string[] = []
          for (let i = 0; i < bytes.length; i += 16) {
            const slice = bytes.slice(i, i + 16)
            const hex = [...slice].map((b) => b.toString(16).padStart(2, '0')).join(' ')
            const ascii = [...slice].map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('')
            lines.push(`${i.toString(16).padStart(8, '0')}  ${hex.padEnd(48, ' ')}  ${ascii}`)
          }
          setOut(lines.join('\n'))
        }}
      >
        View
      </button>
      <pre className="out">{out}</pre>
    </div>
  )
}

function Inspector() {
  const [file, setFile] = useStagedFile()
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <FilePick file={file} onFile={setFile} />
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const detected = await detectFile(file)
          const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer())
          const hash = await sha('SHA-256', await file.arrayBuffer())
          setOut(JSON.stringify({ name: file.name, size: formatBytes(file.size), mime: file.type, detected, magic: [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' '), sha256: hash }, null, 2))
        }}
      >
        Inspect
      </button>
      <pre className="out">{out}</pre>
    </div>
  )
}

function EncryptFile({ decrypt = false }: { decrypt?: boolean }) {
  const [file, setFile] = useStagedFile()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  return (
    <div className="stack">
      <FilePick file={file} onFile={setFile} />
      <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Passphrase" />
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          try {
            setError('')
            const bytes = new Uint8Array(await file.arrayBuffer())
            if (decrypt) {
              const plain = await decryptBytes(bytes, password)
              downloadBlob(new Blob([plain.buffer.slice(plain.byteOffset, plain.byteOffset + plain.byteLength) as ArrayBuffer]), file.name.replace(/\.bkenc$/, '') || 'decrypted.bin')
            } else {
              const cipher = await encryptBytes(bytes, password)
              downloadBlob(new Blob([cipher.buffer.slice(cipher.byteOffset, cipher.byteOffset + cipher.byteLength) as ArrayBuffer]), `${file.name}.bkenc`)
            }
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed')
          }
        }}
      >
        {decrypt ? 'Decrypt' : 'Encrypt'}
      </button>
      {error && <div className="error">{error}</div>}
    </div>
  )
}

function Duplicates() {
  const [files, setFiles] = useState<File[]>([])
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <FilePick multiple files={files} onFiles={setFiles} />
      <button
        className="btn"
        onClick={async () => {
          const map = new Map<string, string[]>()
          for (const file of files) {
            const hash = await sha('SHA-256', await file.arrayBuffer())
            map.set(hash, [...(map.get(hash) ?? []), file.name])
          }
          setOut([...map.entries()].filter(([, names]) => names.length > 1).map(([h, names]) => `${h}\n  ${names.join(', ')}`).join('\n\n') || 'No duplicates')
        }}
      >
        Scan
      </button>
      <pre className="out">{out}</pre>
    </div>
  )
}

function BatchRename() {
  const [files, setFiles] = useState<File[]>([])
  const [prefix, setPrefix] = useState('file')
  return (
    <div className="stack">
      <FilePick multiple files={files} onFiles={setFiles} />
      <input type="text" value={prefix} onChange={(e) => setPrefix(e.target.value)} />
      <button
        className="btn"
        onClick={async () => {
          const zip = new JSZip()
          files.forEach((f, i) => {
            const ext = f.name.includes('.') ? f.name.slice(f.name.lastIndexOf('.')) : ''
            zip.file(`${prefix}-${String(i + 1).padStart(3, '0')}${ext}`, f)
          })
          downloadBlob(await zip.generateAsync({ type: 'blob' }), 'renamed.zip')
        }}
      >
        Rename ZIP
      </button>
    </div>
  )
}

function DxfViewer() {
  const [file, setFile] = useStagedFile((f) => f.name.toLowerCase().endsWith('.dxf'))
  const [info, setInfo] = useState('')
  return (
    <div className="stack">
      <FilePick accept=".dxf" file={file} onFile={setFile} />
      <canvas id="dxf" className="preview" width={800} height={500} />
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const text = await file.text()
          const canvas = document.getElementById('dxf') as HTMLCanvasElement
          const ctx = canvas.getContext('2d')!
          ctx.fillStyle = '#102426'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          ctx.strokeStyle = '#e07a3d'
          const lines = text.split(/\r?\n/)
          const ents: { type: string; pts: number[] }[] = []
          for (let i = 0; i < lines.length; i++) {
            const code = lines[i].trim()
            const val = lines[i + 1]?.trim()
            if (code === '0' && (val === 'LINE' || val === 'CIRCLE' || val === 'LWPOLYLINE')) ents.push({ type: val, pts: [] })
            if (ents.length && ['10', '20', '11', '21', '40'].includes(code)) ents.at(-1)!.pts.push(Number(val))
          }
          const xs = ents.flatMap((e) => e.pts.filter((_, i) => i % 2 === 0))
          const ys = ents.flatMap((e) => e.pts.filter((_, i) => i % 2 === 1))
          const minX = Math.min(...xs, 0)
          const maxX = Math.max(...xs, 1)
          const minY = Math.min(...ys, 0)
          const maxY = Math.max(...ys, 1)
          const sx = (canvas.width - 40) / (maxX - minX || 1)
          const sy = (canvas.height - 40) / (maxY - minY || 1)
          const s = Math.min(sx, sy)
          const X = (x: number) => 20 + (x - minX) * s
          const Y = (y: number) => canvas.height - 20 - (y - minY) * s
          ents.forEach((e) => {
            ctx.beginPath()
            if (e.type === 'LINE' && e.pts.length >= 4) {
              ctx.moveTo(X(e.pts[0]), Y(e.pts[1]))
              ctx.lineTo(X(e.pts[2]), Y(e.pts[3]))
            } else if (e.type === 'CIRCLE' && e.pts.length >= 3) {
              ctx.arc(X(e.pts[0]), Y(e.pts[1]), e.pts[2] * s, 0, Math.PI * 2)
            } else if (e.type === 'LWPOLYLINE') {
              e.pts.forEach((v, i) => {
                if (i % 2) return
                const x = X(v)
                const y = Y(e.pts[i + 1] ?? 0)
                if (i === 0) ctx.moveTo(x, y)
                else ctx.lineTo(x, y)
              })
            }
            ctx.stroke()
          })
          setInfo(`${ents.length} entities`)
        }}
      >
        Render
      </button>
      <div className="muted">{info}</div>
    </div>
  )
}

export const FILE_COMPONENTS: Record<string, () => ReactElement> = {
  'zip-create': ZipCreate,
  'zip-extract': ZipExtract,
  'file-hash': FileHash,
  'hex-viewer': HexViewer,
  'file-inspector': Inspector,
  'encrypt-file': () => <EncryptFile />,
  'decrypt-file': () => <EncryptFile decrypt />,
  'duplicate-files': Duplicates,
  'batch-rename': BatchRename,
  'dxf-viewer': DxfViewer,
}
