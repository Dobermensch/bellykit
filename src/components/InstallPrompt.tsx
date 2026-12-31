import { useEffect, useState } from 'react'
import {
  dismissInstallPrompt,
  installInstructions,
  installPlatform,
  isStandaloneApp,
  readInstallDismissed,
  shouldShowInstallPrompt,
} from '../lib/pwa'

type InstallEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function InstallPrompt() {
  const [visible, setVisible] = useState(false)
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null)
  const platform = installPlatform()

  useEffect(() => {
    const show = shouldShowInstallPrompt({
      standalone: isStandaloneApp(),
      dismissed: readInstallDismissed(),
    })
    setVisible(show)
    const onPrompt = (event: Event) => {
      event.preventDefault()
      setInstallEvent(event as InstallEvent)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  if (!visible) return null

  return (
    <div className="install-pop" role="dialog" aria-labelledby="install-title">
      <h2 id="install-title">Add Bellykit to your home screen</h2>
      <p>{installInstructions(platform)}</p>
      <div className="install-actions">
        {installEvent && (
          <button className="btn" onClick={async () => {
            await installEvent.prompt()
            const choice = await installEvent.userChoice
            if (choice.outcome === 'accepted') setVisible(false)
          }}>Install</button>
        )}
        <button className="ghost" onClick={() => {
          dismissInstallPrompt()
          setVisible(false)
        }}>Not now</button>
      </div>
    </div>
  )
}
