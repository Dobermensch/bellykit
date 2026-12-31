export const INSTALL_DISMISS_KEY = 'bellykit-install-dismissed'

export type InstallPlatform = 'ios' | 'android' | 'other'

export function isStandaloneApp(view: Pick<Window, 'matchMedia' | 'navigator'> = window) {
  const nav = view.navigator as Navigator & { standalone?: boolean }
  return view.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
}

export function installPlatform(userAgent = navigator.userAgent, platform = navigator.platform, touchPoints = navigator.maxTouchPoints): InstallPlatform {
  if (/iPhone|iPad|iPod/i.test(userAgent) || (platform === 'MacIntel' && touchPoints > 1)) return 'ios'
  if (/Android/i.test(userAgent)) return 'android'
  return 'other'
}

export function shouldShowInstallPrompt(options: {
  userAgent?: string
  platform?: string
  touchPoints?: number
  standalone?: boolean
  dismissed?: boolean
}) {
  if (options.standalone) return false
  if (options.dismissed) return false
  return installPlatform(options.userAgent, options.platform, options.touchPoints) !== 'other'
}

export function installInstructions(platform: InstallPlatform) {
  if (platform === 'ios') return 'On iPhone or iPad, tap Share, then Add to Home Screen.'
  if (platform === 'android') return 'On Android, open the browser menu, then tap Install app or Add to Home screen.'
  return ''
}

export function readInstallDismissed(storage: Pick<Storage, 'getItem'> = localStorage) {
  return storage.getItem(INSTALL_DISMISS_KEY) === '1'
}

export function dismissInstallPrompt(storage: Pick<Storage, 'setItem'> = localStorage) {
  storage.setItem(INSTALL_DISMISS_KEY, '1')
}

export function registerServiceWorker(enabled = import.meta.env.PROD) {
  if (!enabled || !('serviceWorker' in navigator)) return Promise.resolve(null)
  return navigator.serviceWorker.register('/sw.js')
}
