export function StaticPage({ kind }: { kind: 'privacy' | 'about' }) {
  if (kind === 'privacy') {
    return (
      <div className="page">
        <h1>Privacy</h1>
        <p className="lede">Bellykit processes files and text in your browser. Favorites and recent tools stay in local storage on this device.</p>
        <p>The HTTP Client is the exception that talks to a URL you type, because that is the point of the tool. Everything else is designed to run locally.</p>
      </div>
    )
  }
  return (
    <div className="page">
      <h1>About Bellykit</h1>
      <p className="lede">Bellykit is an independent browser toolbox. It is not affiliated with JellyKit or any cloud converter.</p>
      <p>Open a tool, drop a file, and export the result. There is no account, no watermark, and no daily cap.</p>
    </div>
  )
}
