import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { TOOLS, searchTools } from '../catalog'

export function AllToolsPage() {
  const [q, setQ] = useState('')
  const tools = useMemo(() => searchTools(q), [q])
  return (
    <div className="page">
      <h1>All tools</h1>
      <p className="lede">{TOOLS.length} working browser tools. Search by name, category, or keyword.</p>
      <input type="text" placeholder="Search the catalog" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="grid tools" style={{ marginTop: 16 }}>
        {tools.map((tool) => (
          <Link key={tool.slug} className="card" to={`/tools/${tool.slug}`}>
            <div className="kicker">{tool.categories.join(' · ')}</div>
            <h3>{tool.name}</h3>
            <p>{tool.description}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}
