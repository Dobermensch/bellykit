import { fireEvent, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TOOL_COMPONENTS } from '../../src/tools/registry'

function renderTool(slug: string) {
  const Comp = TOOL_COMPONENTS[slug]
  return render(<Comp />)
}

describe('tool outputs match the tool name', () => {
  it('returns distinct text for the previously generic tools', async () => {
    const user = userEvent.setup()
    const cases: [string, string, RegExp][] = [
      ['octal-converter', '64', /^100$/],
      ['small-caps-text', 'belly', /ʙᴇʟʟʏ/],
      ['smart-quotes', '"hi"', /“hi”/],
      ['hashtag-formatter', 'belly kit tools', /#belly #kit #tools/],
      ['extract-phone-numbers', '(415) 555-0100', /\(415\) 555-0100/],
      ['ip-range-to-cidr', '192.168.1.0-192.168.1.255', /192\.168\.1\.0\/24/],
      ['relative-time', '2000-01-01', /ago/],
      ['curl-converter', "curl -X POST https://example.test -H 'Accept: text/plain' -d 'a=1'", /POST/],
      ['json-unflatten', '{"d[0]":"z"}', /"d": \[\s*"z"/],
      ['mock-csv', 'ignored', /Ada Lovelace/],
    ]
    for (const [slug, sample, pattern] of cases) {
      const view = renderTool(slug)
      fireEvent.change(view.container.querySelector('textarea')!, { target: { value: sample } })
      await waitFor(() => expect(view.container.querySelector('.out')!.textContent).toMatch(pattern))
      view.unmount()
    }

    const diff = renderTool('text-diff')
    expect(diff.container.textContent).toMatch(/- beta|\+ gamma|beta/)
    diff.unmount()

    const html = renderTool('html-to-pdf')
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await user.click(within(html.container).getByRole('button', { name: 'Export PDF' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    html.unmount()

    const sci = renderTool('scientific-calculator')
    fireEvent.change(sci.container.querySelector('input')!, { target: { value: 'sqrt(9)+cos(0)' } })
    await user.click(within(sci.container).getByRole('button', { name: 'Calculate' }))
    expect(await sci.findByText('4')).toBeInTheDocument()
    sci.unmount()

    const bg = renderTool('background-generator')
    expect(bg.container.textContent).toContain('linear-gradient')
    bg.unmount()

    const key = renderTool('ssh-key-generator')
    await user.click(within(key.container).getByRole('button', { name: 'Generate' }))
    await waitFor(() => expect(key.container.textContent).toContain('PRIVATE KEY'))
    key.unmount()

    const bill = renderTool('bill-generator')
    expect(bill.container.textContent).toContain('Bill')
    bill.unmount()
    click.mockRestore()
  })
})
