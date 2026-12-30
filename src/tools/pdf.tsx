import { useState, type ReactElement } from 'react'
import JSZip from 'jszip'
import { PDFDocument } from 'pdf-lib'
import { downloadBlob } from '../lib/download'
import { canvasToBlob } from '../lib/image'
import {
  extractPages,
  imagesToPdf,
  compressPdf,
  loadPdf,
  markdownToPdf,
  mergePdfs,
  numberPdfPages,
  renderPdfPages,
  rotatePdf,
  stampPdf,
  stripPdfMetadata,
  textToPdf,
} from '../lib/pdf'
import { FilePick, useStagedFile, useStagedFiles } from './kit'

function PdfFile({ onFile, file }: { onFile: (f: File | null) => void; file: File | null }) {
  return <FilePick accept="application/pdf" file={file} onFile={onFile} />
}

function MergeTool() {
  const [files, setFiles] = useStagedFiles((f) => f.type === 'application/pdf' || f.name.endsWith('.pdf'))
  return (
    <div className="stack">
      <FilePick
        accept="application/pdf"
        multiple
        files={files}
        onFiles={(picked) => setFiles((current) => [...current, ...picked])}
      />
      <button className="btn" onClick={async () => downloadBlob(await mergePdfs(files), 'merged.pdf')}>Merge</button>
    </div>
  )
}

function SplitTool() {
  const [file, setFile] = useStagedFile((f) => f.type === 'application/pdf' || f.name.endsWith('.pdf'))
  const [range, setRange] = useState('1-1')
  return (
    <div className="stack">
      <PdfFile file={file} onFile={setFile} />
      <input type="text" value={range} onChange={(e) => setRange(e.target.value)} placeholder="1-3 or all" />
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const doc = await loadPdf(file)
          if (range === 'all') {
            const zip = new JSZip()
            for (const i of doc.getPageIndices()) {
              zip.file(`page-${i + 1}.pdf`, await extractPages(file, [i]))
            }
            downloadBlob(await zip.generateAsync({ type: 'blob' }), 'pages.zip')
            return
          }
          const [a, b] = range.split('-').map((n) => Number(n) - 1)
          const indices = []
          for (let i = a; i <= (b ?? a); i++) indices.push(i)
          downloadBlob(await extractPages(file, indices), 'split.pdf')
        }}
      >
        Split
      </button>
    </div>
  )
}

function SimplePdf({ action }: { action: (file: File) => Promise<Blob> }) {
  const [file, setFile] = useStagedFile((f) => f.name.endsWith('.pdf') || f.type === 'application/pdf')
  return (
    <div className="stack">
      <PdfFile file={file} onFile={setFile} />
      <button className="btn" onClick={async () => file && downloadBlob(await action(file), 'bellykit.pdf')}>Run</button>
    </div>
  )
}

function PagesTool({ mode }: { mode: 'extract' | 'delete' | 'reorder' | 'reverse' }) {
  const [file, setFile] = useStagedFile((f) => f.name.endsWith('.pdf'))
  const [spec, setSpec] = useState('1,2')
  return (
    <div className="stack">
      <PdfFile file={file} onFile={setFile} />
      {mode !== 'reverse' && <input type="text" value={spec} onChange={(e) => setSpec(e.target.value)} />}
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const doc = await loadPdf(file)
          const all = doc.getPageIndices()
          let indices = spec.split(',').map((n) => Number(n.trim()) - 1).filter((n) => n >= 0)
          if (mode === 'delete') indices = all.filter((i) => !indices.includes(i))
          if (mode === 'reverse') indices = [...all].reverse()
          downloadBlob(await extractPages(file, indices), 'pages.pdf')
        }}
      >
        Apply
      </button>
    </div>
  )
}

function ImagesToPdf() {
  const [files, setFiles] = useStagedFiles((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name))
  return (
    <div className="stack">
      <FilePick
        accept="image/png,image/jpeg,image/webp"
        multiple
        files={files}
        onFiles={(picked) => setFiles((current) => [...current, ...picked])}
      />
      <button className="btn" onClick={async () => downloadBlob(await imagesToPdf(files), 'images.pdf')}>Make PDF</button>
    </div>
  )
}

function PdfToImages({ textOnly = false }: { textOnly?: boolean }) {
  const [file, setFile] = useStagedFile((f) => f.name.endsWith('.pdf'))
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <PdfFile file={file} onFile={setFile} />
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const pages = await renderPdfPages(file)
          if (textOnly) {
            setOut(pages.map((p, i) => `--- page ${i + 1} ---\n${p.text}`).join('\n\n'))
            return
          }
          const zip = new JSZip()
          for (const [i, page] of pages.entries()) zip.file(`page-${i + 1}.png`, await canvasToBlob(page.canvas))
          downloadBlob(await zip.generateAsync({ type: 'blob' }), 'pages.zip')
        }}
      >
        {textOnly ? 'Extract text' : 'Export images'}
      </button>
      {out && <pre className="out">{out}</pre>}
    </div>
  )
}

function TextPdf({ markdown = false }: { markdown?: boolean }) {
  const [text, setText] = useState(markdown ? '# Bellykit\n\nLocal PDF export.' : 'Hello from Bellykit')
  return (
    <div className="stack">
      <textarea value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn" onClick={async () => downloadBlob(markdown ? await markdownToPdf(text) : await textToPdf(text, 'Document'), 'document.pdf')}>Export PDF</button>
    </div>
  )
}

function InspectPdf() {
  const [file, setFile] = useStagedFile((f) => f.name.endsWith('.pdf'))
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <PdfFile file={file} onFile={setFile} />
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true })
          setOut(JSON.stringify({
            pages: doc.getPageCount(),
            title: doc.getTitle(),
            author: doc.getAuthor(),
            producer: doc.getProducer(),
            sizes: doc.getPages().map((p) => p.getSize()),
          }, null, 2))
        }}
      >
        Inspect
      </button>
      <pre className="out">{out}</pre>
    </div>
  )
}

function Viewer() {
  const [file, setFile] = useStagedFile((f) => f.name.endsWith('.pdf'))
  const [urls, setUrls] = useState<string[]>([])
  return (
    <div className="stack">
      <PdfFile file={file} onFile={setFile} />
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const pages = await renderPdfPages(file, 1.1)
          setUrls(pages.map((p) => p.canvas.toDataURL('image/png')))
        }}
      >
        Preview
      </button>
      {urls.map((url) => <img key={url} className="preview" src={url} alt="PDF page" />)}
    </div>
  )
}

function Watermark() {
  const [file, setFile] = useStagedFile((f) => f.name.endsWith('.pdf'))
  const [text, setText] = useState('CONFIDENTIAL')
  return (
    <div className="stack">
      <PdfFile file={file} onFile={setFile} />
      <input type="text" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn" onClick={async () => file && downloadBlob(await stampPdf(file, text), 'watermarked.pdf')}>Stamp</button>
    </div>
  )
}

export const PDF_COMPONENTS: Record<string, () => ReactElement> = {
  'pdf-merge': MergeTool,
  'pdf-split': SplitTool,
  'pdf-compress': () => <SimplePdf action={compressPdf} />,
  'pdf-rotate': () => <SimplePdf action={(file) => rotatePdf(file, 90)} />,
  'pdf-extract': () => <PagesTool mode="extract" />,
  'pdf-delete-pages': () => <PagesTool mode="delete" />,
  'pdf-reorder': () => <PagesTool mode="reorder" />,
  'pdf-reverse': () => <PagesTool mode="reverse" />,
  'images-to-pdf': ImagesToPdf,
  'pdf-to-images': () => <PdfToImages />,
  'pdf-to-text': () => <PdfToImages textOnly />,
  'pdf-watermark': Watermark,
  'pdf-page-numbers': () => <SimplePdf action={numberPdfPages} />,
  'text-to-pdf': () => <TextPdf />,
  'markdown-to-pdf': () => <TextPdf markdown />,
  'pdf-inspector': InspectPdf,
  'pdf-remove-metadata': () => <SimplePdf action={stripPdfMetadata} />,
  'pdf-viewer': Viewer,
}
