import type { ComponentType } from 'react'
import { FILE_COMPONENTS } from './files'
import { IMAGE_COMPONENTS } from './images'
import { INTERACTIVE_COMPONENTS } from './interactive'
import { MORE_COMPONENTS } from './more'
import { PDF_COMPONENTS } from './pdf'
import { TRANSFORM_COMPONENTS } from './transforms'

const factories = {
  ...TRANSFORM_COMPONENTS,
  ...IMAGE_COMPONENTS,
  ...PDF_COMPONENTS,
  ...FILE_COMPONENTS,
  ...INTERACTIVE_COMPONENTS,
  ...MORE_COMPONENTS,
}

export const TOOL_COMPONENTS: Record<string, ComponentType> = Object.fromEntries(
  Object.entries(factories).map(([slug, factory]) => {
    const Comp = () => factory()
    Comp.displayName = slug
    return [slug, Comp]
  }),
)
