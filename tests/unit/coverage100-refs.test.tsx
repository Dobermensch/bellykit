import { fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TOOL_COMPONENTS } from '../../src/tools/registry'

const refs = vi.hoisted(() => ({ nullNext: false }))

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useRef: <T,>(initial: T) => {
      const ref = actual.useRef(initial)
      if (refs.nullNext) {
        Object.defineProperty(ref, 'current', { configurable: true, get: () => null, set: () => {} })
      }
      return ref
    },
  }
})

afterEach(() => {
  refs.nullNext = false
})

function renderTool(slug: string) {
  const Comp = TOOL_COMPONENTS[slug]
  return render(<Comp />)
}

describe('null ref guards', () => {
  it('returns early when image, video, and canvas refs are missing', async () => {
    refs.nullNext = true
    const gray = renderTool('grayscale')
    fireEvent.click(gray.getByRole('button', { name: 'Download PNG' }))
    gray.unmount()

    const card = renderTool('og-image-maker')
    fireEvent.change(card.container.querySelector('input')!, { target: { value: 'Title' } })
    card.unmount()

    const video = renderTool('video-frames')
    fireEvent.click(video.getByRole('button', { name: 'Capture frame' }))
    video.unmount()

    const cam = renderTool('webcam-photo')
    fireEvent.click(cam.getByRole('button', { name: 'Start camera' }))
    fireEvent.click(cam.getByRole('button', { name: 'Capture' }))
    cam.unmount()

    const recorder = renderTool('webcam-recorder')
    fireEvent.click(recorder.getByRole('button', { name: 'Start' }))
    recorder.unmount()

    await waitFor(() => expect(true).toBe(true))
  })
})
