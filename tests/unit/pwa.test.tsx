import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InstallPrompt } from '../../src/components/InstallPrompt'
import { Layout } from '../../src/components/Layout'
import {
  dismissInstallPrompt,
  installInstructions,
  installPlatform,
  isStandaloneApp,
  readInstallDismissed,
  registerServiceWorker,
  shouldShowInstallPrompt,
} from '../../src/lib/pwa'

function stubNavigator(userAgent: string, extra: Record<string, unknown> = {}) {
  vi.stubGlobal('navigator', {
    userAgent,
    platform: extra.platform ?? 'Linux',
    maxTouchPoints: extra.maxTouchPoints ?? 0,
    standalone: extra.standalone,
    serviceWorker: extra.serviceWorker,
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('pwa install prompt', () => {
  it('shows iPhone and Android instructions and stays hidden on desktop', () => {
    expect(installPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe('ios')
    expect(installPlatform('Mozilla/5.0 (Linux; Android 14)')).toBe('android')
    expect(installPlatform('Mozilla/5.0', 'MacIntel', 5)).toBe('ios')
    expect(installPlatform('Mozilla/5.0 (X11; Linux x86_64)')).toBe('other')
    expect(installInstructions('ios')).toMatch(/Share, then Add to Home Screen/)
    expect(installInstructions('android')).toMatch(/Install app or Add to Home screen/)
    expect(installInstructions('other')).toBe('')
    expect(shouldShowInstallPrompt({ userAgent: 'iPhone', standalone: false, dismissed: false })).toBe(true)
    expect(shouldShowInstallPrompt({ userAgent: 'Android', standalone: true, dismissed: false })).toBe(false)
    expect(shouldShowInstallPrompt({ userAgent: 'Android', standalone: false, dismissed: true })).toBe(false)
    expect(shouldShowInstallPrompt({ userAgent: 'Desktop', standalone: false, dismissed: false })).toBe(false)
  })

  it('reads standalone display mode and remembers a dismissal', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    expect(isStandaloneApp()).toBe(true)
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    stubNavigator('iPhone', { standalone: true })
    expect(isStandaloneApp(window)).toBe(true)
    dismissInstallPrompt()
    expect(readInstallDismissed()).toBe(true)
  })

  it('shows the mobile popup, can install, and stays dismissed after navigation', async () => {
    stubNavigator('Mozilla/5.0 (Linux; Android 14)')
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    const prompt = vi.fn(async () => {})
    render(<MemoryRouter><Layout /></MemoryRouter>)
    expect(await screen.findByRole('dialog', { name: /home screen/i })).toBeInTheDocument()
    expect(screen.getByText(/Install app or Add to Home screen/)).toBeInTheDocument()
    const event = new Event('beforeinstallprompt') as Event & { prompt: typeof prompt; userChoice: Promise<{ outcome: string }> }
    event.prompt = prompt
    event.userChoice = Promise.resolve({ outcome: 'accepted' })
    window.dispatchEvent(event)
    fireEvent.click(await screen.findByRole('button', { name: 'Install' }))
    expect(prompt).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    render(<MemoryRouter initialEntries={['/tools']}><Layout /></MemoryRouter>)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows iPhone share instructions and hides the popup in a home-screen app', () => {
    stubNavigator('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    const view = render(<InstallPrompt />)
    expect(screen.getByText(/tap Share, then Add to Home Screen/)).toBeInTheDocument()
    view.unmount()
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    render(<InstallPrompt />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('registers the service worker only when enabled', async () => {
    const register = vi.fn(async () => ({ scope: '/' }))
    stubNavigator('Desktop', { serviceWorker: { register } })
    expect(await registerServiceWorker(false)).toBeNull()
    expect(register).not.toHaveBeenCalled()
    await registerServiceWorker(true)
    expect(register).toHaveBeenCalledWith('/sw.js')
  })
})
