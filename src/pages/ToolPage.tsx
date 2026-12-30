import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { TOOL_MAP } from '../catalog'
import { notifyPrefs } from '../components/Layout'
import { pushRecent, readFavorites, toggleFavorite } from '../lib/storage'
import { TOOL_COMPONENTS } from '../tools/registry'

export function ToolPage() {
  const { slug = '' } = useParams()
  const tool = TOOL_MAP.get(slug)
  const Comp = TOOL_COMPONENTS[slug]
  const [fav, setFav] = useState(false)

  useEffect(() => {
    if (!tool) return
    pushRecent(tool.slug)
    setFav(readFavorites().includes(tool.slug))
    notifyPrefs()
    document.title = `${tool.name} · Bellykit`
  }, [tool])

  if (!tool || !Comp) {
    return (
      <div className="page">
        <h1>Tool not found</h1>
        <Link to="/tools">Back to the catalog</Link>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="tool-head">
        <div>
          <div className="kicker">{tool.categories.join(' · ')}</div>
          <h1>{tool.name}</h1>
          <p className="lede">{tool.description}</p>
        </div>
        <button
          className="star"
          aria-label={fav ? 'Remove favorite' : 'Add favorite'}
          onClick={() => {
            const next = toggleFavorite(tool.slug)
            setFav(next.includes(tool.slug))
            notifyPrefs()
          }}
        >
          {fav ? '★' : '☆'}
        </button>
      </div>
      <div className="panel">
        <Comp />
      </div>
    </div>
  )
}
