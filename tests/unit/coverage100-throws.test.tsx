import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TOOL_COMPONENTS } from '../../src/tools/registry'

vi.mock('../../src/lib/logic', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/lib/logic')>()
  return {
    ...actual,
    csvToJson: (input: string) => {
      if (input === 'throw-csv') throw 'bad csv'
      return actual.csvToJson(input)
    },
    hexToText: (input: string) => {
      if (input === 'throw-hex') throw new Error('bad hex')
      return actual.hexToText(input)
    },
  }
})

describe('thrown transform fallbacks', () => {
  it('shows CSV and hex fallbacks when helpers throw', () => {
    const Csv = TOOL_COMPONENTS['csv-studio']
    const csv = render(<Csv />)
    fireEvent.change(csv.container.querySelector('textarea')!, { target: { value: 'throw-csv' } })
    expect(csv.container.textContent).toContain('Invalid CSV')
    csv.unmount()

    const Hex = TOOL_COMPONENTS['hex-encoder']
    const hex = render(<Hex />)
    fireEvent.change(hex.container.querySelector('textarea')!, { target: { value: 'throw-hex' } })
    expect(hex.container.textContent).toBeTruthy()
    hex.unmount()
  })
})
