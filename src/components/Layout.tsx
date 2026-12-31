import { useEffect, useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { CATEGORIES, TOOLS, searchTools, toolsInCategory } from '../catalog'
import { readFavorites, readRecent } from '../lib/storage'
import { TOOL_MAP } from '../catalog'
import { InstallPrompt } from './InstallPrompt'

export function Layout() {
  const [open, setOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [favs, setFavs] = useState<string[]>([])
  const [recent, setRecent] = useState<string[]>([])
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    setFavs(readFavorites())
    setRecent(readRecent())
    setOpen(false)
  }, [location.pathname])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setQuery('')
        setSearchOpen(true)
      }
      if (e.key === 'Escape') setSearchOpen(false)
    }
    const onStorage = () => {
      setFavs(readFavorites())
      setRecent(readRecent())
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('bellykit:prefs', onStorage)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('bellykit:prefs', onStorage)
    }
  }, [])

  const hits = useMemo(() => searchTools(query).slice(0, 12), [query])

  return (
    <div className="shell">
      <InstallPrompt />
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <Link to="/" className="brand">
          <img className="brand-mark" src="/favicon.svg" alt="" />
          <div>
            <div className="brand-name">Bellykit</div>
            <div className="brand-sub">Tools that stay on your device</div>
          </div>
        </Link>
        <button className="search-btn" onClick={() => { setQuery(''); setSearchOpen(true) }}>
          <span>Search tools</span>
          <span>Ctrl/⌘ K</span>
        </button>
        <nav className="nav-section">
          <div className="nav-label">Browse</div>
          <NavLink to="/tools" className="nav-link">
            All tools <span className="nav-count">{TOOLS.length}</span>
          </NavLink>
          {CATEGORIES.map((cat) => (
            <NavLink key={cat.id} to={`/${cat.id}`} className="nav-link">
              {cat.name} <span className="nav-count">{toolsInCategory(cat.id).length}</span>
            </NavLink>
          ))}
        </nav>
        <nav className="nav-section">
          <div className="nav-label">Favorites</div>
          {favs.length === 0 && <div className="nav-link">Star a tool to pin it</div>}
          {favs.map((slug) => (
            <NavLink key={slug} to={`/tools/${slug}`} className="nav-link">
              {TOOL_MAP.get(slug)?.name ?? slug}
            </NavLink>
          ))}
        </nav>
        <nav className="nav-section">
          <div className="nav-label">Recent</div>
          {recent.slice(0, 6).map((slug) => (
            <NavLink key={slug} to={`/tools/${slug}`} className="nav-link">
              {TOOL_MAP.get(slug)?.name ?? slug}
            </NavLink>
          ))}
        </nav>
        <nav className="nav-section">
          <NavLink to="/about" className="nav-link">About</NavLink>
          <NavLink to="/privacy" className="nav-link">Privacy</NavLink>
        </nav>
      </aside>
      <div className="main">
        <div className="topbar">
          <button className="ghost" onClick={() => setOpen((v) => !v)}>Menu</button>
          <Link to="/" className="brand-name">Bellykit</Link>
          <button className="ghost" onClick={() => { setQuery(''); setSearchOpen(true) }}>Search</button>
        </div>
        <Outlet />
        <footer className="footer">
          Bellykit runs in your browser. Files are not uploaded. {TOOLS.length} working tools across 12 categories.
        </footer>
      </div>
      {searchOpen && (
        <div className="modal-backdrop" onClick={() => setSearchOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus
              type="text"
              placeholder="Search Bellykit tools"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && hits[0]) {
                  navigate(`/tools/${hits[0].slug}`)
                  setSearchOpen(false)
                }
              }}
            />
            <div className="stack" style={{ marginTop: 10 }}>
              {hits.map((tool) => (
                <Link
                  key={tool.slug}
                  className="search-hit"
                  to={`/tools/${tool.slug}`}
                  onClick={() => setSearchOpen(false)}
                >
                  <strong>{tool.name}</strong>
                  <div className="muted">{tool.description}</div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export function notifyPrefs() {
  window.dispatchEvent(new Event('bellykit:prefs'))
}
