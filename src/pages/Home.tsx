import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CATEGORIES, POPULAR, QUICK_ACTIONS, TOOL_MAP, TOOLS, toolsInCategory } from '../catalog'
import { DropZone } from '../components/DropZone'
import { readFavorites, readRecent } from '../lib/storage'

export function HomePage() {
  const [favs, setFavs] = useState<string[]>([])
  const [recent, setRecent] = useState<string[]>([])
  useEffect(() => {
    const refresh = () => {
      setFavs(readFavorites())
      setRecent(readRecent())
    }
    refresh()
    window.addEventListener('bellykit:prefs', refresh)
    return () => window.removeEventListener('bellykit:prefs', refresh)
  }, [])

  return (
    <div className="page">
      <div className="hero">
        <div className="kicker">{TOOLS.length} tools · free · no account</div>
        <h1>Everyday tools that never leave your browser.</h1>
        <p className="lede">
          Bellykit is a private workshop for images, PDFs, data, code, and daily chores.
          Drop a file, pick a tool, and keep the work on this device.
        </p>
      </div>
      <DropZone />
      <div className="section">
        <h2>Quick actions</h2>
        <div className="quick">
          {QUICK_ACTIONS.map((slug) => (
            <Link key={slug} className="chip" to={`/tools/${slug}`}>{TOOL_MAP.get(slug)?.name}</Link>
          ))}
        </div>
      </div>
      <div className="section">
        <h2>Recently used</h2>
        {recent.length === 0 ? <p className="muted">Open a tool and it will appear here.</p> : (
          <div className="grid tools">
            {recent.map((slug) => TOOL_MAP.get(slug)).filter(Boolean).map((tool) => (
              <Link key={tool!.slug} className="card" to={`/tools/${tool!.slug}`}>
                <h3>{tool!.name}</h3>
                <p>{tool!.description}</p>
              </Link>
            ))}
          </div>
        )}
      </div>
      <div className="section">
        <h2>Favorites</h2>
        {favs.length === 0 ? <p className="muted">Star a tool from its page to pin it here and in the sidebar.</p> : (
          <div className="grid tools">
            {favs.map((slug) => TOOL_MAP.get(slug)).filter(Boolean).map((tool) => (
              <Link key={tool!.slug} className="card" to={`/tools/${tool!.slug}`}>
                <h3>{tool!.name}</h3>
                <p>{tool!.description}</p>
              </Link>
            ))}
          </div>
        )}
      </div>
      <div className="section">
        <h2>Browse 12 categories</h2>
        <div className="grid cats">
          {CATEGORIES.map((cat, i) => (
            <Link key={cat.id} className="card" to={`/${cat.id}`}>
              <div className="kicker">{String(i + 1).padStart(2, '0')} · {toolsInCategory(cat.id).length} tools</div>
              <h3>{cat.name}</h3>
              <p>{cat.blurb}</p>
            </Link>
          ))}
        </div>
      </div>
      <div className="section">
        <h2>Popular tools</h2>
        <div className="grid tools">
          {POPULAR.map((tool) => (
            <Link key={tool.slug} className="card" to={`/tools/${tool.slug}`}>
              <div className="kicker">{tool.categories[0]}</div>
              <h3>{tool.name}</h3>
              <p>{tool.description}</p>
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
