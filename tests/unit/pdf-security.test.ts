import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { createElement } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { decryptPdf, encryptPdf, permissionFlags } from '../../src/lib/pdfCrypt'
import { redactPdf, unlockPdf } from '../../src/lib/pdfTools'
import { TOOL_COMPONENTS } from '../../src/tools/registry'

async function samplePdf() {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage([320, 240])
  page.drawText('Keep this', { x: 24, y: 160, size: 16, font })
  page.drawText('CONFIDENTIAL', { x: 24, y: 120, size: 16, font })
  return new Uint8Array(await doc.save())
}

function inflatedStreams(bytes: Uint8Array) {
  const text = Buffer.from(bytes)
  const found: string[] = []
  let index = 0
  while (index < text.length) {
    const start = text.indexOf('stream', index)
    if (start < 0) break
    const end = text.indexOf('endstream', start)
    if (end < 0) break
    let raw = text.subarray(start + 6, end)
    if (raw[0] === 13 || raw[0] === 10) raw = raw.subarray(raw[0] === 13 && raw[1] === 10 ? 2 : 1)
    if (raw.at(-1) === 10) raw = raw.subarray(0, -1)
    try { found.push(inflateSync(raw).toString('latin1')) } catch { found.push(raw.toString('latin1')) }
    index = end + 9
  }
  return found.join('\n')
}

describe('pdf security', () => {
  it('removes redacted text from every stored stream', async () => {
    const redacted = new Uint8Array(await (await redactPdf(new Blob([await samplePdf()], { type: 'application/pdf' }), 'CONFIDENTIAL')).arrayBuffer())
    const streams = inflatedStreams(redacted)
    expect(streams).not.toMatch(/CONFIDENTIAL|434F4E464944454E5449414C/i)
    expect(streams).toMatch(/Keep this|4B656570/)
  })

  it('encrypts, restricts, and decrypts original page content', async () => {
    const source = await samplePdf()
    expect(await decryptPdf(source, '')).toBe(source)
    const encrypted = await encryptPdf(source, 'secret', permissionFlags({ print: false, modify: false, copy: false }))
    expect(Buffer.from(encrypted).includes('/Encrypt')).toBe(true)
    await expect(decryptPdf(encrypted, 'wrong')).rejects.toThrow(/password/)
    const plain = await decryptPdf(encrypted, 'secret')
    const doc = await PDFDocument.load(plain)
    expect(doc.getPage(0).getWidth()).toBe(320)
    expect(inflatedStreams(plain)).toMatch(/CONFIDENTIAL|434F4E464944454E5449414C/i)
    const unlocked = await unlockPdf(new Blob([encrypted], { type: 'application/pdf' }), 'secret')
    expect(unlocked.note).toMatch(/Original page content/)
    expect((await PDFDocument.load(await unlocked.blob.arrayBuffer())).getPage(0).getHeight()).toBe(240)
    expect(permissionFlags({ print: true, modify: true, copy: true })).toBe(-4)
    await expect(decryptPdf(new TextEncoder().encode('%PDF-1.7\n/Encrypt\n'), 'x')).rejects.toThrow(/encryption dictionary/)
  })

  it('opens an AES-128 file whose crypt filter lists Length before the key length', async () => {
    const bytes = new Uint8Array(readFileSync('tests/pdf-samples/aes128-nested-length.pdf'))
    const dict = new TextDecoder('latin1').decode(bytes)
    expect(dict.indexOf('/Length 16')).toBeGreaterThan(-1)
    expect(dict.indexOf('/Length 16')).toBeLessThan(dict.indexOf('/Length 128'))
    await expect(decryptPdf(bytes, 'wrong')).rejects.toThrow(/password/)
    const plain = await decryptPdf(bytes, 'userpw')
    expect((await PDFDocument.load(plain)).getPage(0).getWidth()).toBe(300)
    const unlocked = await unlockPdf(new Blob([bytes], { type: 'application/pdf' }), 'userpw')
    expect(unlocked.note).toMatch(/Original page content/)
    expect((await PDFDocument.load(await unlocked.blob.arrayBuffer())).getPage(0).getHeight()).toBe(200)
  })

  it('decrypts RC4 and AES-256 files and rejects bad passwords', async () => {
    for (const name of ['enc40.pdf', 'enc128.pdf', 'enc256.pdf']) {
      const bytes = new Uint8Array(readFileSync(`tests/pdf-samples/${name}`))
      await expect(decryptPdf(bytes, 'nope')).rejects.toThrow(/password/)
      const plain = await decryptPdf(bytes, 'user')
      expect((await PDFDocument.load(plain)).getPage(0).getWidth()).toBe(300)
    }
    const missing = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< /Filter /Standard /R 3 /O (ow\\ner\\101\\)x) /U (us\\ter) >>\nendobj\ntrailer\n<< /Encrypt 1 0 R >>\n')
    await expect(decryptPdf(missing, 'x')).rejects.toThrow(/password/)
    const noHash = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< /Filter /Standard /R 3 >>\nendobj\ntrailer\n<< /Encrypt 1 0 R >>\n')
    await expect(decryptPdf(noHash, 'x')).rejects.toThrow(/password hashes/)
    const r6 = new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<< /Filter /Standard /R 6 /V 5 /U <00> /O <00> >>\nendobj\n/Type /XRef /Encrypt 1 0 R\n')
    await expect(decryptPdf(r6, 'x')).rejects.toThrow()
    const aes256 = new Uint8Array(readFileSync('tests/pdf-samples/enc256.pdf'))
    const stripped = new TextDecoder('latin1').decode(aes256).replace(/\/UE\s*<[0-9A-Fa-f]+>/, '')
    await expect(decryptPdf(Uint8Array.from(stripped, (ch) => ch.charCodeAt(0)), 'user')).rejects.toThrow(/file key/)
    const tiny = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Size 2 >>\n')
    expect((await encryptPdf(tiny, 'secret')).byteLength).toBeGreaterThan(40)
    const encrypted = await encryptPdf(await samplePdf(), 'secret')
    const text = new TextDecoder('latin1').decode(encrypted)
    const trailerAt = text.lastIndexOf('trailer')
    const patched = new Uint8Array(encrypted.length + 12)
    patched.set(encrypted.subarray(0, trailerAt))
    const trailer = text.slice(trailerAt).replace('>>', '/Info 1 0 R >>')
    patched.set(new TextEncoder().encode(trailer), trailerAt)
    expect((await decryptPdf(patched.subarray(0, trailerAt + trailer.length), 'secret')).byteLength).toBeGreaterThan(100)
  }, 20000)

  it('runs protect, restrict, and change-password tools', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const file = new File([await samplePdf()], 'doc.pdf', { type: 'application/pdf' })
    for (const slug of ['pdf-protect', 'pdf-restrict', 'pdf-change-password']) {
      const Comp = TOOL_COMPONENTS[slug]
      const view = render(createElement(Comp))
      fireEvent.change(view.container.querySelector('input[type=file]')!, { target: { files: [file] } })
      const passwords = view.container.querySelectorAll('input[type=password]')
      passwords.forEach((input) => fireEvent.change(input, { target: { value: 'secret' } }))
      if (slug === 'pdf-restrict') {
        fireEvent.click(screen.getByLabelText('Allow printing'))
        fireEvent.click(screen.getByLabelText('Allow modifying'))
        fireEvent.click(screen.getByLabelText('Allow copying'))
      }
      fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
      await waitFor(() => expect(click).toHaveBeenCalled())
      view.unmount()
      click.mockClear()
    }
    const Protect = TOOL_COMPONENTS['pdf-protect']
    const view = render(createElement(Protect))
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    fireEvent.change(view.container.querySelector('input[type=file]')!, { target: { files: [file] } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(await screen.findByText('Enter a password')).toBeInTheDocument()
    click.mockRestore()
  })
})
