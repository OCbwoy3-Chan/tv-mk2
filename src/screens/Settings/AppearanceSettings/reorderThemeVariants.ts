import {
  getColorSets,
  type SemanticColors,
  type ThemeRecord,
} from '#/features/themes/types'

/** Order is a permutation of the original indices, including the base at 0. */
export function reorderThemeVariants(
  record: ThemeRecord,
  order: number[],
): ThemeRecord {
  const variants = record.variants ?? []
  if (order[0] === 0) {
    return {
      ...record,
      variants: order.slice(1).map(index => variants[index - 1]),
    }
  }

  // Resolve inheritance before changing the base, then store only differences.
  const sets = getColorSets(record)
  const base = sets[order[0]]
  return {
    ...record,
    base,
    variants: order.slice(1).map(index => {
      const set = sets[index]
      const colors: Partial<SemanticColors> = {}
      for (const key of Object.keys(set.colors) as (keyof SemanticColors)[]) {
        if (set.colors[key] !== base.colors[key]) colors[key] = set.colors[key]
      }
      return {name: set.name, colors}
    }),
  }
}
