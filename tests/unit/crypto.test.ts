import { describe, expect, it } from 'vitest'
import { decryptText, encryptText } from '../../src/lib/crypto'
import { totp } from '../../src/lib/totp'

describe('crypto', () => {
  it('round-trips AES-GCM text', async () => {
    const cipher = await encryptText('secret payload', 'passphrase')
    expect(cipher).not.toContain('secret')
    await expect(decryptText(cipher, 'passphrase')).resolves.toBe('secret payload')
    await expect(decryptText(cipher, 'wrong-password')).rejects.toThrow()
  })

  it('generates a 6-digit totp', async () => {
    const code = await totp('JBSWY3DPEHPK3PXP', 0)
    expect(code).toMatch(/^\d{6}$/)
  })
})
