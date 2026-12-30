import { Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { AllToolsPage } from './pages/AllTools'
import { CategoryPage } from './pages/Category'
import { HomePage } from './pages/Home'
import { StaticPage } from './pages/Static'
import { ToolPage } from './pages/ToolPage'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/tools" element={<AllToolsPage />} />
        <Route path="/tools/:slug" element={<ToolPage />} />
        <Route path="/privacy" element={<StaticPage kind="privacy" />} />
        <Route path="/about" element={<StaticPage kind="about" />} />
        <Route path="/:category" element={<CategoryPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
