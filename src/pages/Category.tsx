import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CATEGORIES, toolsInCategory } from '../catalog'

export function CategoryPage() {
  const { category } = useParams()
  const cat = CATEGORIES.find((c) => c.id === category)
  const [q, setQ] = useState('')
  const tools = useMemo(() => {
    const list = cat ? toolsInCategory(cat.id) : []
    const query = q.trim().toLowerCase()
    return query ? list.filter((t) => `${t.name} ${t.description}`.toLowerCase().includes(query)) : list
  }, [cat, q])
  if (!cat) {
    return (
      <div className="page">
        <h1>Page not found</h1>
        <p className="lede">That address is not a Bellykit category or tool.</p>
        <Link to="/tools">Browse tools</Link>
      </div>
    )
  }
  return (
    <div className="page">
      <div className="kicker">{toolsInCategory(cat.id).length} tools</div>
      <h1>{cat.name}</h1>
      <p className="lede">{cat.blurb}</p>
      <input type="text" placeholder={`Filter ${cat.name} tools`} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="grid tools" style={{ marginTop: 16 }}>
        {tools.map((tool) => (
          <Link key={tool.slug} className="card" to={`/tools/${tool.slug}`}>
            <h3>{tool.name}</h3>
            <p>{tool.description}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}
