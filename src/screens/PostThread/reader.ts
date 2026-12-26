import {AtUri} from '@atproto/api'
import {type ModerationCause, ModerationUI} from '@bsky/sdk/moderation'

import {type ThreadItem} from '#/state/queries/usePostThread/types'

export type ThreadPostItem = Extract<ThreadItem, {type: 'threadPost'}>

/**
 * Reader has one author header. Keep account notices there so they don't
 * split selectable text runs. Blurs still gate every affected post.
 */
export function getReaderModeration(ui: ModerationUI, scope: 'author' | 'post') {
  if (scope === 'post' && !ui.alert && !ui.inform) return ui

  const include = (cause: ModerationCause) => {
    const author = cause.type === 'label' && cause.target !== 'content'
    return scope === 'author' ? author : !author
  }
  const result = new ModerationUI()
  result.alerts = ui.alerts.filter(include)
  result.informs = ui.informs.filter(include)
  if (scope === 'post') {
    result.blurs = ui.blurs
    result.filters = ui.filters
    result.noOverride = ui.noOverride
  }
  return result
}

/**
 * Find the start of the selected author's self-reply chain, stopping before
 * another participant's post. Missing same-author parents can be fetched by
 * re-anchoring there, then resolving again when that response arrives.
 */
export function getReaderRoot(items: ThreadItem[]): string | null {
  let current = items.find(
    (item): item is ThreadPostItem =>
      item.type === 'threadPost' && item.depth === 0,
  )
  if (!current) return null
  const did = current.value.post.author.did
  const visited = new Set<string>()
  while (!visited.has(current.uri)) {
    visited.add(current.uri)
    const parentUri = current.value.post.record.reply?.parent?.uri
    if (!parentUri) break
    const parent = items.find(
      (item): item is ThreadPostItem =>
        item.type === 'threadPost' && item.uri === parentUri,
    )
    if (!parent) {
      return new AtUri(parentUri).host === did ? parentUri : current.uri
    }
    if (parent.value.post.author.did !== did) break
    current = parent
  }
  return current.uri
}

/** Whether the selected post has a same-author parent or direct reply. */
export function hasReaderThread(items: ThreadItem[]): boolean {
  const anchor = items.find(
    (item): item is ThreadPostItem =>
      item.type === 'threadPost' && item.depth === 0,
  )
  if (!anchor) return false
  return (
    getReaderRoot(items) !== anchor.uri ||
    items.some(
      item =>
        item.type === 'threadPost' &&
        item.depth === 1 &&
        item.value.post.author.did === anchor.value.post.author.did,
    )
  )
}

/**
 * Consecutive posts of the reader thread rendered as one list item. Plain
 * text posts in a row share a block, so their text reads, and can be
 * selected, as one continuous piece. A post with anything else (media, an
 * embed, a poll, moderation notices) gets a block of its own.
 */
export type ReaderBlockItem = {
  type: 'readerBlock'
  key: string
  /** The posts in this block, in thread order. */
  parts: ThreadPostItem[]
  /** Whether the posts are plain text, merged into one text run. */
  isTextRun: boolean
  /** The 1-based position of the block's first post in the reader thread. */
  startIndex: number
  /** Whether this is the last block, with nothing after it to read on to. */
  isThreadEnd?: boolean
}

export type ReaderItem = ThreadItem | ReaderBlockItem

/**
 * Transforms linear thread items into the reader view: the anchor (rendered
 * as just its author header) and the author's contiguous self-thread below
 * it become blocks of post bodies, so a multi-part thread reads as one post.
 * Interactions live in a floating bar for whichever post has focus.
 *
 * Items before the anchor (parents) pass through unchanged. If no chain is
 * found, the input is returned as-is.
 */
export function buildReaderThread(
  items: ThreadItem[],
  {
    isPlainText = () => false,
  }: {
    /**
     * Whether a post is plain text that can merge with its neighbours into
     * one text run.
     */
    isPlainText?: (item: ThreadPostItem) => boolean
  } = {},
): {
  items: ReaderItem[]
  /** Every post of the reader thread, anchor first. Empty without a chain. */
  parts: ThreadPostItem[]
} {
  const noChain = {items: items as ReaderItem[], parts: []}

  const anchorIndex = items.findIndex(
    item => item.type === 'threadPost' && item.depth === 0,
  )
  if (anchorIndex === -1) return noChain

  const anchor = items[anchorIndex] as ThreadPostItem
  const anchorDid = anchor.value.post.author.did

  /*
   * Locate the start of the self-thread chain: a depth-1 reply by the anchor
   * author. The appview usually serves it directly below the anchor, but
   * depending on sort it may not be the first sibling, so scan all hydrated
   * depth-1 replies.
   */
  const chainStart = items.findIndex(
    (item, i) =>
      i > anchorIndex &&
      item.type === 'threadPost' &&
      item.depth === 1 &&
      item.value.post.author.did === anchorDid,
  )
  if (chainStart === -1) return noChain

  /*
   * Collect the contiguous chain. Branches are served depth-first, one post
   * per level in linear view, so the chain is a contiguous run of items each
   * one level deeper than the last. Anything else - a tombstone, a read more
   * link, a reply by someone else - ends the chain, and we keep only the
   * clean prefix. Other people's replies are a tap away via "Open in thread".
   */
  const chain: ThreadPostItem[] = [items[chainStart] as ThreadPostItem]
  let chainEnd = chainStart
  for (let i = chainStart + 1; i < items.length; i++) {
    const item = items[i]
    const prev = chain[chain.length - 1]
    if (
      item.type === 'threadPost' &&
      item.depth === prev.depth + 1 &&
      item.value.post.author.did === anchorDid
    ) {
      chain.push(item)
      chainEnd = i
    } else {
      break
    }
  }

  const parts = [anchor, ...chain]
  const result: ReaderItem[] = items.slice(0, anchorIndex + 1)

  let block: ReaderBlockItem | undefined
  parts.forEach((part, i) => {
    const plain = isPlainText(part)
    if (block && block.isTextRun && plain) {
      block.parts.push(part)
      return
    }
    block = {
      type: 'readerBlock',
      key: `readerBlock:${part.uri}`,
      parts: [part],
      isTextRun: plain,
      startIndex: i + 1,
    }
    result.push(block)
  })

  /*
   * A "read more" immediately following the chain belongs to the chain's
   * branch (sibling branches always start with a depth-1 post), so it
   * continues the reader thread.
   */
  const afterChain = items[chainEnd + 1]
  const lastItem = result.at(-1)
  if (afterChain?.type === 'readMore') {
    result.push(afterChain)
  } else if (lastItem?.type === 'readerBlock') {
    lastItem.isThreadEnd = true
  }

  return {items: result, parts}
}

/**
 * How many posts the reader thread has, including any the appview hasn't
 * returned yet, as far as it says.
 */
export function getReaderThreadCount(parts: ThreadPostItem[]) {
  return parts.reduce(
    (count, part) => Math.max(count, part.value.opThreadPostCount ?? 0),
    parts.length,
  )
}
