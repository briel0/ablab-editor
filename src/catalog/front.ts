import { MODEL_BY_ID } from './catalog'
import type { SceneObject } from '../store'

/**
 * Where an object's front points when its rotation is 0, degrees around the
 * vertical axis from +Z (the side the starting camera sees). Models that face
 * another way set `front` in catalog/selection.json.
 */
export const frontOf = (o: SceneObject | null | undefined): number =>
  (o?.kind === 'model' && MODEL_BY_ID.get(o.modelId ?? '')?.front) || 0
