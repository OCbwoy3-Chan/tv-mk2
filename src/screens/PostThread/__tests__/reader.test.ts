import {type ModerationCause, ModerationUI} from '@bsky/sdk/moderation'

import {type ThreadItem} from '#/state/queries/usePostThread/types'
import {
  buildReaderThread,
  getReaderModeration,
  getReaderRoot,
  getReaderThreadCount,
  hasReaderThread,
  type ReaderBlockItem,
  type ThreadPostItem,
} from '../reader'

const OP_DID = 'did:plc:op'

function post({
  rkey,
  depth,
  did = OP_DID,
  opThread = false,
  moreReplies = 0,
  replyCount = 0,
  isReply = false,
  moreParents = false,
}: {
  rkey: string
  depth: number
  did?: string
  opThread?: boolean
  moreReplies?: number
  replyCount?: number
  isReply?: boolean
  moreParents?: boolean
}): ThreadPostItem {
  const uri = `at://${did}/app.bsky.feed.post/${rkey}`
  return {
    type: 'threadPost',
    key: uri,
    uri,
    depth,
    value: {
      post: {
        uri,
        author: {did, handle: 'user.test'},
        record: isReply ? {reply: {root: {uri: 'at://root'}}} : {},
        replyCount,
      },
      opThread,
      moreReplies,
      moreParents,
    },
    isBlurred: false,
    moderation: {},
    ui: {
      isAnchor: depth === 0,
      showParentReplyLine: depth > 0,
      showChildReplyLine: false,
      indent: depth,
      isLastChild: false,
      skippedIndentIndices: new Set<number>(),
      precedesChildReadMore: false,
    },
  } as unknown as ThreadPostItem
}

const composer: ThreadItem = {type: 'replyComposer', key: 'replyComposer'}

const blocksOf = (items: ReturnType<typeof buildReaderThread>['items']) =>
  items.filter((i): i is ReaderBlockItem => i.type === 'readerBlock')

it('keeps author labels out of selectable runs without moving post notices or blurs', () => {
  const ui = new ModerationUI()
  const account = {type: 'label', target: 'account'} as ModerationCause
  const profile = {type: 'label', target: 'profile'} as ModerationCause
  const postLabel = {type: 'label', target: 'content'} as ModerationCause
  const mute = {type: 'muted'} as ModerationCause
  ui.alerts.push(account)
  ui.informs.push(profile)

  const text = getReaderModeration(ui, 'post')
  expect(text.alert || text.inform || text.blur).toBe(false)

  ui.alerts.push(mute)
  ui.informs.push(postLabel)
  ui.blurs.push(account)
  ui.noOverride = true
  const header = getReaderModeration(ui, 'author')
  expect(header.alerts).toEqual([account])
  expect(header.informs).toEqual([profile])
  const body = getReaderModeration(ui, 'post')
  expect(body.alerts).toEqual([mute])
  expect(body.informs).toEqual([postLabel])
  expect(body.blurs).toEqual([account])
  expect(body.noOverride).toBe(true)
})

describe('buildReaderThread', () => {
  it('turns the anchor and its chain into blocks', () => {
    const anchor = post({rkey: 'a', depth: 0})
    const one = post({rkey: 'b', depth: 1, opThread: true})
    const two = post({rkey: 'c', depth: 2, opThread: true})
    const {items, parts} = buildReaderThread([anchor, composer, one, two])

    expect(items.map(i => i.type)).toEqual([
      'threadPost',
      'readerBlock',
      'readerBlock',
      'readerBlock',
    ])
    expect(blocksOf(items).map(b => [b.parts, b.startIndex])).toEqual([
      [[anchor], 1],
      [[one], 2],
      [[two], 3],
    ])
    expect(parts).toEqual([anchor, one, two])
  })

  it('merges consecutive plain text posts into one run', () => {
    const anchor = post({rkey: 'a', depth: 0})
    const one = post({rkey: 'b', depth: 1, opThread: true})
    const media = post({rkey: 'c', depth: 2, opThread: true})
    const three = post({rkey: 'd', depth: 3, opThread: true})
    const four = post({rkey: 'e', depth: 4, opThread: true})
    const {items} = buildReaderThread([anchor, one, media, three, four], {
      isPlainText: item => item !== media,
    })

    expect(
      blocksOf(items).map(b => [b.parts, b.isTextRun, b.startIndex]),
    ).toEqual([
      [[anchor, one], true, 1],
      [[media], false, 3],
      [[three, four], true, 4],
    ])
  })

  it('returns input unchanged when there is no chain', () => {
    const anchor = post({rkey: 'a', depth: 0})
    const reply = post({rkey: 'b', depth: 1, did: 'did:plc:other'})
    const input = [anchor, composer, reply]
    const {items, parts} = buildReaderThread(input)

    expect(items).toBe(input)
    expect(parts).toEqual([])
  })

  it('ends the chain when the author changes', () => {
    const anchor = post({rkey: 'a', depth: 0})
    const one = post({rkey: 'b', depth: 1, opThread: true})
    const interloper = post({
      rkey: 'c',
      depth: 2,
      did: 'did:plc:other',
      opThread: true,
    })
    const {parts} = buildReaderThread([anchor, one, interloper])

    expect(parts).toEqual([anchor, one])
  })

  it('includes self-replies without the original author thread flag', () => {
    const anchor = post({rkey: 'a', depth: 0})
    const one = post({rkey: 'b', depth: 1, opThread: true})
    const selfReplyOffThread = post({rkey: 'c', depth: 2, opThread: false})
    const {parts} = buildReaderThread([anchor, one, selfReplyOffThread])

    expect(parts).toEqual([anchor, one, selfReplyOffThread])
  })

  it('keeps a read more that continues the chain', () => {
    const anchor = post({rkey: 'a', depth: 0})
    const one = post({rkey: 'b', depth: 1, opThread: true})
    const readMore: ThreadItem = {
      type: 'readMore',
      key: `readMore:${one.uri}`,
      depth: 2,
      indent: 2,
      href: '/x',
      moreReplies: 5,
      skippedIndentIndices: new Set(),
    }
    const reply = post({rkey: 'd', depth: 1, did: 'did:plc:other'})
    const {items} = buildReaderThread([anchor, composer, one, readMore, reply])

    expect(items.map(i => i.type)).toEqual([
      'threadPost',
      'readerBlock',
      'readerBlock',
      'readMore',
    ])
  })

  it('drops sibling replies even when the chain is not the first sibling', () => {
    const anchor = post({rkey: 'a', depth: 0})
    const otherReply = post({rkey: 'b', depth: 1, did: 'did:plc:other'})
    const one = post({rkey: 'c', depth: 1, opThread: true})
    const two = post({rkey: 'd', depth: 2, opThread: true})
    const {parts} = buildReaderThread([anchor, composer, otherReply, one, two])

    expect(parts).toEqual([anchor, one, two])
  })

  it('passes through items above the anchor unchanged', () => {
    const parent = post({rkey: 'p', depth: -1})
    const anchor = post({rkey: 'a', depth: 0})
    const one = post({rkey: 'b', depth: 1, opThread: true})
    const {items} = buildReaderThread([parent, anchor, one])

    expect(items[0]).toBe(parent)
    expect(items[1]).toBe(anchor)
  })
})

describe('getReaderThreadCount', () => {
  it('uses the appview count when it knows of more posts', () => {
    const anchor = post({rkey: 'a', depth: 0})
    const one = post({rkey: 'b', depth: 1, opThread: true})
    expect(getReaderThreadCount([anchor, one])).toBe(2)
    one.value.opThreadPostCount = 7
    expect(getReaderThreadCount([anchor, one])).toBe(7)
  })
})

describe('reader threads in replies', () => {
  function replyTo(child: ThreadPostItem, parent: ThreadPostItem) {
    child.value.post.record.reply = {
      root: {uri: parent.uri, cid: 'root'},
      parent: {uri: parent.uri, cid: 'parent'},
    } as typeof child.value.post.record.reply
    return child
  }

  it('starts at the replying author instead of the conversation root', () => {
    const root = post({rkey: 'root', depth: -2, did: 'did:plc:other'})
    const first = replyTo(post({rkey: 'first', depth: -1}), root)
    const anchor = replyTo(post({rkey: 'anchor', depth: 0}), first)
    expect(getReaderRoot([root, first, anchor])).toBe(first.uri)
    expect(hasReaderThread([root, first, anchor])).toBe(true)
    expect(getReaderRoot([root, {...first, depth: 0}])).toBe(first.uri)
  })

  it('offers and builds reader view for another participant self-thread', () => {
    const root = post({rkey: 'root', depth: -1, did: 'did:plc:other'})
    const anchor = replyTo(post({rkey: 'anchor', depth: 0}), root)
    const child = replyTo(post({rkey: 'child', depth: 1}), anchor)
    const items = [root, anchor, child]
    expect(getReaderRoot(items)).toBe(anchor.uri)
    expect(hasReaderThread(items)).toBe(true)
    expect(buildReaderThread(items).parts).toEqual([anchor, child])
    expect(hasReaderThread([root, anchor])).toBe(false)
  })

  it('fetches missing same-author parents without jumping across authors', () => {
    const parent = post({rkey: 'parent', depth: -1})
    const anchor = replyTo(post({rkey: 'anchor', depth: 0}), parent)
    expect(getReaderRoot([anchor])).toBe(parent.uri)
    const other = post({rkey: 'other', depth: -1, did: 'did:plc:other'})
    replyTo(anchor, other)
    expect(getReaderRoot([anchor])).toBe(anchor.uri)
  })
})
