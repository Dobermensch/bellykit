import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { TOOL_MAP } from '../catalog'
import { KIND_TOOLS, detectFile } from '../lib/detect'
import { formatBytes } from '../lib/download'
import { markHandoff, stageFile } from '../lib/storage'

export function DropZone() {
  const [over, setOver] = useState(false)
  const [info, setInfo] = useState<{ name: string; label: string; size: number; tools: string[] } | null>(null)
  const [error, setError] = useState('')

  async function handleFile(file: File) {
    setError('')
    try {
      const detected = await detectFile(file)
      await stageFile({
        name: file.name,
        type: file.type,
        size: file.size,
        blob: file,
        detected: detected.kind,
      })
      markHandoff()
      const tools = KIND_TOOLS[detected.kind].filter((slug) => TOOL_MAP.has(slug))
      setInfo({ name: file.name, label: detected.label, size: file.size, tools })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that file')
    }
  }

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.kind === 'file')
      const file = item?.getAsFile()
      if (file) {
        e.preventDefault()
        void handleFile(file)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  return (
    <div
      className={`drop ${over ? 'over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const file = e.dataTransfer.files[0]
        if (file) void handleFile(file)
      }}
    >
      <h2>Drop a file here</h2>
      <p className="muted">Bellykit inspects the type on this device and suggests matching tools. You can also paste a screenshot with Ctrl+V.</p>
      <input
        type="file"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void handleFile(file)
        }}
      />
      {error && <p className="error">{error}</p>}
      {info && (
        <div className="stack" style={{ marginTop: 16, textAlign: 'left' }}>
          <strong>{info.name}</strong>
          <div className="muted">{info.label} · {formatBytes(info.size)}</div>
          <div className="quick">
            {info.tools.map((slug) => (
              <Link key={slug} className="chip" to={`/tools/${slug}?handoff=1`}>{TOOL_MAP.get(slug)?.name}</Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
