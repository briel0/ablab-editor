import data from './catalog.json'
import type { Vec3 } from '../store'

export interface CatalogModel {
  id: string
  name: string
  /** English name (from catalog/selection.json). */
  en?: string
  category: string
  url: string
  thumb: string
  /** Degrees, see front.ts. */
  front?: number
  /** Pack scale applied to the raw model. */
  scale: number
  /** Size in world units after `scale`. */
  size: Vec3
}

export interface CatalogCategory {
  id: string
  name: string
  en?: string
  icon: string
}

export const CATEGORIES = data.categories as CatalogCategory[]
export const MODELS = data.models as CatalogModel[]
export const MODEL_BY_ID = new Map(MODELS.map((m) => [m.id, m]))

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Accent- and case-insensitive ("arvore" finds "Árvore"). */
export const searchName = (name: string, q: string) => fold(name).includes(fold(q.trim()))

/** Searches both languages: "tree" finds "Árvore" in Portuguese too. */
export function searchModels(q: string): CatalogModel[] {
  if (!q.trim()) return MODELS
  return MODELS.filter((m) => searchName(m.name, q) || (m.en !== undefined && searchName(m.en, q)))
}
