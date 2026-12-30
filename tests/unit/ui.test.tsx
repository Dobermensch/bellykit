import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import App from '../../src/App'
import { DropZone } from '../../src/components/DropZone'
import { Layout } from '../../src/components/Layout'
import { AllToolsPage } from '../../src/pages/AllTools'
import { CategoryPage } from '../../src/pages/Category'
import { HomePage } from '../../src/pages/Home'
import { StaticPage } from '../../src/pages/Static'
import { ToolPage } from '../../src/pages/ToolPage'
import { CopyBtn, DualTool, Fields, FilePick, Num, Output, TransformTool, Txt } from '../../src/tools/kit'
import { writeFavorites, pushRecent } from '../../src/lib/storage'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

describe('pages and layout', () => {
  it('renders home, favorites, and recents', async () => {
    writeFavorites(['jwt-decoder'])
    pushRecent('json-formatter')
    renderAt('/')
    expect(screen.getByRole('heading', { name: /Everyday tools/ })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'JWT Decoder' }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('link', { name: 'JSON Formatter' }).length).toBeGreaterThan(0)
  })

  it('searches the catalog and filters a category', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <AllToolsPage />
      </MemoryRouter>,
    )
    await user.type(screen.getByPlaceholderText('Search the catalog'), 'jwt decoder')
    expect(screen.getByRole('heading', { name: 'JWT Decoder' })).toBeInTheDocument()
    render(
      <MemoryRouter initialEntries={['/images']}>
        <Routes>
          <Route path="/:category" element={<CategoryPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: 'Images' })).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText('Filter Images tools'), 'compress')
    expect(screen.getByRole('heading', { name: 'Image Compress' })).toBeInTheDocument()
  })

  it('shows static, missing, and unknown category pages', () => {
    render(<MemoryRouter><StaticPage kind="about" /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'About Bellykit' })).toBeInTheDocument()
    render(<MemoryRouter><StaticPage kind="privacy" /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Privacy' })).toBeInTheDocument()
    render(<MemoryRouter><StaticPage kind="missing" /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    render(
      <MemoryRouter initialEntries={['/not-a-category']}>
        <Routes>
          <Route path="/:category" element={<CategoryPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getAllByRole('heading', { name: 'Page not found' }).length).toBeGreaterThan(0)
  })

  it('opens a tool, toggles favorite, and reports a missing tool', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/tools/jwt-decoder']}>
        <Routes>
          <Route path="/tools/:slug" element={<ToolPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: 'JWT Decoder' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add favorite' }))
    expect(screen.getByRole('button', { name: 'Remove favorite' })).toBeInTheDocument()
    render(
      <MemoryRouter initialEntries={['/tools/missing-tool']}>
        <Routes>
          <Route path="/tools/:slug" element={<ToolPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: 'Tool not found' })).toBeInTheDocument()
  })

  it('opens search from the layout and navigates with enter', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/tools/:slug" element={<ToolPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    await user.click(screen.getByRole('button', { name: 'Menu' }))
    await user.click(screen.getAllByRole('button', { name: 'Search' })[0])
    const box = screen.getByPlaceholderText('Search Bellykit tools')
    await user.type(box, 'jwt decoder')
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('heading', { name: 'JWT Decoder' })).toBeInTheDocument()
  })

  it('closes search from the backdrop and opens a result link', async () => {
    const user = userEvent.setup()
    writeFavorites(['not-a-real-tool'])
    render(
      <MemoryRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/tools/:slug" element={<ToolPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: 'not-a-real-tool' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Search tools/ }))
    await user.click(screen.getByPlaceholderText('Search Bellykit tools'))
    fireEvent.keyDown(screen.getByPlaceholderText('Search Bellykit tools'), { key: 'Escape' })
    expect(screen.queryByPlaceholderText('Search Bellykit tools')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Search tools/ }))
    await user.type(screen.getByPlaceholderText('Search Bellykit tools'), 'jwt decoder')
    await user.click(screen.getAllByRole('link', { name: /JWT Decoder/ }).at(-1)!)
    expect(await screen.findByRole('heading', { name: 'JWT Decoder' })).toBeInTheDocument()
  })

  it('detects a dropped json file and a pasted file', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <DropZone />
      </MemoryRouter>,
    )
    const file = new File(['{"a":1}'], 'data.json', { type: 'application/json' })
    await user.upload(document.querySelector('input[type=file]') as HTMLInputElement, file)
    expect(await screen.findByText(/JSON data/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'JSON Formatter' })).toHaveAttribute('href', '/tools/json-formatter?handoff=1')
    const zone = document.querySelector('.drop')!
    fireEvent.dragOver(zone)
    fireEvent.dragLeave(zone)
    fireEvent.drop(zone, { dataTransfer: { files: [new File(['hello'], 'note.txt', { type: 'text/plain' })] } })
    expect(await screen.findByText(/Text file/)).toBeInTheDocument()
    const paste = new Event('paste') as ClipboardEvent
    Object.defineProperty(paste, 'clipboardData', { value: { items: [{ kind: 'file', getAsFile: () => new File(['{}'], 'paste.json', { type: 'application/json' }) }] } })
    window.dispatchEvent(paste)
    expect(await screen.findByText('paste.json')).toBeInTheDocument()
  })

  it('shows a drop-zone error when a file cannot be read', async () => {
    const detect = await import('../../src/lib/detect')
    const spy = vi.spyOn(detect, 'detectFile').mockRejectedValue(new Error('disk failed'))
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <DropZone />
      </MemoryRouter>,
    )
    await user.upload(document.querySelector('input[type=file]') as HTMLInputElement, new File(['x'], 'bad.bin'))
    expect(await screen.findByText('disk failed')).toBeInTheDocument()
    spy.mockRestore()
  })
})

describe('kit controls', () => {
  it('transforms text, compares, copies, and picks files', async () => {
    const user = userEvent.setup()
    render(<TransformTool run={(s) => s.toUpperCase()} />)
    await user.type(screen.getByPlaceholderText('Paste input'), 'belly')
    expect(screen.getByText('BELLY')).toBeInTheDocument()
    render(<TransformTool live={false} run={() => { throw new Error('bad input') }} />)
    await user.click(screen.getAllByRole('button', { name: 'Run' })[0])
    expect(screen.getByText('bad input')).toBeInTheDocument()
    render(<DualTool run={(a, b) => `${a}|${b}`} />)
    await user.type(screen.getByPlaceholderText('Left'), 'A')
    await user.type(screen.getByPlaceholderText('Right'), 'B')
    await user.click(screen.getByRole('button', { name: 'Compare' }))
    expect(screen.getByText('A|B')).toBeInTheDocument()
    render(<DualTool run={() => { throw 'bad compare' }} />)
    await user.click(screen.getAllByRole('button', { name: 'Compare' }).at(-1)!)
    expect(screen.getByText('Could not compare those inputs')).toBeInTheDocument()
    render(<Output value="ready" />)
    await user.click(screen.getAllByRole('button', { name: 'Copy' }).at(-1)!)
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
    render(<CopyBtn text="x" />)
    let picked: File | null = null
    render(<FilePick file={null} onFile={(f) => { picked = f }} />)
    const input = document.querySelectorAll('input[type=file]')[0] as HTMLInputElement
    await user.upload(input, new File(['a'], 'a.txt'))
    expect(picked?.name).toBe('a.txt')
    render(<Fields><Num label="Count" value={2} onChange={() => {}} /><Txt label="Name" value="Ada" onChange={() => {}} /></Fields>)
    expect(screen.getByDisplayValue('Ada')).toBeInTheDocument()
  })
})
