import {type ThreadItem} from '#/state/queries/usePostThread/types'

/** Each fork introduces a column. Single replies share their parent's column. */
export type ReplyBranch = {
  uri: string
  indent: number
  outer?: ReplyBranch
  straightParent?: ReplyBranch
}

/** Fold before pagination so hidden descendants don't consume the next page. */
export function buildReplyBranches(
  items: ThreadItem[],
  collapsed: ReadonlySet<string>,
) {
  const path: ReplyBranch[] = []
  const branches = new Map<string, ReplyBranch>()
  const visible: ThreadItem[] = []
  let foldedDepth: number | undefined

  for (const item of items) {
    if (!('depth' in item) || item.depth <= 0) {
      foldedDepth = undefined
      path.length = 0
      visible.push(item)
      continue
    }
    // A read-more row carries its owner's depth, not the depth of its replies.
    const depth = item.type === 'readMore' ? item.depth + 1 : item.depth
    if (foldedDepth !== undefined && depth > foldedDepth) continue
    foldedDepth = undefined
    path.length = Math.min(path.length, depth)
    const parent = path[depth - 1]
    if (item.type === 'threadPost') {
      const branch = {
        uri: item.uri,
        indent: item.ui.indent,
        outer: item.ui.straightReply ? parent?.outer : parent,
        straightParent: item.ui.straightReply ? parent : undefined,
      }
      path[depth] = branch
      branches.set(item.key, branch)
      if (collapsed.has(item.uri)) foldedDepth = depth
    } else if (item.type === 'readMore' && parent) {
      branches.set(item.key, parent)
    }
    visible.push(item)
  }
  return {visible, branches}
}
