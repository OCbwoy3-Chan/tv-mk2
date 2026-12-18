export const GAP = 10
export const INNER_GAP = 4
export const DOT_SIZE = 3
export const SOURCE_SIZE = 15

/** Preserve first appearance of each source and the order of its labels. */
export function groupByLabeler<T extends {src: string}>(labels: T[]) {
  const groups = new Map<string, T[]>()
  for (const label of labels) {
    const group = groups.get(label.src)
    if (group) group.push(label)
    else groups.set(label.src, [label])
  }
  return groups
}

export function accountLabelLayout({
  width,
  labels,
  avatarSize,
  countWidth,
  totalWidth,
}: {
  width: number
  labels: {src: string; width: number}[]
  avatarSize: number
  countWidth: number
  totalWidth: number
}) {
  const groups = groupByLabeler(
    labels.map((label, index) => ({...label, index})),
  )
  const first = avatarSize + INNER_GAP
  const next = DOT_SIZE + 2 * INNER_GAP
  const total =
    labels.reduce((sum, label) => sum + label.width, 0) +
    groups.size * (first + GAP) -
    GAP +
    (labels.length - groups.size) * next
  if (total <= width) {
    return {
      visible: Array.from(groups, ([src, group]) => ({
        src,
        indices: group.map(label => label.index),
      })),
      hiddenCount: 0,
      sources: [],
      overlap: 0,
    }
  }

  // Reserve the first avatar, two insets and the gap before the counter.
  const available = width - SOURCE_SIZE - 3 * INNER_GAP
  const minStep = Math.floor(SOURCE_SIZE / 2)
  let remaining = available - countWidth
  let sourceCount = groups.size
  const visible: {src: string; indices: number[]}[] = []
  const sources: string[] = []
  let hiddenCount = labels.length

  for (const [src, group] of groups) {
    const indices: number[] = []
    for (const label of group) {
      const cost = label.width + (indices.length ? next : GAP + first)
      // A partially shown group still needs its avatar in the +N stack.
      const completesGroup = indices.length + 1 === group.length
      const after = completesGroup ? sourceCount - 1 : sourceCount
      if (cost + (after - 1) * minStep <= remaining) {
        indices.push(label.index)
        remaining -= cost
        sourceCount = after
        hiddenCount--
      }
    }
    if (indices.length) visible.push({src, indices})
    if (indices.length < group.length) sources.push(src)
  }

  // Increase overlap instead of dropping sources when the stack is crowded.
  if (!visible.length) remaining = available - totalWidth
  const overlap =
    sources.length > 1
      ? Math.max(
          SOURCE_SIZE / 3,
          SOURCE_SIZE - Math.max(0, remaining) / (sources.length - 1),
        )
      : SOURCE_SIZE / 3
  return {visible, hiddenCount, sources, overlap}
}
