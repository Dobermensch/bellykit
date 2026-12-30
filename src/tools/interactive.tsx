import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import JsBarcode from 'jsbarcode'
import QRCode from 'qrcode'
import jsQR from 'jsqr'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { decodeAudio, encodeWav, makeNoiseBuffer, makeToneBuffer } from '../lib/audio'
import { decryptText, encryptText, pemWrap, randomBytes, toBase64 } from '../lib/crypto'
import { downloadBlob } from '../lib/download'
import { encodeGif } from '../lib/gif'
import { canvasToBlob, drawToCanvas, loadImage } from '../lib/image'
import {
  ageFrom,
  bmi,
  breakEven,
  colorConvert,
  contrastReport,
  convertLength,
  convertTemp,
  convertWeight,
  fromRoman,
  generatePassword,
  loanPayment,
  numberToWords,
  paletteFrom,
  profitMargin,
  subnetInfo,
  tipBreakdown,
  toRoman,
  uniquePassphrase,
} from '../lib/logic'
import { hmacJwt, totp } from '../lib/totp'
import { FilePick, Output, useStagedFile } from './kit'

function ColorTools() {
  const [hex, setHex] = useState('#e07a3d')
  const c = colorConvert(hex)
  return (
    <div className="stack">
      <input type="color" value={hex} onChange={(e) => setHex(e.target.value)} />
      <div className="swatch" style={{ background: hex }} />
      <Output value={`${c.hex}\n${c.rgb}\n${c.hsl}`} />
    </div>
  )
}

function Palette() {
  const [hex, setHex] = useState('#1a6b68')
  const p = paletteFrom(hex)
  return (
    <div className="stack">
      <input type="color" value={hex} onChange={(e) => setHex(e.target.value)} />
      <div className="row">
        {[p.base, p.complementary, ...p.analogous, ...p.triadic].map((c, i) => (
          <div key={`${c}-${i}`} className="swatch" style={{ background: c, width: 64 }} title={c} />
        ))}
      </div>
      <Output value={JSON.stringify(p, null, 2)} />
    </div>
  )
}

function Gradient() {
  const [a, setA] = useState('#0f3d3e')
  const [b, setB] = useState('#e07a3d')
  const css = `linear-gradient(135deg, ${a}, ${b})`
  return (
    <div className="stack">
      <div className="row">
        <input type="color" value={a} onChange={(e) => setA(e.target.value)} />
        <input type="color" value={b} onChange={(e) => setB(e.target.value)} />
      </div>
      <div className="swatch" style={{ height: 120, background: css }} />
      <Output value={`background: ${css};`} />
      <button
        className="btn"
        onClick={async () => {
          const canvas = document.createElement('canvas')
          canvas.width = 800
          canvas.height = 400
          const ctx = canvas.getContext('2d')!
          const g = ctx.createLinearGradient(0, 0, 800, 400)
          g.addColorStop(0, a)
          g.addColorStop(1, b)
          ctx.fillStyle = g
          ctx.fillRect(0, 0, 800, 400)
          downloadBlob(await canvasToBlob(canvas), 'gradient.png')
        }}
      >
        Export PNG
      </button>
    </div>
  )
}

function BorderRadiusTool() {
  const [tl, setTl] = useState(16)
  const [tr, setTr] = useState(16)
  const [br, setBr] = useState(16)
  const [bl, setBl] = useState(16)
  const css = `border-radius: ${tl}px ${tr}px ${br}px ${bl}px;`
  return (
    <div className="stack">
      <label className="field">Top left<input type="number" value={tl} onChange={(e) => setTl(Number(e.target.value))} /></label>
      <label className="field">Top right<input type="number" value={tr} onChange={(e) => setTr(Number(e.target.value))} /></label>
      <label className="field">Bottom right<input type="number" value={br} onChange={(e) => setBr(Number(e.target.value))} /></label>
      <label className="field">Bottom left<input type="number" value={bl} onChange={(e) => setBl(Number(e.target.value))} /></label>
      <div className="card" style={{ borderRadius: `${tl}px ${tr}px ${br}px ${bl}px`, minHeight: 80 }}>Preview</div>
      <Output value={css} />
    </div>
  )
}

function LabeledCss({
  fields,
  build,
}: {
  fields: [string, string, string][]
  build: (v: Record<string, string>) => string
}) {
  const [vals, setVals] = useState(Object.fromEntries(fields.map(([key, , value]) => [key, value])))
  const css = build(vals)
  return (
    <div className="stack">
      {fields.map(([key, label]) => (
        <label key={key} className="field">{label}
          <input type="text" value={vals[key]} onChange={(e) => setVals({ ...vals, [key]: e.target.value })} />
        </label>
      ))}
      <div className="card" style={{ minHeight: 72 }}>{css}</div>
      <Output value={css} />
    </div>
  )
}

function Contrast() {
  const [fg, setFg] = useState('#102426')
  const [bg, setBg] = useState('#e7f1ef')
  const r = contrastReport(fg, bg)
  return (
    <div className="stack">
      <div className="row">
        <input type="color" value={fg} onChange={(e) => setFg(e.target.value)} />
        <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} />
      </div>
      <div className="card" style={{ color: fg, background: bg }}>Sample text</div>
      <Output value={`Ratio ${r.ratio.toFixed(2)}\nAA ${r.aa}\nAAA ${r.aaa}\nAA large ${r.aaLarge}`} />
    </div>
  )
}

function TypeScale() {
  const [base, setBase] = useState(16)
  const [ratio, setRatio] = useState(1.25)
  return (
    <div className="stack">
      <input type="number" value={base} onChange={(e) => setBase(Number(e.target.value))} />
      <input type="number" step={0.05} value={ratio} onChange={(e) => setRatio(Number(e.target.value))} />
      <Output value={[-1, 0, 1, 2, 3, 4].map((n) => `${n}: ${(base * ratio ** n).toFixed(2)}px`).join('\n')} />
    </div>
  )
}

function QrTool({ payload }: { payload?: () => string }) {
  const [text, setText] = useState(payload ? payload() : 'https://bellykit.local')
  const [url, setUrl] = useState('')
  return (
    <div className="stack">
      <input type="text" value={text} onChange={(e) => setText(e.target.value)} />
      <button
        className="btn"
        onClick={async () => {
          setUrl(await QRCode.toDataURL(text, { width: 320, margin: 1 }))
        }}
      >
        Generate
      </button>
      {url && <img className="preview" src={url} alt="QR code" />}
      {url && <a className="btn" href={url} download="qr.png">Download PNG</a>}
    </div>
  )
}

function WifiQr() {
  const [ssid, setSsid] = useState('CafeNet')
  const [pass, setPass] = useState('secret-pass')
  const [url, setUrl] = useState('')
  return (
    <div className="stack">
      <input type="text" value={ssid} onChange={(e) => setSsid(e.target.value)} />
      <input type="text" value={pass} onChange={(e) => setPass(e.target.value)} />
      <button className="btn" onClick={async () => setUrl(await QRCode.toDataURL(`WIFI:T:WPA;S:${ssid};P:${pass};;`, { width: 320 }))}>Generate</button>
      {url && <img className="preview" src={url} alt="Wi-Fi QR" />}
    </div>
  )
}

function VcardQr() {
  return <QrTool payload={() => 'BEGIN:VCARD\nVERSION:3.0\nFN:Ada Lovelace\nTEL:555-0100\nEMAIL:ada@example.com\nEND:VCARD'} />
}

function Barcode() {
  const [text, setText] = useState('BELLYKIT123')
  const ref = useRef<SVGSVGElement>(null)
  return (
    <div className="stack">
      <input type="text" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn" onClick={() => ref.current && JsBarcode(ref.current, text, { format: 'CODE128', displayValue: true })}>Generate</button>
      <svg ref={ref} />
    </div>
  )
}

function QrScan() {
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
          const canvas = drawToCanvas(img, img.naturalWidth, img.naturalHeight)
          const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
          const result = jsQR(data.data, data.width, data.height)
          setOut(result?.data ?? 'No QR code found')
        }}
      >
        Scan
      </button>
      <Output value={out} />
    </div>
  )
}

function UnitConverter() {
  const [value, setValue] = useState(1)
  const [kind, setKind] = useState<'length' | 'weight' | 'temp'>('length')
  const [from, setFrom] = useState('m')
  const [to, setTo] = useState('ft')
  const result = kind === 'length' ? convertLength(value, from, to) : kind === 'weight' ? convertWeight(value, from, to) : convertTemp(value, from, to)
  return (
    <div className="stack">
      <select value={kind} onChange={(e) => {
        const next = e.target.value as typeof kind
        setKind(next)
        if (next === 'length') { setFrom('m'); setTo('ft') }
        if (next === 'weight') { setFrom('kg'); setTo('lb') }
        if (next === 'temp') { setFrom('C'); setTo('F') }
      }}>
        <option value="length">Length</option>
        <option value="weight">Weight</option>
        <option value="temp">Temperature</option>
      </select>
      <input type="number" value={value} onChange={(e) => setValue(Number(e.target.value))} />
      <input type="text" value={from} onChange={(e) => setFrom(e.target.value)} />
      <input type="text" value={to} onChange={(e) => setTo(e.target.value)} />
      <Output value={String(result)} />
    </div>
  )
}

function Calc({ fields, compute }: { fields: { key: string; label: string; value: number }[]; compute: (v: Record<string, number>) => string }) {
  const [vals, setVals] = useState(Object.fromEntries(fields.map((f) => [f.key, f.value])))
  return (
    <div className="stack">
      {fields.map((f) => (
        <label key={f.key} className="field">{f.label}
          <input type="number" value={vals[f.key]} onChange={(e) => setVals({ ...vals, [f.key]: Number(e.target.value) })} />
        </label>
      ))}
      <Output value={compute(vals)} />
    </div>
  )
}

function AgeCalc() {
  const [date, setDate] = useState('1990-05-12')
  const a = ageFrom(date)
  return (
    <div className="stack">
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <Output value={`${a.years} years, ${a.months} months, ${a.days} days`} />
    </div>
  )
}

function WorldClock() {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  const zones = ['UTC', 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Tokyo']
  return <Output value={zones.map((z) => `${z}: ${now.toLocaleString('en-US', { timeZone: z })}`).join('\n')} />
}

function Timezone() {
  const [value, setValue] = useState('2026-12-30T12:00')
  const [zone, setZone] = useState('America/New_York')
  const d = new Date(value)
  return (
    <div className="stack">
      <input type="datetime-local" value={value} onChange={(e) => setValue(e.target.value)} />
      <input type="text" value={zone} onChange={(e) => setZone(e.target.value)} />
      <Output value={d.toLocaleString('en-US', { timeZone: zone })} />
    </div>
  )
}

function Countdown() {
  const [target, setTarget] = useState('2027-01-01T00:00')
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [])
  const diff = Math.max(0, new Date(target).getTime() - now)
  return (
    <div className="stack">
      <input type="datetime-local" value={target} onChange={(e) => setTarget(e.target.value)} />
      <Output value={`${Math.floor(diff / 86400000)}d ${Math.floor((diff / 3600000) % 24)}h ${Math.floor((diff / 60000) % 60)}m ${Math.floor((diff / 1000) % 60)}s`} />
    </div>
  )
}

function Pomodoro() {
  const [left, setLeft] = useState(25 * 60)
  const [run, setRun] = useState(false)
  useEffect(() => {
    if (!run) return
    const id = setInterval(() => setLeft((n) => Math.max(0, n - 1)), 1000)
    return () => clearInterval(id)
  }, [run])
  return (
    <div className="stack">
      <Output value={`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`} />
      <div className="row">
        <button className="btn" onClick={() => setRun(true)}>Start</button>
        <button className="ghost" onClick={() => setRun(false)}>Pause</button>
        <button className="ghost" onClick={() => { setRun(false); setLeft(25 * 60) }}>Reset</button>
      </div>
    </div>
  )
}

function Stopwatch() {
  const [ms, setMs] = useState(0)
  const [run, setRun] = useState(false)
  useEffect(() => {
    if (!run) return
    const start = Date.now() - ms
    const id = setInterval(() => setMs(Date.now() - start), 50)
    return () => clearInterval(id)
  }, [run])
  return (
    <div className="stack">
      <Output value={`${(ms / 1000).toFixed(2)}s`} />
      <div className="row">
        <button className="btn" onClick={() => setRun(true)}>Start</button>
        <button className="ghost" onClick={() => setRun(false)}>Pause</button>
        <button className="ghost" onClick={() => { setRun(false); setMs(0) }}>Reset</button>
      </div>
    </div>
  )
}

function RandomBits({ kind }: { kind: 'password' | 'pin' | 'hex' | 'secret' | 'number' | 'dice' | 'passphrase' }) {
  const [out, setOut] = useState('')
  const [error, setError] = useState('')
  const [length, setLength] = useState(20)
  const [upper, setUpper] = useState(true)
  const [lower, setLower] = useState(true)
  const [digits, setDigits] = useState(true)
  const [symbols, setSymbols] = useState(true)
  const words = ['amber', 'cedar', 'harbor', 'lotus', 'pebble', 'quartz', 'signal', 'willow']
  return (
    <div className="stack">
      {kind === 'password' && (
        <>
          <label className="field">Length
            <input type="number" min={4} max={128} value={length} onChange={(e) => setLength(Number(e.target.value))} />
          </label>
          <label><input type="checkbox" checked={upper} onChange={(e) => setUpper(e.target.checked)} /> Uppercase</label>
          <label><input type="checkbox" checked={lower} onChange={(e) => setLower(e.target.checked)} /> Lowercase</label>
          <label><input type="checkbox" checked={digits} onChange={(e) => setDigits(e.target.checked)} /> Digits</label>
          <label><input type="checkbox" checked={symbols} onChange={(e) => setSymbols(e.target.checked)} /> Symbols</label>
        </>
      )}
      <button
        className="btn"
        onClick={() => {
          if (kind === 'password') {
            try {
              setError('')
              setOut(generatePassword(length, { upper, lower, digits, symbols }, randomBytes))
            } catch (err) {
              setOut('')
              setError(err instanceof Error ? err.message : 'Could not generate a password')
            }
          } else if (kind === 'pin') setOut(String(randomBytes(1)[0] % 1000000).padStart(6, '0'))
          else if (kind === 'hex') setOut([...randomBytes(16)].map((b) => b.toString(16).padStart(2, '0')).join(''))
          else if (kind === 'secret') setOut(toBase64(randomBytes(32)))
          else if (kind === 'number') setOut(String(randomBytes(2)[0] + 1))
          else if (kind === 'dice') setOut(String((randomBytes(1)[0] % 6) + 1))
          else setOut(uniquePassphrase(words, 5, (max) => randomBytes(1)[0] % max))
        }}
      >
        Generate
      </button>
      {error && <div className="error">{error}</div>}
      <Output value={out} />
    </div>
  )
}

function TotpTool() {
  const [secret, setSecret] = useState('JBSWY3DPEHPK3PXP')
  const [code, setCode] = useState('')
  useEffect(() => {
    const tick = () => void totp(secret).then(setCode).catch((e) => setCode(String(e)))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [secret])
  return (
    <div className="stack">
      <input type="text" value={secret} onChange={(e) => setSecret(e.target.value)} />
      <Output value={code} />
    </div>
  )
}

function CryptoText({ decrypt = false }: { decrypt?: boolean }) {
  const [text, setText] = useState('')
  const [password, setPassword] = useState('')
  const [out, setOut] = useState('')
  const [error, setError] = useState('')
  return (
    <div className="stack">
      <textarea value={text} onChange={(e) => setText(e.target.value)} />
      <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <button
        className="btn"
        onClick={async () => {
          try {
            setError('')
            setOut('')
            setOut(decrypt ? await decryptText(text, password) : await encryptText(text, password))
          } catch {
            setOut('')
            setError(decrypt ? 'Could not decrypt. Check the password and ciphertext.' : 'Could not encrypt that text.')
          }
        }}
      >
        {decrypt ? 'Decrypt' : 'Encrypt'}
      </button>
      {error && <div className="error">{error}</div>}
      <Output value={out} />
    </div>
  )
}

function RsaKeys() {
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <button
        className="btn"
        onClick={async () => {
          const pair = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt'])
          const pub = await crypto.subtle.exportKey('spki', pair.publicKey)
          const priv = await crypto.subtle.exportKey('pkcs8', pair.privateKey)
          setOut(`${pemWrap('PUBLIC KEY', pub)}\n\n${pemWrap('PRIVATE KEY', priv)}`)
        }}
      >
        Generate
      </button>
      <Output value={out} />
    </div>
  )
}

function JwtGen() {
  const [payload, setPayload] = useState('{"sub":"ada","role":"dev"}')
  const [secret, setSecret] = useState('bellykit-secret')
  const [out, setOut] = useState('')
  return (
    <div className="stack">
      <textarea value={payload} onChange={(e) => setPayload(e.target.value)} />
      <input type="text" value={secret} onChange={(e) => setSecret(e.target.value)} />
      <button className="btn" onClick={async () => {
        try {
          setOut(await hmacJwt({ alg: 'HS256', typ: 'JWT' }, JSON.parse(payload), secret))
        } catch (err) {
          setOut(err instanceof Error ? err.message : 'Could not sign that payload')
        }
      }}>Sign</button>
      <Output value={out} />
    </div>
  )
}

function Subnet() {
  const [cidr, setCidr] = useState('192.168.1.10/24')
  const out = useMemo(() => {
    try { return JSON.stringify(subnetInfo(cidr), null, 2) } catch (e) { return String(e) }
  }, [cidr])
  return (
    <div className="stack">
      <input type="text" value={cidr} onChange={(e) => setCidr(e.target.value)} />
      <Output value={out} />
    </div>
  )
}

async function invoicePdf(title: string, party: string, items: { name: string; qty: number; price: number }[]) {
  const doc = await PDFDocument.create()
  const page = doc.addPage([595, 842])
  const font = await doc.embedFont(StandardFonts.Helvetica)
  page.drawText(title, { x: 48, y: 780, size: 22, font, color: rgb(0.06, 0.24, 0.24) })
  page.drawText(party, { x: 48, y: 750, size: 12, font })
  let y = 710
  let total = 0
  items.forEach((item) => {
    const line = item.qty * item.price
    total += line
    page.drawText(`${item.name}  x${item.qty}  ${line.toFixed(2)}`, { x: 48, y, size: 12, font })
    y -= 20
  })
  page.drawText(`Total ${total.toFixed(2)}`, { x: 48, y: y - 10, size: 14, font })
  const bytes = await doc.save()
  return new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: 'application/pdf' })
}

function Invoice({ title }: { title: string }) {
  const [party, setParty] = useState('Client Co.')
  const [name, setName] = useState('Design sprint')
  const [qty, setQty] = useState(2)
  const [price, setPrice] = useState(150)
  return (
    <div className="stack">
      <input type="text" value={party} onChange={(e) => setParty(e.target.value)} />
      <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
      <input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} />
      <input type="number" value={price} onChange={(e) => setPrice(Number(e.target.value))} />
      <button className="btn" onClick={async () => downloadBlob(await invoicePdf(title, party, [{ name, qty, price }]), `${title.toLowerCase().replace(/\s+/g, '-')}.pdf`)}>Export PDF</button>
    </div>
  )
}

function SocialCard({ w, h, label }: { w: number; h: number; label: string }) {
  const [title, setTitle] = useState('Bellykit')
  const [sub, setSub] = useState('Private browser tools')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    const g = ctx.createLinearGradient(0, 0, w, h)
    g.addColorStop(0, '#0f3d3e')
    g.addColorStop(1, '#e07a3d')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = 'white'
    ctx.font = `bold ${Math.round(h / 8)}px Fraunces, serif`
    ctx.fillText(title, 48, h / 2)
    ctx.font = `${Math.round(h / 16)}px Outfit, sans-serif`
    ctx.fillText(sub, 48, h / 2 + 48)
  }, [title, sub, w, h])
  return (
    <div className="stack">
      <div className="muted">{label} · {w}×{h}</div>
      <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
      <input type="text" value={sub} onChange={(e) => setSub(e.target.value)} />
      <canvas ref={canvasRef} className="preview" />
      <button className="btn" onClick={async () => canvasRef.current && downloadBlob(await canvasToBlob(canvasRef.current), `${label}.png`)}>Download</button>
    </div>
  )
}

function Tone() {
  const [freq, setFreq] = useState(440)
  const [type, setType] = useState<OscillatorType>('sine')
  return (
    <div className="stack">
      <input type="number" value={freq} onChange={(e) => setFreq(Number(e.target.value))} />
      <select value={type} onChange={(e) => setType(e.target.value as OscillatorType)}>
        <option>sine</option><option>square</option><option>sawtooth</option><option>triangle</option>
      </select>
      <button className="btn" onClick={async () => {
        const buf = await makeToneBuffer(freq, 1.2, type)
        const ctx = new AudioContext()
        const src = ctx.createBufferSource()
        src.buffer = buf
        src.connect(ctx.destination)
        src.start()
      }}>Play</button>
      <button className="ghost" onClick={async () => downloadBlob(encodeWav(await makeToneBuffer(freq, 1.2, type)), 'tone.wav')}>Export WAV</button>
    </div>
  )
}

function Noise() {
  return (
    <div className="row">
      <button className="btn" onClick={async () => {
        const buf = await makeNoiseBuffer(1.5)
        const ctx = new AudioContext()
        const src = ctx.createBufferSource()
        src.buffer = buf
        src.connect(ctx.destination)
        src.start()
      }}>Play noise</button>
      <button className="ghost" onClick={async () => downloadBlob(encodeWav(await makeNoiseBuffer(1.5)), 'noise.wav')}>Export WAV</button>
    </div>
  )
}

function Metronome() {
  const [bpm, setBpm] = useState(100)
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!on) return
    const ctx = new AudioContext()
    const id = setInterval(() => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = 880
      gain.gain.value = 0.2
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start()
      osc.stop(ctx.currentTime + 0.05)
    }, 60000 / bpm)
    return () => { clearInterval(id); void ctx.close() }
  }, [on, bpm])
  return (
    <div className="stack">
      <input type="number" value={bpm} onChange={(e) => setBpm(Number(e.target.value))} />
      <button className="btn" onClick={() => setOn((v) => !v)}>{on ? 'Stop' : 'Start'}</button>
    </div>
  )
}

function Binaural() {
  return (
    <button className="btn" onClick={async () => {
      const ctx = new AudioContext()
      const merger = ctx.createChannelMerger(2)
      const l = ctx.createOscillator(); l.frequency.value = 200
      const r = ctx.createOscillator(); r.frequency.value = 210
      l.connect(merger, 0, 0); r.connect(merger, 0, 1)
      merger.connect(ctx.destination)
      l.start(); r.start()
      setTimeout(() => { l.stop(); r.stop(); void ctx.close() }, 2000)
    }}>Play 200/210 Hz</button>
  )
}

function Sweep() {
  return (
    <button className="btn" onClick={() => {
      const ctx = new AudioContext()
      const osc = ctx.createOscillator()
      osc.frequency.setValueAtTime(80, ctx.currentTime)
      osc.frequency.exponentialRampToValueAtTime(4000, ctx.currentTime + 2)
      osc.connect(ctx.destination)
      osc.start()
      osc.stop(ctx.currentTime + 2)
    }}>Sweep</button>
  )
}

function AudioEdit({ mode }: { mode: 'trim' | 'wave' | 'volume' | 'reverse' | 'inspect' }) {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('audio/') || /\.(wav|mp3|ogg)$/.test(f.name))
  const [info, setInfo] = useState('')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  return (
    <div className="stack">
      <FilePick accept="audio/*" file={file} onFile={setFile} />
      <canvas ref={canvasRef} className="preview" width={640} height={120} />
      <button
        className="btn"
        onClick={async () => {
          if (!file) return
          const buf = await decodeAudio(file)
          setInfo(`${buf.duration.toFixed(2)}s · ${buf.sampleRate} Hz · ${buf.numberOfChannels} ch`)
          const canvas = canvasRef.current!
          const ctx = canvas.getContext('2d')!
          ctx.fillStyle = '#102426'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          ctx.strokeStyle = '#e07a3d'
          const data = buf.getChannelData(0)
          ctx.beginPath()
          for (let x = 0; x < canvas.width; x++) {
            const v = data[Math.floor((x / canvas.width) * data.length)]
            ctx.lineTo(x, canvas.height / 2 + v * 50)
          }
          ctx.stroke()
          if (mode === 'inspect' || mode === 'wave') return
          const outCtx = new OfflineAudioContext(buf.numberOfChannels, buf.length, buf.sampleRate)
          const copy = outCtx.createBuffer(buf.numberOfChannels, mode === 'trim' ? Math.floor(buf.sampleRate * Math.min(2, buf.duration)) : buf.length, buf.sampleRate)
          for (let ch = 0; ch < buf.numberOfChannels; ch++) {
            const src = buf.getChannelData(ch)
            const dest = copy.getChannelData(ch)
            for (let i = 0; i < dest.length; i++) {
              const sample = mode === 'reverse' ? src[src.length - 1 - i] : src[i]
              dest[i] = mode === 'volume' ? sample * 1.5 : sample
            }
          }
          downloadBlob(encodeWav(copy), `${mode}.wav`)
        }}
      >
        Process
      </button>
      <div className="muted">{info}</div>
    </div>
  )
}

function VideoTool({ inspect = false }: { inspect?: boolean }) {
  const [file, setFile] = useStagedFile((f) => f.type.startsWith('video/'))
  const [info, setInfo] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  return (
    <div className="stack">
      <FilePick accept="video/*" file={file} onFile={setFile} />
      <video ref={videoRef} className="preview" controls src={file ? URL.createObjectURL(file) : undefined} />
      <button
        className="btn"
        onClick={async () => {
          const video = videoRef.current
          if (!video) return
          setInfo(`${video.videoWidth}×${video.videoHeight} · ${video.duration.toFixed(2)}s`)
          if (inspect) return
          const canvas = document.createElement('canvas')
          canvas.width = video.videoWidth
          canvas.height = video.videoHeight
          canvas.getContext('2d')!.drawImage(video, 0, 0)
          downloadBlob(await canvasToBlob(canvas), 'frame.png')
        }}
      >
        {inspect ? 'Inspect' : 'Capture frame'}
      </button>
      <div className="muted">{info}</div>
    </div>
  )
}

function Webcam() {
  const videoRef = useRef<HTMLVideoElement>(null)
  return (
    <div className="stack">
      <button className="btn" onClick={async () => {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true })
        if (videoRef.current) videoRef.current.srcObject = stream
      }}>Start camera</button>
      <video ref={videoRef} autoPlay className="preview" />
      <button className="ghost" onClick={async () => {
        const video = videoRef.current
        if (!video) return
        const canvas = document.createElement('canvas')
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        canvas.getContext('2d')!.drawImage(video, 0, 0)
        downloadBlob(await canvasToBlob(canvas), 'webcam.png')
      }}>Capture</button>
    </div>
  )
}

function Recorder({ screen = false }: { screen?: boolean }) {
  const [url, setUrl] = useState('')
  const rec = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  return (
    <div className="stack">
      <button className="btn" onClick={async () => {
        const stream = screen ? await navigator.mediaDevices.getDisplayMedia({ video: true }) : await navigator.mediaDevices.getUserMedia({ audio: true })
        chunks.current = []
        const recorder = new MediaRecorder(stream)
        recorder.ondataavailable = (e) => chunks.current.push(e.data)
        recorder.onstop = () => setUrl(URL.createObjectURL(new Blob(chunks.current, { type: 'video/webm' })))
        rec.current = recorder
        recorder.start()
      }}>Start</button>
      <button className="ghost" onClick={() => rec.current?.stop()}>Stop</button>
      {url && <a className="btn" href={url} download="recording.webm">Download</a>}
    </div>
  )
}

function GifMaker() {
  const [files, setFiles] = useState<File[]>([])
  return (
    <div className="stack">
      <FilePick accept="image/*" multiple files={files} onFiles={setFiles} />
      <button className="btn" onClick={async () => {
        const frames: ImageData[] = []
        for (const file of files) {
          const img = await loadImage(file)
          const canvas = drawToCanvas(img, 320, 240)
          frames.push(canvas.getContext('2d')!.getImageData(0, 0, 320, 240))
        }
        downloadBlob(encodeGif(frames, 20), 'animation.gif')
      }}>Make GIF</button>
    </div>
  )
}

function Roman() {
  const [n, setN] = useState('2026')
  return (
    <div className="stack">
      <input type="text" value={n} onChange={(e) => setN(e.target.value)} />
      <Output value={/^\d+$/.test(n) ? toRoman(Number(n)) : String(fromRoman(n))} />
    </div>
  )
}

function Words() {
  const [n, setN] = useState(1234)
  return (
    <div className="stack">
      <input type="number" value={n} onChange={(e) => setN(Number(e.target.value))} />
      <Output value={numberToWords(n)} />
    </div>
  )
}

function PxRem() {
  const [px, setPx] = useState(24)
  const [root, setRoot] = useState(16)
  return (
    <div className="stack">
      <input type="number" value={px} onChange={(e) => setPx(Number(e.target.value))} />
      <input type="number" value={root} onChange={(e) => setRoot(Number(e.target.value))} />
      <Output value={`${(px / root).toFixed(4)} rem`} />
    </div>
  )
}

function Ratio() {
  const [w, setW] = useState(1920)
  const [h, setH] = useState(1080)
  const [nw, setNw] = useState(1280)
  return (
    <div className="stack">
      <input type="number" value={w} onChange={(e) => setW(Number(e.target.value))} />
      <input type="number" value={h} onChange={(e) => setH(Number(e.target.value))} />
      <input type="number" value={nw} onChange={(e) => setNw(Number(e.target.value))} />
      <Output value={`height ${Math.round((nw / w) * h)}`} />
    </div>
  )
}

export const INTERACTIVE_COMPONENTS: Record<string, () => ReactElement> = {
  'color-tools': ColorTools,
  'palette-generator': Palette,
  'gradient-generator': Gradient,
  'css-shadow': () => <LabeledCss fields={[['x', 'Offset X', '8'], ['y', 'Offset Y', '12'], ['blur', 'Blur', '24'], ['color', 'Color', '#0f3d3e']]} build={(v) => `box-shadow: ${v.x}px ${v.y}px ${v.blur}px ${v.color};`} />,
  'border-radius': BorderRadiusTool,
  'contrast-checker': Contrast,
  'type-scale': TypeScale,
  glassmorphism: () => <LabeledCss fields={[['blur', 'Blur px', '12'], ['alpha', 'Opacity', '0.35']]} build={(v) => `background: rgba(255,255,255,${v.alpha}); backdrop-filter: blur(${v.blur}px); border: 1px solid rgba(255,255,255,0.4);`} />,
  'px-to-rem': PxRem,
  'aspect-ratio': Ratio,
  'text-shadow': () => <LabeledCss fields={[['x', 'Offset X', '2'], ['y', 'Offset Y', '2'], ['blur', 'Blur', '8'], ['color', 'Color', '#0f3d3e']]} build={(v) => `text-shadow: ${v.x}px ${v.y}px ${v.blur}px ${v.color};`} />,
  neumorphism: () => <LabeledCss fields={[['distance', 'Distance', '8'], ['blur', 'Blur', '16'], ['surface', 'Surface', '#e7f1ef']]} build={(v) => `background:${v.surface}; box-shadow: ${v.distance}px ${v.distance}px ${v.blur}px #c5d5d2, -${v.distance}px -${v.distance}px ${v.blur}px #ffffff;`} />,
  'css-button': () => <LabeledCss fields={[['bg', 'Background', '#e07a3d'], ['radius', 'Radius', '10'], ['pad', 'Padding', '12']]} build={(v) => `background:${v.bg}; color:white; border-radius:${v.radius}px; padding:${v.pad}px;`} />,
  'clamp-generator': () => <LabeledCss fields={[['min', 'Min px', '16'], ['max', 'Max px', '32']]} build={(v) => `clamp(${v.min}px, 2vw, ${v.max}px)`} />,
  'golden-ratio': () => <LabeledCss fields={[['size', 'Base size', '100']]} build={(v) => `${v.size} → ${(Number(v.size) * 1.618).toFixed(2)}`} />,
  'qr-generator': () => <QrTool />,
  'wifi-qr': WifiQr,
  'vcard-qr': VcardQr,
  'barcode-generator': Barcode,
  'qr-scanner': QrScan,
  'unit-converter': UnitConverter,
  'percentage-calculator': () => <Calc fields={[{ key: 'x', label: 'Percent', value: 15 }, { key: 'y', label: 'Of', value: 200 }]} compute={(v) => String((v.x / 100) * v.y)} />,
  'age-calculator': AgeCalc,
  'loan-calculator': () => <Calc fields={[{ key: 'p', label: 'Principal', value: 10000 }, { key: 'r', label: 'Rate %', value: 6 }, { key: 'y', label: 'Years', value: 5 }]} compute={(v) => JSON.stringify(loanPayment(v.p, v.r, v.y), null, 2)} />,
  'mortgage-calculator': () => <Calc fields={[{ key: 'p', label: 'Price', value: 400000 }, { key: 'd', label: 'Down', value: 80000 }, { key: 'r', label: 'Rate %', value: 5.5 }, { key: 'y', label: 'Years', value: 30 }]} compute={(v) => JSON.stringify(loanPayment(v.p - v.d, v.r, v.y), null, 2)} />,
  'compound-interest': () => <Calc fields={[{ key: 'p', label: 'Principal', value: 1000 }, { key: 'r', label: 'Rate %', value: 5 }, { key: 'y', label: 'Years', value: 10 }]} compute={(v) => String(v.p * (1 + v.r / 100) ** v.y)} />,
  'bmi-calculator': () => <Calc fields={[{ key: 'w', label: 'Weight kg', value: 70 }, { key: 'h', label: 'Height cm', value: 175 }]} compute={(v) => bmi(v.w, v.h).toFixed(1)} />,
  'timezone-converter': Timezone,
  'world-clock': WorldClock,
  'countdown-timer': Countdown,
  pomodoro: Pomodoro,
  stopwatch: Stopwatch,
  'length-converter': () => <Calc fields={[{ key: 'v', label: 'Meters', value: 1 }]} compute={(v) => `${convertLength(v.v, 'm', 'ft').toFixed(3)} ft`} />,
  'weight-converter': () => <Calc fields={[{ key: 'v', label: 'Kilograms', value: 1 }]} compute={(v) => `${convertWeight(v.v, 'kg', 'lb').toFixed(3)} lb`} />,
  'temperature-converter': () => <Calc fields={[{ key: 'v', label: 'Celsius', value: 20 }]} compute={(v) => `${convertTemp(v.v, 'C', 'F').toFixed(1)} F`} />,
  'random-number': () => <RandomBits kind="number" />,
  'dice-roller': () => <RandomBits kind="dice" />,
  'roman-numerals': Roman,
  'number-to-words': Words,
  'tip-calculator': () => <Calc fields={[{ key: 'b', label: 'Bill', value: 80 }, { key: 't', label: 'Tip %', value: 18 }, { key: 'n', label: 'People', value: 2 }]} compute={(v) => {
    const tip = tipBreakdown(v.b, v.t, v.n)
    return `tip ${tip.tip.toFixed(2)} total ${tip.total.toFixed(2)} each ${tip.each.toFixed(2)}`
  }} />,
  'discount-calculator': () => <Calc fields={[{ key: 'p', label: 'Price', value: 120 }, { key: 'd', label: 'Discount %', value: 25 }]} compute={(v) => `sale ${v.p * (1 - v.d / 100)} save ${v.p * (v.d / 100)}`} />,
  'vat-calculator': () => <Calc fields={[{ key: 'p', label: 'Net', value: 100 }, { key: 'v', label: 'VAT %', value: 20 }]} compute={(v) => `gross ${v.p * (1 + v.v / 100)}`} />,
  'roi-calculator': () => <Calc fields={[{ key: 'c', label: 'Cost', value: 100 }, { key: 'r', label: 'Return', value: 140 }]} compute={(v) => `${(((v.r - v.c) / v.c) * 100).toFixed(1)}%`} />,
  'cagr-calculator': () => <Calc fields={[{ key: 'b', label: 'Begin', value: 100 }, { key: 'e', label: 'End', value: 180 }, { key: 'y', label: 'Years', value: 3 }]} compute={(v) => `${(((v.e / v.b) ** (1 / v.y) - 1) * 100).toFixed(2)}%`} />,
  'invoice-generator': () => <Invoice title="Invoice" />,
  'receipt-generator': () => <Invoice title="Receipt" />,
  'quote-generator': () => <Invoice title="Quote" />,
  'purchase-order': () => <Invoice title="Purchase Order" />,
  'expense-report': () => <Invoice title="Expense Report" />,
  'packing-slip': () => <Invoice title="Packing Slip" />,
  'profit-margin': () => <Calc fields={[{ key: 'p', label: 'Price', value: 80 }, { key: 'c', label: 'Cost', value: 50 }]} compute={(v) => JSON.stringify(profitMargin(v.p, v.c), null, 2)} />,
  'break-even': () => <Calc fields={[{ key: 'f', label: 'Fixed', value: 1000 }, { key: 'p', label: 'Price', value: 25 }, { key: 'v', label: 'Variable', value: 10 }]} compute={(v) => String(breakEven(v.f, v.p, v.v))} />,
  'roas-calculator': () => <Calc fields={[{ key: 'r', label: 'Revenue', value: 5000 }, { key: 's', label: 'Spend', value: 1000 }]} compute={(v) => `ROAS ${(v.r / v.s).toFixed(2)}`} />,
  'markup-calculator': () => <Calc fields={[{ key: 'p', label: 'Price', value: 80 }, { key: 'c', label: 'Cost', value: 50 }]} compute={(v) => `${profitMargin(v.p, v.c).markup.toFixed(1)}%`} />,
  'amount-in-words': () => <Calc fields={[{ key: 'n', label: 'Amount', value: 1250 }]} compute={(v) => `${numberToWords(v.n)} dollars`} />,
  'og-image-maker': () => <SocialCard w={1200} h={630} label="og" />,
  'youtube-thumbnail': () => <SocialCard w={1280} h={720} label="youtube" />,
  'instagram-post': () => <SocialCard w={1080} h={1080} label="instagram" />,
  'x-header': () => <SocialCard w={1500} h={500} label="x-header" />,
  'linkedin-banner': () => <SocialCard w={1584} h={396} label="linkedin" />,
  'password-generator': () => <RandomBits kind="password" />,
  'passphrase-generator': () => <RandomBits kind="passphrase" />,
  'totp-generator': TotpTool,
  'pin-generator': () => <RandomBits kind="pin" />,
  'encrypt-text': () => <CryptoText />,
  'decrypt-text': () => <CryptoText decrypt />,
  'rsa-key': RsaKeys,
  'secret-generator': () => <RandomBits kind="secret" />,
  'random-hex': () => <RandomBits kind="hex" />,
  'jwt-generator': JwtGen,
  'subnet-calculator': Subnet,
  'tone-generator': Tone,
  'noise-generator': Noise,
  metronome: Metronome,
  'binaural-beats': Binaural,
  'frequency-sweep': Sweep,
  'audio-trimmer': () => <AudioEdit mode="trim" />,
  'audio-waveform': () => <AudioEdit mode="wave" />,
  'audio-volume': () => <AudioEdit mode="volume" />,
  'reverse-audio': () => <AudioEdit mode="reverse" />,
  'audio-inspector': () => <AudioEdit mode="inspect" />,
  'video-frames': () => <VideoTool />,
  'video-inspector': () => <VideoTool inspect />,
  'webcam-photo': Webcam,
  'voice-recorder': () => <Recorder />,
  'screen-recorder': () => <Recorder screen />,
  'gif-maker': GifMaker,
}
