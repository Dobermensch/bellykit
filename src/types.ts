export type CategoryId =
  | 'images'
  | 'pdf'
  | 'data'
  | 'developer'
  | 'text'
  | 'design'
  | 'files'
  | 'utilities'
  | 'business'
  | 'social'
  | 'security'
  | 'media'

export type Category = {
  id: CategoryId
  name: string
  blurb: string
  accent: string
}

export type ToolMeta = {
  slug: string
  name: string
  description: string
  categories: CategoryId[]
  keywords: string[]
  popular?: boolean
  accepts?: string[]
}
