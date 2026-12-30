import { useEffect, useState, type ReactNode } from 'react'
import { copyText } from '../lib/download'
import { clearStagedFile, readStagedFile } from '../lib/storage'

export function useStagedFile(accept?: (file: File) => boolean) {
  const [file, setFile] = useState<File | null>(null)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('handoff') !== '1') return
    void readStagedFile().then(async (staged) => {
      if (!staged) return
      const next = new File([staged.blob], staged.name, { type: staged.type })
      if (!accept || accept(next)) setFile(next)
      await clearStagedFile()
    })
  }, [])
  return [file, setFile] as const
}

export function useStagedFiles(accept?: (file: File) => boolean) {
  const [files, setFiles] = useState<File[]>([])
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('handoff') !== '1') return
    void readStagedFile().then(async (staged) => {
      if (!staged) return
      const next = new File([staged.blob], staged.name, { type: staged.type })
      if (!accept || accept(next)) setFiles([next])
      await clearStagedFile()
    })
  }, [])
  return [files, setFiles] as const
}

export function FilePick({
  accept,
  multiple,
  file,
  files,
  onFile,
  onFiles,
}: {
  accept?: string
  multiple?: boolean
  file?: File | null
  files?: File[]
  onFile?: (file: File | null) => void
  onFiles?: (files: File[]) => void
}) {
  return (
    <div className="stack">
      <input
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          const list = [...(e.target.files ?? [])]
          if (multiple) onFiles?.(list)
          else onFile?.(list[0] ?? null)
        }}
      />
      {file && <div className="muted">{file.name}</div>}
      {files && files.length > 0 && <div className="muted">{files.length} files selected</div>}
    </div>
  )
}

export function CopyBtn({ text }: { text: string }) {
  const [ok, setOk] = useState(false)
  return (
    <button
      className="ghost"
      onClick={async () => {
        await copyText(text)
        setOk(true)
        setTimeout(() => setOk(false), 1200)
      }}
    >
      {ok ? 'Copied' : 'Copy'}
    </button>
  )
}

export function Output({ value }: { value: string }) {
  return (
    <div className="stack">
      <div className="row">
        <CopyBtn text={value} />
      </div>
      <pre className="out">{value || ' '}</pre>
    </div>
  )
}

export function TransformTool({
  placeholder,
  run,
  live = true,
}: {
  placeholder?: string
  run: (input: string) => string | Promise<string>
  live?: boolean
}) {
  const [input, setInput] = useState('')
  const [output, setOutput] = useState('')
  const [error, setError] = useState('')

  async function exec(value = input) {
    try {
      setError('')
      setOutput(await run(value))
    } catch (err) {
      setOutput('')
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div className="stack">
      <textarea
        value={input}
        placeholder={placeholder ?? 'Paste input'}
        onChange={(e) => {
          setInput(e.target.value)
          if (live) void exec(e.target.value)
        }}
      />
      {!live && <button className="btn" onClick={() => void exec()}>Run</button>}
      {error && <div className="error">{error}</div>}
      <Output value={output} />
    </div>
  )
}

export function DualTool({
  run,
  left = 'Left',
  right = 'Right',
}: {
  run: (a: string, b: string) => string
  left?: string
  right?: string
}) {
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [out, setOut] = useState('')
  const [error, setError] = useState('')
  return (
    <div className="stack">
      <div className="split">
        <textarea placeholder={left} value={a} onChange={(e) => setA(e.target.value)} />
        <textarea placeholder={right} value={b} onChange={(e) => setB(e.target.value)} />
      </div>
      <button className="btn" onClick={() => {
        try {
          setError('')
          setOut(run(a, b))
        } catch (err) {
          setOut('')
          setError(err instanceof Error ? err.message : 'Could not compare those inputs')
        }
      }}>Compare</button>
      {error && <div className="error">{error}</div>}
      <Output value={out} />
    </div>
  )
}

export function Fields({ children }: { children: ReactNode }) {
  return <div className="stack">{children}</div>
}

export function Num({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (n: number) => void
}) {
  return (
    <label className="field">
      {label}
      <input type="number" value={Number.isFinite(value) ? value : 0} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

export function Txt({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (n: string) => void
}) {
  return (
    <label className="field">
      {label}
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
