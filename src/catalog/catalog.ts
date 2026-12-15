import data from './catalog.json'
import type { Vec3 } from '../store'

export interface CatalogModel {
  id: string
  name: string
  category: string
  url: string
  thumb: string
  /** Pack scale applied to the raw model. */
  scale: number
  /** Size in world units after `scale`. */
  size: Vec3
}

export interface CatalogCategory {
  id: string
  name: string
  icon: string
}

export const CATEGORIES = data.categories as CatalogCategory[]
export const MODELS = data.models as CatalogModel[]
export const MODEL_BY_ID = new Map(MODELS.map((m) => [m.id, m]))

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Accent- and case-insensitive name search ("arvore" finds "Árvore"). */
export function searchModels(q: string): CatalogModel[] {
  const needle = fold(q.trim())
  if (!needle) return MODELS
  return MODELS.filter((m) => fold(m.name).includes(needle))
}
