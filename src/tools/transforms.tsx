import { useMemo, useState, type ReactElement } from 'react'
import { dump, load } from 'js-yaml'
import { marked } from 'marked'
import {
  bumpSemver,
  camelCase,
  cleanUrl,
  convertBase,
  csvToJson,
  csvToSql,
  decodeHtml,
  decodeJwt,
  describeCron,
  encodeHtml,
  extractEmails,
  extractHashtags,
  extractUrls,
  fancyMap,
  flattenJson,
  formatCss,
  formatHtml,
  formatJson,
  formatSql,
  formatXml,
  fromBase32,
  fromBase64Utf8,
  fromMorse,
  hexToText,
  htmlToMarkdown,
  jsonDiff,
  jsonPath,
  jsonToCsv,
  jsonToSql,
  jsonToTypescript,
  kebabCase,
  lorem,
  lineDiff,
  minifyJson,
  optimizeSvg,
  parseGithubUrl,
  parseUrl,
  redactText,
  rot13,
  slugify,
  snakeCase,
  sortKeys,
  sortLines,
  splitThread,
  stats,
  stripHtml,
  textToHex,
  timestampInfo,
  toBase32,
  toBase64Utf8,
  toMorse,
  toSentenceCase,
  toTitleCase,
  tsvCsv,
  unicodeInspect,
  uniqueLines,
  upsideDown,
  validateJson,
  wordStats,
} from '../lib/logic'
import { md5, sha } from '../lib/hash'
import { DualTool, Output, TransformTool } from './kit'

function WordCounter() {
  const [text, setText] = useState('')
  const s = wordStats(text)
  return (
    <div className="stack">
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste text" />
      <div className="out">{`Words: ${s.words}\nCharacters: ${s.chars}\nCharacters (no spaces): ${s.charsNoSpace}\nSentences: ${s.sentences}\nParagraphs: ${s.paragraphs}\nReading time: ${s.minutes.toFixed(1)} min`}</div>
    </div>
  )
}

function CaseConverter() {
  const [text, setText] = useState('Hello Bellykit Tools')
  return (
    <div className="stack">
      <textarea value={text} onChange={(e) => setText(e.target.value)} />
      <Output value={`UPPER: ${text.toUpperCase()}\nlower: ${text.toLowerCase()}\nTitle: ${toTitleCase(text)}\nSentence: ${toSentenceCase(text)}`} />
    </div>
  )
}

function JwtDecoder() {
  return (
    <TransformTool
      placeholder="Paste a JWT"
      run={(input) => {
        const decoded = decodeJwt(input)
        return JSON.stringify(decoded, null, 2)
      }}
    />
  )
}

function HashGenerator() {
  const [text, setText] = useState('bellykit')
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <textarea value={text} onChange={(e) => setText(e.target.value)} />
      <button
        className="btn"
        onClick={async () => {
          const bytes = new TextEncoder().encode(text)
          const [sha1, sha256, sha512] = await Promise.all([
            sha('SHA-1', bytes),
            sha('SHA-256', bytes),
            sha('SHA-512', bytes),
          ])
          setOut(`MD5: ${md5(bytes)}\nSHA-1: ${sha1}\nSHA-256: ${sha256}\nSHA-512: ${sha512}`)
        }}
      >
        Hash
      </button>
      <Output value={out} />
    </div>
  )
}

function UuidGen() {
  const [n, setN] = useState(5)
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <input type="number" value={n} onChange={(e) => setN(Number(e.target.value))} />
      <button className="btn" onClick={() => setOut(Array.from({ length: n }, () => crypto.randomUUID()).join('\n'))}>Generate</button>
      <Output value={out} />
    </div>
  )
}

function RegexTester() {
  const [pattern, setPattern] = useState('\\w+')
  const [flags, setFlags] = useState('g')
  const [text, setText] = useState('Bellykit tools 123')
  const result = useMemo(() => {
    try {
      const re = new RegExp(pattern, flags)
      return [...text.matchAll(re)].map((m) => `${m[0]} @ ${m.index} groups=${JSON.stringify(m.slice(1))}`).join('\n') || 'No matches'
    } catch (err) {
      return err instanceof Error ? err.message : 'Invalid regex'
    }
  }, [pattern, flags, text])
  return (
    <div className="stack">
      <div className="row">
        <input type="text" value={pattern} onChange={(e) => setPattern(e.target.value)} />
        <input type="text" value={flags} onChange={(e) => setFlags(e.target.value)} />
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} />
      <Output value={result} />
    </div>
  )
}

function JsonStudio() {
  const [input, setInput] = useState('{"hello":"bellykit","n":1}')
  const [out, setOut] = useState('')
  const [error, setError] = useState('')
  const show = (fn: () => string) => {
    try {
      setError('')
      setOut(fn())
    } catch (err) {
      setOut('')
      setError(err instanceof Error ? err.message : 'Invalid JSON')
    }
  }
  return (
    <div className="stack">
      <textarea value={input} onChange={(e) => setInput(e.target.value)} />
      <div className="row">
        <button className="btn" onClick={() => show(() => formatJson(input))}>Format</button>
        <button className="ghost" onClick={() => show(() => minifyJson(input))}>Minify</button>
        <button className="ghost" onClick={() => show(() => jsonToCsv(input))}>CSV</button>
        <button className="ghost" onClick={() => show(() => dump(JSON.parse(input)))}>YAML</button>
      </div>
      {error && <div className="error">{error}</div>}
      <Output value={out} />
    </div>
  )
}

function CsvStudio() {
  const [input, setInput] = useState('name,role\nAda,engineer\nLin,designer')
  const rows = useMemo(() => {
    try {
      return csvToJson(input)
    } catch {
      return 'Invalid CSV'
    }
  }, [input])
  return (
    <div className="stack">
      <textarea value={input} onChange={(e) => setInput(e.target.value)} />
      <Output value={rows} />
    </div>
  )
}

function StatsCalc() {
  const [input, setInput] = useState('1 2 3 4 5')
  const out = useMemo(() => {
    try {
      return JSON.stringify(stats(input.split(/[\s,]+/).filter(Boolean).map(Number)), null, 2)
    } catch (err) {
      return err instanceof Error ? err.message : 'Error'
    }
  }, [input])
  return (
    <div className="stack">
      <textarea value={input} onChange={(e) => setInput(e.target.value)} />
      <Output value={out} />
    </div>
  )
}

function MarkdownPreview() {
  const [input, setInput] = useState('# Bellykit\n\nPrivate **browser** tools.')
  const html = useMemo(() => marked.parse(input, { async: false }) as string, [input])
  return (
    <div className="split">
      <textarea value={input} onChange={(e) => setInput(e.target.value)} />
      <div className="panel" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  )
}

function HttpClient() {
  const [url, setUrl] = useState('https://httpbin.org/get')
  const [method, setMethod] = useState('GET')
  const [body, setBody] = useState('')
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <div className="row">
        <select value={method} onChange={(e) => setMethod(e.target.value)}>
          {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => <option key={m}>{m}</option>)}
        </select>
        <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} />
      </div>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Body" />
      <button
        className="btn"
        onClick={async () => {
          try {
            const res = await fetch(url, { method, body: method === 'GET' || method === 'DELETE' ? undefined : body })
            const text = await res.text()
            setOut(`${res.status} ${res.statusText}\n\n${text}`)
          } catch (err) {
            setOut(err instanceof Error ? err.message : 'Request failed (often CORS)')
          }
        }}
      >
        Send
      </button>
      <Output value={out} />
    </div>
  )
}

function JsPlayground() {
  const [code, setCode] = useState('console.log("hello from Bellykit")')
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <textarea value={code} onChange={(e) => setCode(e.target.value)} />
      <button
        className="btn"
        onClick={() => {
          const logs: string[] = []
          const fake = { log: (...a: unknown[]) => logs.push(a.map(String).join(' ')), error: (...a: unknown[]) => logs.push(a.map(String).join(' ')) }
          try {
            const result = new Function('console', code)(fake)
            if (result !== undefined) logs.push(String(result))
            setOut(logs.join('\n'))
          } catch (err) {
            setOut(err instanceof Error ? err.message : String(err))
          }
        }}
      >
        Run
      </button>
      <Output value={out} />
    </div>
  )
}

function HtmlPlayground() {
  const [html, setHtml] = useState('<h1>Bellykit</h1><p>Live preview</p>')
  const [css, setCss] = useState('body{font-family:sans-serif;background:#e7f1ef}')
  return (
    <div className="split">
      <div className="stack">
        <textarea value={html} onChange={(e) => setHtml(e.target.value)} />
        <textarea value={css} onChange={(e) => setCss(e.target.value)} />
      </div>
      <iframe title="preview" className="preview" style={{ width: '100%', minHeight: 280 }} srcDoc={`<style>${css}</style>${html}`} />
    </div>
  )
}

function RegexLibrary() {
  const items = [
    ['Email', String.raw`^[^\s@]+@[^\s@]+\.[^\s@]+$`],
    ['URL', String.raw`https?:\/\/[^\s]+`],
    ['IPv4', String.raw`\b(?:\d{1,3}\.){3}\d{1,3}\b`],
    ['UUID', String.raw`[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}`],
    ['ISO date', String.raw`\d{4}-\d{2}-\d{2}`],
  ]
  return <Output value={items.map(([n, p]) => `${n}: ${p}`).join('\n')} />
}

function AsciiTable() {
  return <Output value={Array.from({ length: 128 }, (_, i) => `${i}\t0x${i.toString(16)}\t${i >= 32 ? String.fromCharCode(i) : ''}`).join('\n')} />
}

function BrowserInfo() {
  return (
    <Output
      value={JSON.stringify(
        {
          userAgent: navigator.userAgent,
          language: navigator.language,
          online: navigator.onLine,
          viewport: `${window.innerWidth}x${window.innerHeight}`,
          dpr: window.devicePixelRatio,
        },
        null,
        2,
      )}
    />
  )
}

function MockData() {
  const [n, setN] = useState(5)
  const [out, setOut] = useState('')
  const names = ['Ada', 'Lin', 'Omar', 'Priya', 'Jonah', 'Mei']
  return (
    <div className="stack">
      <input type="number" value={n} onChange={(e) => setN(Number(e.target.value))} />
      <button
        className="btn"
        onClick={() => {
          const rows = Array.from({ length: n }, (_, i) => ({
            id: crypto.randomUUID(),
            name: names[i % names.length],
            email: `${names[i % names.length].toLowerCase()}${i}@example.com`,
          }))
          setOut(JSON.stringify(rows, null, 2))
        }}
      >
        Generate
      </button>
      <Output value={out} />
    </div>
  )
}

function SemverTool() {
  const [v, setV] = useState('1.4.2')
  return (
    <div className="stack">
      <input type="text" value={v} onChange={(e) => setV(e.target.value)} />
      <Output value={`major ${bumpSemver(v, 'major')}\nminor ${bumpSemver(v, 'minor')}\npatch ${bumpSemver(v, 'patch')}`} />
    </div>
  )
}

function Gitignore() {
  const [node, setNode] = useState(true)
  const [py, setPy] = useState(false)
  const text = [node ? 'node_modules\ndist\n.env' : '', py ? '__pycache__/\n.venv/\n*.pyc' : ''].filter(Boolean).join('\n')
  return (
    <div className="stack">
      <label><input type="checkbox" checked={node} onChange={(e) => setNode(e.target.checked)} /> Node</label>
      <label><input type="checkbox" checked={py} onChange={(e) => setPy(e.target.checked)} /> Python</label>
      <Output value={text} />
    </div>
  )
}

function ChmodTool() {
  const [flags, setFlags] = useState([true, true, true, true, false, true, true, false, true])
  const labels = ['ur', 'uw', 'ux', 'gr', 'gw', 'gx', 'or', 'ow', 'ox']
  const oct = [0, 1, 2].map((i) => (flags[i * 3] ? 4 : 0) + (flags[i * 3 + 1] ? 2 : 0) + (flags[i * 3 + 2] ? 1 : 0)).join('')
  return (
    <div className="stack">
      <div className="row">
        {labels.map((l, i) => (
          <label key={l}><input type="checkbox" checked={flags[i]} onChange={(e) => setFlags(flags.map((f, idx) => (idx === i ? e.target.checked : f)))} /> {l}</label>
        ))}
      </div>
      <Output value={oct} />
    </div>
  )
}

function CurlGen() {
  const [url, setUrl] = useState('https://api.example.com/items')
  const [method, setMethod] = useState('GET')
  const [body, setBody] = useState('')
  const cmd = `curl -X ${method} '${url}'${body ? ` -H 'Content-Type: application/json' -d '${body}'` : ''}`
  return (
    <div className="stack">
      <input type="text" value={method} onChange={(e) => setMethod(e.target.value)} />
      <input type="text" value={url} onChange={(e) => setUrl(e.target.value)} />
      <textarea value={body} onChange={(e) => setBody(e.target.value)} />
      <Output value={cmd} />
    </div>
  )
}

function UtmBuilder() {
  const [url, setUrl] = useState('https://example.com')
  const [source, setSource] = useState('newsletter')
  const [medium, setMedium] = useState('email')
  const [campaign, setCampaign] = useState('launch')
  const out = useMemo(() => {
    try {
      const u = new URL(url)
      u.searchParams.set('utm_source', source)
      u.searchParams.set('utm_medium', medium)
      u.searchParams.set('utm_campaign', campaign)
      return u.toString()
    } catch {
      return 'Invalid URL'
    }
  }, [url, source, medium, campaign])
  return (
    <div className="stack">
      <input type="text" value={url} onChange={(e) => setUrl(e.target.value)} />
      <input type="text" value={source} onChange={(e) => setSource(e.target.value)} />
      <input type="text" value={medium} onChange={(e) => setMedium(e.target.value)} />
      <input type="text" value={campaign} onChange={(e) => setCampaign(e.target.value)} />
      <Output value={out} />
    </div>
  )
}

function QueryString() {
  return <TransformTool placeholder="https://example.com/?a=1&b=two" run={(input) => JSON.stringify(parseUrl(input).params, null, 2)} />
}

function Conventional() {
  const [type, setType] = useState('feat')
  const [scope, setScope] = useState('tools')
  const [msg, setMsg] = useState('add image compress')
  return (
    <div className="stack">
      <input type="text" value={type} onChange={(e) => setType(e.target.value)} />
      <input type="text" value={scope} onChange={(e) => setScope(e.target.value)} />
      <input type="text" value={msg} onChange={(e) => setMsg(e.target.value)} />
      <Output value={`${type}${scope ? `(${scope})` : ''}: ${msg}`} />
    </div>
  )
}

function NumberBase() {
  const [value, setValue] = useState('42')
  return (
    <div className="stack">
      <input type="text" value={value} onChange={(e) => setValue(e.target.value)} />
      <Output value={`bin ${convertBase(value, 10, 2)}\noct ${convertBase(value, 10, 8)}\nhex ${convertBase(value, 10, 16)}`} />
    </div>
  )
}

function Lorem() {
  const [n, setN] = useState(3)
  return (
    <div className="stack">
      <input type="number" value={n} onChange={(e) => setN(Number(e.target.value))} />
      <Output value={lorem(n)} />
    </div>
  )
}

function SocialCounter() {
  const [text, setText] = useState('')
  const limits = { X: 280, Threads: 500, Instagram: 2200, LinkedIn: 3000 }
  return (
    <div className="stack">
      <textarea value={text} onChange={(e) => setText(e.target.value)} />
      <Output value={Object.entries(limits).map(([k, v]) => `${k}: ${text.length}/${v}`).join('\n')} />
    </div>
  )
}

function CaptionFormatter() {
  return <TransformTool run={(input) => {
    const tags = extractHashtags(input)
    const body = input.replace(/#[\p{L}0-9_]+/gu, '').replace(/\n{3,}/g, '\n\n').trim()
    return `${body}\n\n${tags}`
  }} />
}

const simple: Record<string, () => ReactElement> = {
  'json-formatter': () => <TransformTool run={(s) => formatJson(s)} />,
  'json-minifier': () => <TransformTool run={minifyJson} />,
  'json-validator': () => <TransformTool run={validateJson} />,
  'json-studio': JsonStudio,
  'json-to-csv': () => <TransformTool run={jsonToCsv} />,
  'csv-to-json': () => <TransformTool run={(s) => csvToJson(s)} />,
  'json-to-typescript': () => <TransformTool run={jsonToTypescript} />,
  'yaml-to-json': () => <TransformTool run={(s) => JSON.stringify(load(s), null, 2)} />,
  'yaml-formatter': () => <TransformTool run={(s) => dump(load(s))} />,
  'xml-formatter': () => <TransformTool run={formatXml} />,
  'json-flatten': () => <TransformTool run={(s) => JSON.stringify(flattenJson(JSON.parse(s)), null, 2)} />,
  'json-sort-keys': () => <TransformTool run={(s) => JSON.stringify(sortKeys(JSON.parse(s)), null, 2)} />,
  'json-diff': () => <DualTool run={jsonDiff} left="JSON A" right="JSON B" />,
  'csv-studio': CsvStudio,
  'statistics-calculator': StatsCalc,
  'tsv-to-csv': () => <TransformTool run={(s) => tsvCsv(s, 'csv')} />,
  'csv-to-tsv': () => <TransformTool run={(s) => tsvCsv(s, 'tsv')} />,
  'json-to-sql': () => <TransformTool run={jsonToSql} />,
  'csv-to-sql': () => <TransformTool run={csvToSql} />,
  'mock-data': MockData,
  'jwt-decoder': JwtDecoder,
  'regex-tester': RegexTester,
  'regex-library': RegexLibrary,
  'diff-checker': () => <DualTool run={lineDiff} />,
  base64: () => <TransformTool run={(s) => `${toBase64Utf8(s)}\n\n--- decode ---\n${(() => { try { return fromBase64Utf8(s) } catch { return '' } })()}`} />,
  'url-encoder': () => <TransformTool run={(s) => encodeURIComponent(s)} />,
  'url-decoder': () => <TransformTool run={(s) => decodeURIComponent(s)} />,
  'uuid-generator': UuidGen,
  'hash-generator': HashGenerator,
  'sql-formatter': () => <TransformTool run={formatSql} />,
  'timestamp-converter': () => <TransformTool placeholder="1730000000 or ISO date" run={(s) => JSON.stringify(timestampInfo(s), null, 2)} />,
  'cron-helper': () => <TransformTool placeholder="*/5 * * * *" run={describeCron} />,
  'curl-generator': CurlGen,
  'http-client': HttpClient,
  'hex-encoder': () => <TransformTool run={(s) => `${textToHex(s)}\n\n${(() => { try { return hexToText(s) } catch { return '' } })()}`} />,
  'html-entities': () => <TransformTool run={(s) => `${encodeHtml(s)}\n\n${decodeHtml(s)}`} />,
  nanoid: () => <TransformTool live={false} run={() => Array.from(crypto.getRandomValues(new Uint8Array(16))).map((b) => '0123456789abcdefghijklmnopqrstuvwxyz'[b % 36]).join('')} />,
  'user-agent': BrowserInfo,
  'browser-info': BrowserInfo,
  'url-parser': () => <TransformTool run={(s) => JSON.stringify(parseUrl(s), null, 2)} />,
  'utm-builder': UtmBuilder,
  'html-formatter': () => <TransformTool run={formatHtml} />,
  'css-formatter': () => <TransformTool run={formatCss} />,
  'js-playground': JsPlayground,
  'html-playground': HtmlPlayground,
  semver: SemverTool,
  gitignore: Gitignore,
  'ascii-table': AsciiTable,
  'markdown-to-html': () => <TransformTool run={(s) => marked.parse(s, { async: false }) as string} />,
  base32: () => <TransformTool run={(s) => `${toBase32(s)}\n\n${(() => { try { return fromBase32(s) } catch { return '' } })()}`} />,
  rot13: () => <TransformTool run={rot13} />,
  morse: () => <TransformTool run={(s) => `${toMorse(s)}\n\n${fromMorse(s)}`} />,
  'unicode-inspector': () => <TransformTool run={unicodeInspect} />,
  'json-path': () => <DualTool left="JSON" right="path like user.name" run={jsonPath} />,
  'query-string': QueryString,
  'conventional-commit': Conventional,
  'github-url': () => <TransformTool run={(s) => JSON.stringify(parseGithubUrl(s), null, 2)} />,
  'ip-converter': () => <TransformTool run={(s) => {
    const n = s.includes('.') ? undefined : Number(s)
    return n === undefined ? String((() => { const p = s.split('.').map(Number); return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3] })()) : [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
  }} />,
  'number-base': NumberBase,
  'chmod-calculator': ChmodTool,
  'word-counter': WordCounter,
  'character-counter': () => <TransformTool run={(s) => `with spaces: ${s.length}\nwithout: ${s.replace(/\s/g, '').length}`} />,
  'case-converter': CaseConverter,
  'find-replace': () => <DualTool left="Text" right="find => replace" run={(a, b) => {
    if (!b.includes('=>')) throw new Error('Use find => replace')
    const [find, replace] = b.split('=>').map((x) => x.trim())
    if (!find) throw new Error('Enter the text to find')
    return a.split(find).join(replace ?? '')
  }} />,
  'remove-duplicate-lines': () => <TransformTool run={uniqueLines} />,
  'sort-lines': () => <TransformTool run={(s) => sortLines(s)} />,
  'slug-generator': () => <TransformTool run={slugify} />,
  'lorem-ipsum': Lorem,
  'markdown-preview': MarkdownPreview,
  'html-to-markdown': () => <TransformTool run={htmlToMarkdown} />,
  'extract-urls': () => <TransformTool run={extractUrls} />,
  'extract-emails': () => <TransformTool run={extractEmails} />,
  'extract-hashtags': () => <TransformTool run={extractHashtags} />,
  'camel-case': () => <TransformTool run={(s) => `camel: ${camelCase(s)}\nsnake: ${snakeCase(s)}\nkebab: ${kebabCase(s)}`} />,
  'reverse-lines': () => <TransformTool run={(s) => s.split('\n').reverse().join('\n')} />,
  'trim-whitespace': () => <TransformTool run={(s) => s.split('\n').map((l) => l.trim().replace(/\s+/g, ' ')).join('\n')} />,
  'strip-html': () => <TransformTool run={stripHtml} />,
  'fancy-text': () => <TransformTool run={(s) => `bold ${fancyMap(s, 0x1d400, 0x1d41a)}\nitalic ${fancyMap(s, 0x1d434, 0x1d44e)}\nbubble ${fancyMap(s, 0x24b6, 0x24d0, 0x2460)}`} />,
  'bold-text': () => <TransformTool run={(s) => fancyMap(s, 0x1d400, 0x1d41a)} />,
  'bubble-text': () => <TransformTool run={(s) => fancyMap(s, 0x24b6, 0x24d0, 0x2460)} />,
  'upside-down': () => <TransformTool run={upsideDown} />,
  'text-redactor': () => <TransformTool run={redactText} />,
  'reading-time': () => <TransformTool run={(s) => `${wordStats(s).minutes.toFixed(2)} minutes`} />,
  'line-numbers': () => <TransformTool run={(s) => s.split('\n').map((l, i) => `${i + 1}. ${l}`).join('\n')} />,
  'shuffle-lines': () => <TransformTool run={(s) => s.split('\n').sort(() => Math.random() - 0.5).join('\n')} />,
  'text-cleaner': () => <TransformTool run={(s) => s.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim()} />,
  'svg-optimizer': () => <TransformTool run={optimizeSvg} />,
  'url-cleaner': () => <TransformTool run={cleanUrl} />,
  'thread-splitter': () => <TransformTool run={(s) => splitThread(s)} />,
  'social-character-counter': SocialCounter,
  'caption-formatter': CaptionFormatter,
  'mime-lookup': () => <TransformTool placeholder=".png" run={(s) => {
    const key = s.startsWith('.') ? s : `.${s}`
    return `${key} → ${{ '.png': 'image/png', '.jpg': 'image/jpeg', '.pdf': 'application/pdf', '.json': 'application/json', '.zip': 'application/zip', '.csv': 'text/csv', '.svg': 'image/svg+xml', '.webp': 'image/webp' }[key] ?? 'unknown'}`
  }} />,
}

export const TRANSFORM_COMPONENTS = Object.fromEntries(
  Object.entries(simple).map(([slug, factory]) => [slug, factory]),
)
