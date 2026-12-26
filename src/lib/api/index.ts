import {TID} from '@atproto/common-web'
import {type $Typed, type Client} from '@atproto/lex'
import {
  AtUri,
  type AtUriString,
  toDatetimeString,
  type UriString,
} from '@atproto/syntax'
import {RichText} from '@bsky/sdk/richtext'
import {t} from '@lingui/core/macro'
import {type QueryClient} from '@tanstack/react-query'

import {type PollDraft} from '#/lib/api/poll'
import {createPoll, deletePoll, tokimekiPollUrl} from '#/lib/api/poll-publish'
import {type LinkResolvers} from '#/lib/api/resolve'
import {retry} from '#/lib/async/retry'
import {withCreator} from '#/lib/at-card'
import {IMAGE_SIZE_CONFIG_POSTS, MAX_TAGS} from '#/lib/constants'
import {makeProfileLink} from '#/lib/routes/links'
import {isNetworkError} from '#/lib/strings/errors'
import {
  applyFacetSyntax,
  parseMarkdownLinks,
  resolveSyntaxMentions,
  shortenLinks,
  stripInvalidMentions,
} from '#/lib/strings/rich-text-manip'
import {toShareUrl} from '#/lib/strings/url-helpers'
import {logger} from '#/logger'
import {type ComposerImage, compressImage} from '#/state/gallery'
import * as persisted from '#/state/persisted'
import {
  fetchResolveGifQuery,
  fetchResolveLinkQuery,
  RQKEY_LINK,
} from '#/state/queries/resolve-link'
import {
  createThreadgateRecord,
  threadgateAllowUISettingToAllowRecordValue,
} from '#/state/queries/threadgate'
import {
  type EmbedDraft,
  type PostDraft,
  type ThreadDraft,
} from '#/view/com/composer/state/composer'
import {
  buildPrefixedatprotoRkeyV2,
  buildSuffixedatprotoRkeyV2,
  isValidAtprotoTidPrefix,
  isValidAtprotoTidSuffix,
} from '#/deltas/lib/atproto-rkey'
import {ORIGO_EXIF_MAX_BYTES, uploadOrigoImage} from '#/deltas/lib/origoExif'
import {resolveDeltasPreferences} from '#/deltas/preferences'
import {IS_IOS, IS_WEB} from '#/env'
import {fetchBluemojiItemQuery} from '#/features/bluemoji/queries'
import {detectBluemojiFacets} from '#/features/bluemoji/util'
import {makeEventUrl} from '#/features/events/url'
import {tileCardLink} from '#/features/tiles/links'
import {fetchTilesPaused, TilesPausedError} from '#/features/tiles/policy'
import {type TileExternal} from '#/features/tiles/record'
import {app, chat, com} from '#/lexicons'
import * as bsky from '#/types/bsky'
import {createGIFDescription} from '../gif-alt-text'
import {computeCid} from './computeCid'
import {type EventDraft, type EventRecordRef} from './event'
import {
  deleteEvent,
  ensureEvent,
  finalizeEvent,
  rsvpSelfGoing,
  uploadEventCover,
} from './event-publish'
import {reuseGalleryImageBlob} from './resolve-gallery'
import {uploadBlob} from './upload-blob'

export {uploadBlob}

function refusePollWithAttachments(draft: PostDraft) {
  if (
    draft.embed.poll &&
    (draft.embed.media || draft.embed.link || draft.embed.quote)
  ) {
    throw new Error(
      t`A poll cannot be combined with media, a link card or a quote.`,
    )
  }
}

function findPollPost(thread: ThreadDraft): PostDraft | undefined {
  const [pollPost, ...others] = thread.posts.filter(p => p.embed.poll)
  if (others.length) {
    throw new Error(t`A thread can only have one poll.`)
  }
  if (pollPost) {
    refusePollWithAttachments(pollPost)
  }
  return pollPost
}

function refuseEventWithAttachments(draft: PostDraft) {
  if (
    draft.embed.event &&
    (draft.embed.media ||
      draft.embed.link ||
      draft.embed.quote ||
      draft.embed.poll)
  ) {
    throw new Error(
      t`An event cannot be combined with media, a link card, a quote or a poll.`,
    )
  }
}

function findEventPost(thread: ThreadDraft): PostDraft | undefined {
  const [eventPost, ...others] = thread.posts.filter(p => p.embed.event)
  if (others.length) {
    throw new Error(t`A thread can only have one event.`)
  }
  if (eventPost) {
    refuseEventWithAttachments(eventPost)
  }
  return eventPost
}

interface PostOpts {
  thread: ThreadDraft
  includeTopics: boolean
  replyTo?: string
  onStateChange?: (state: string) => void
  onPollRkey?: (postId: string, rkey: string) => void
  onEvent?: (postId: string, record: {uri: string; cid: string}) => void
  langs?: string[]
  /*
   * Facet/mention resolution and reply-root lookup are appview jobs - they
   * resolve handles and read posts through the appview, and the public
   * fallback keeps facet detection working when logged out.
   */
  appviewClient: Client
  /*
   * A quoted chat invite link resolves its preview through the chat service, so
   * the embed resolver needs the chat client alongside the appview one.
   */
  chatClient: Client
  /*
   * The repo write itself (applyWrites) plus every record blob (images,
   * gallery items, link thumbnails, video captions) goes to the account's own
   * PDS, never the appview.
   */
  pdsClient: Client
  omitViaField?: boolean
  tidSuffix?: string
  extendedPostTids?: boolean
  atprotoRkeyV2Generation?: PostDraft['atprotoRkeyV2']
  /**
   * The posting account's handle, for the link a tile card carries to the
   * post itself. Falls back to the DID.
   */
  handle?: string
}

export type PostResult = {
  uris: string[]
  poll?: {rkey: string; optionCount: number}
  event?: {uri: string; cid: string}
}

const MAX_TID_SUFFIX_LEN = 6

function nextPostTid(prev: TID | undefined, tidSuffix?: string): TID {
  if (prev) return TID.next(prev)
  if (!tidSuffix) return TID.next(prev)

  const suffix = tidSuffix.slice(0, MAX_TID_SUFFIX_LEN)
  const tid = TID.next(prev).toString()
  return TID.fromStr(`${tid.slice(0, -suffix.length)}${suffix}`)
}

/**
 * EUROSKY: what the embed resolver needs to know about the post being written.
 */
type PostContext = {
  /** The post's own web URL, known up front because the rkey is minted here. */
  postUrl: string
  origoMode?: boolean
  /*
   * EUROSKY: the posting account's handle, for the link a tile card carries
   * to the post itself. Falls back to the DID.
   */
  handle?: string
}

export async function post(queryClient: QueryClient, opts: PostOpts) {
  const deltasOptions = resolveDeltasPreferences(
    persisted.get('deltasPreferences'),
  )

  let thread = opts.thread
  opts.onStateChange?.(t`Processing...`)

  const pollPost = findPollPost(thread)
  const eventPost = findEventPost(thread)

  let replyPromise:
    | Promise<app.bsky.feed.post.Main['reply']>
    | app.bsky.feed.post.Main['reply']
    | undefined
  if (opts.replyTo) {
    // Not awaited to avoid waterfalls.
    replyPromise = resolveReply(opts.appviewClient, opts.replyTo)
  }

  /*
   * Keep the poll key on the draft so failed publishing attempts reuse it.
   */
  let poll: PostResult['poll']
  const pollDraft = pollPost?.embed.poll
  let freshPollRkey: string | undefined
  if (pollPost && pollDraft) {
    if (!pollDraft.rkey) {
      freshPollRkey = TID.nextStr()
      opts.onPollRkey?.(pollPost.id, freshPollRkey)
      thread = {
        ...thread,
        posts: thread.posts.map(p =>
          p === pollPost
            ? {
                ...p,
                embed: {
                  ...p.embed,
                  poll: {...pollDraft, rkey: freshPollRkey},
                },
              }
            : p,
        ),
      }
    }
    // A reply whose parent is gone should fail before a poll is created.
    await replyPromise
  }

  // The event record has to exist before the post so the link card can point
  // at it; it is finalized (with the post ref) only if the post write lands.
  let eventDraft = eventPost?.embed.event
  let eventRef: EventRecordRef | undefined
  let createdEvent = false
  if (eventPost && eventDraft) {
    // A reply whose parent is gone should fail before an event is created.
    await replyPromise
    if (eventDraft.cover && !eventDraft.uploadedCover) {
      opts.onStateChange?.(t`Uploading event image...`)
      eventDraft = await uploadEventCover(opts.pdsClient, eventDraft)
    }
    opts.onStateChange?.(t`Creating event...`)
    createdEvent = !eventDraft.record
    const written = eventDraft
    eventRef = await ensureEvent(opts.pdsClient, written)
    opts.onEvent?.(eventPost.id, {uri: eventRef.uri, cid: eventRef.cid})
    thread = {
      ...thread,
      posts: thread.posts.map(p =>
        p === eventPost
          ? {
              ...p,
              embed: {...p.embed, event: {...written, record: eventRef}},
            }
          : p,
      ),
    }
  }

  // add top 3 languages from user preferences if langs is provided
  let langs = opts.langs
  if (opts.langs) {
    langs = opts.langs.slice(0, 3)
  }

  const did = opts.pdsClient.assertDid
  const writes: com.atproto.repo.applyWrites.$InputBody['writes'] = []
  const uris: string[] = []
  const viaT = IS_WEB
    ? 'tenna.party'
    : IS_IOS
      ? 'tenna.party iOS'
      : 'tenna.party for Android'

  const via = deltasOptions.spoofViaEnabled ? deltasOptions.spoofViaText : viaT

  let now = new Date()
  let tid: TID | undefined
  let eventPostRef: {uri: string; cid: string} | undefined
  let pollPostRef: {uri: string; cid: string} | undefined
  let createdPoll = false

  for (let i = 0; i < thread.posts.length; i++) {
    const draft = thread.posts[i]

    // The sorting behavior for multiple posts sharing the same createdAt time is
    // undefined, so what we'll do here is increment the time by 1 for every post
    now.setMilliseconds(now.getMilliseconds() + 1)
    tid = nextPostTid(tid, opts.extendedPostTids ? undefined : opts.tidSuffix)
    let rkey = tid.toString()
    if (opts.extendedPostTids) {
      const settings = draft.atprotoRkeyV2 ?? opts.atprotoRkeyV2Generation
      if (settings?.generation === 'prefix') {
        const prefix = settings.prefix?.trim() ?? ''
        if (!isValidAtprotoTidPrefix(prefix)) {
          throw new Error('Invalid post TID prefix')
        }
        rkey = buildPrefixedatprotoRkeyV2(prefix, rkey)
      } else if (settings?.generation === 'suffix') {
        const suffix = settings.suffix?.trim() ?? ''
        if (!isValidAtprotoTidSuffix(suffix)) {
          throw new Error('Invalid post TID suffix')
        }
        rkey = buildSuffixedatprotoRkeyV2(rkey, suffix)
      }
    }
    const uri = `at://${did}/app.bsky.feed.post/${rkey}` as AtUriString
    uris.push(uri)

    /*
     * EUROSKY: the rkey is minted before the embed resolves because a tile
     * card links to the post it sits in.
     */
    const postContext: PostContext = {
      origoMode: deltasOptions.origoMode,
      postUrl: toShareUrl(
        makeProfileLink({did, handle: opts.handle ?? ''}, 'post', rkey),
      ),
    }

    // Not awaited to avoid waterfalls.
    const rtPromise = resolveRT(opts.appviewClient, draft.richtext, name =>
      fetchBluemojiItemQuery(
        queryClient,
        draft.bluemoji?.[name] ?? {did, name},
      ).catch(() => null),
    )
    const embedPromise = draft.embed.poll
      ? Promise.resolve(undefined)
      : resolveEmbed(
          opts.appviewClient,
          opts.chatClient,
          opts.pdsClient,
          queryClient,
          draft,
          opts.onStateChange,
          postContext,
        )
    let labels: $Typed<com.atproto.label.defs.SelfLabels> | undefined
    if (draft.labels.length) {
      labels = {
        $type: 'com.atproto.label.defs#selfLabels',
        values: draft.labels.map(val => ({val})),
      }
    }
    const tags = draft.tags.length ? draft.tags.slice(0, MAX_TAGS) : undefined

    const rt = await rtPromise
    const embed = await embedPromise
    const reply = await replyPromise
    const record: app.bsky.feed.post.Main = {
      // IMPORTANT: $type has to exist, CID is calculated with the `$type` field
      // present and will produce the wrong CID if you omit it.
      $type: 'app.bsky.feed.post',
      createdAt: toDatetimeString(now),
      text: rt.text,
      facets: rt.facets,
      topic: opts.includeTopics ? draft.topic : undefined,
      reply,
      embed,
      langs,
      labels,
      tags,
    }
    if (!opts.omitViaField) {
      ;(record as app.bsky.feed.post.Main & {via?: string}).via = via
    }
    if (draft.bridgyOriginalText?.trim()) {
      Object.assign(record, {
        bridgyOriginalText: draft.bridgyOriginalText,
        bridgyOriginalUrl: `https://tenna.party/profile/${did}/post/${rkey}`,
        fullText: draft.bridgyOriginalText,
        fullTags: '',
        fediverseId: `https://tenna.party/profile/${did}/post/${rkey}`,
      })
    }
    if (draft.embed.poll) {
      /*
       * The poll is written first and once: TOKIMEKI only serves the card
       * image for a poll it has indexed, and it keeps a poll as first written.
       * It names the post by URI alone, so the post's card can then point back
       * at the poll's exact version through `associatedRefs`.
       */
      opts.onStateChange?.(t`Creating poll...`)
      const createdPollRef = await createPoll(
        opts.pdsClient,
        draft.embed.poll,
        {uri},
        new Date(now),
      )
      createdPoll = true
      try {
        const embed = await resolveEmbed(
          opts.appviewClient,
          opts.chatClient,
          opts.pdsClient,
          queryClient,
          draft,
          opts.onStateChange,
          postContext,
        )
        if (embed?.$type === 'app.bsky.embed.external') {
          const card = embed as $Typed<app.bsky.embed.external.Main>
          record.embed = {
            ...card,
            external: {
              ...card.external,
              associatedRefs: [
                {
                  uri: createdPollRef.uri as AtUriString,
                  cid: createdPollRef.cid,
                },
              ],
            },
          }
        } else {
          record.embed = embed
        }
      } catch (err) {
        await deletePoll(opts.pdsClient, draft.embed.poll.rkey!)
        throw err
      }
    }
    writes.push({
      $type: 'com.atproto.repo.applyWrites#create',
      collection: 'app.bsky.feed.post',
      rkey: rkey,
      value: record,
    })

    if (i === 0 && thread.threadgate.some(tg => tg.type !== 'everybody')) {
      writes.push({
        $type: 'com.atproto.repo.applyWrites#create',
        collection: 'app.bsky.feed.threadgate',
        rkey: rkey,
        value: createThreadgateRecord({
          createdAt: toDatetimeString(now),
          post: uri,
          allow: threadgateAllowUISettingToAllowRecordValue(thread.threadgate),
        }),
      })
    }

    if (
      thread.postgate.embeddingRules?.length ||
      thread.postgate.detachedEmbeddingUris?.length
    ) {
      writes.push({
        $type: 'com.atproto.repo.applyWrites#create',
        collection: 'app.bsky.feed.postgate',
        rkey: rkey,
        value: {
          ...thread.postgate,
          $type: 'app.bsky.feed.postgate',
          createdAt: toDatetimeString(now),
          post: uri,
        },
      })
    }

    // Prepare a ref to the current post for the next post in the thread.
    const ref = {
      cid: await computeCid(record),
      uri,
    }
    if (draft.embed.event) {
      eventPostRef = ref
    }
    if (draft.embed.poll) {
      pollPostRef = ref
    }
    replyPromise = {
      root: reply?.root ?? ref,
      parent: ref,
    }
  }

  const pollToWrite = thread.posts.find(p => p.embed.poll)?.embed.poll
  if (pollPostRef && pollToWrite?.rkey) {
    poll = {rkey: pollToWrite.rkey, optionCount: pollToWrite.options.length}
  }

  try {
    await opts.pdsClient.call(com.atproto.repo.applyWrites, {
      repo: did,
      writes: writes,
      validate: true,
    })
  } catch (err) {
    const e = err as Error
    logger.error(`Failed to create post`, {
      safeMessage: e.message,
    })
    /*
     * Only remove an event created by this attempt, and never after an
     * ambiguous failure: a network error may mean the write committed, and
     * deleting here would strip the event from a live post with no way back.
     */
    if (createdEvent && eventRef && !isNetworkError(e)) {
      await deleteEvent(opts.pdsClient, eventRef)
    }
    // Same rule for the poll: keep it after an ambiguous failure so a post
    // that did land still has its record.
    if (createdPoll && pollToWrite?.rkey && !isNetworkError(e)) {
      await deletePoll(opts.pdsClient, pollToWrite.rkey)
    }
    if (isNetworkError(e)) {
      throw new Error(
        t`Post failed to upload. Please check your Internet connection and try again.`,
      )
    } else {
      throw e
    }
  }

  // Attach the post to the event and RSVP the author. Both are best effort;
  // the RSVP uses the post-finalize cid, since it is the event's current one.
  if (eventRef && eventDraft && eventPostRef) {
    eventRef = await finalizeEvent(
      opts.pdsClient,
      eventRef,
      eventPostRef,
      eventDraft,
    )
    await rsvpSelfGoing(opts.pdsClient, eventRef)
  }

  return {
    uris,
    ...(poll ? {poll} : {}),
    ...(eventRef ? {event: eventRef} : {}),
  }
}

/**
 * Trims the text, detects and resolves facets, shortens links, and drops
 * mentions that didn't resolve, as for a post about to be published.
 */
export async function resolveRT(
  appviewClient: Client,
  richtext: RichText,
  lookupEmoji?: Parameters<typeof detectBluemojiFacets>[1],
) {
  const trimmedText = richtext.text
    // Trim leading whitespace-only lines (but don't break ASCII art).
    .replace(/^(\s*\n)+/, '')
    // Trim any trailing whitespace.
    .trimEnd()
  const {text: parsedText, facets: markdownFacets} = parseMarkdownLinks(
    new RichText({text: trimmedText}, {cleanNewlines: true}).text,
  )
  let rt = new RichText({text: parsedText})
  await rt.detectFacets(appviewClient)

  if (markdownFacets.length > 0) {
    const nonOverlapping = (rt.facets || []).filter(f => {
      return !markdownFacets.some(mf => {
        return (
          (f.index.byteStart >= mf.index.byteStart &&
            f.index.byteStart < mf.index.byteEnd) ||
          (f.index.byteEnd > mf.index.byteStart &&
            f.index.byteEnd <= mf.index.byteEnd) ||
          (mf.index.byteStart >= f.index.byteStart &&
            mf.index.byteStart < f.index.byteEnd)
        )
      })
    })
    rt.facets = [...nonOverlapping, ...markdownFacets].sort(
      (a, b) => a.index.byteStart - b.index.byteStart,
    ) as typeof rt.facets
  }

  if (lookupEmoji) await detectBluemojiFacets(rt, lookupEmoji)
  rt = applyFacetSyntax(rt, {removeSyntax: true})
  await resolveSyntaxMentions(rt, appviewClient)

  if (rt.facets?.length === 0) {
    delete rt.facets
  }

  rt = shortenLinks(rt, true, markdownFacets)
  rt = stripInvalidMentions(rt)
  return rt
}

export class ReplyDeletedError extends Error {
  constructor() {
    super('Could not resolve reply')
  }
}

async function resolveReply(appviewClient: Client, replyTo: string) {
  const data = await appviewClient.call(app.bsky.feed.getPosts, {
    uris: [replyTo as AtUriString],
  })
  const parentPost = data.posts[0]
  if (!parentPost) {
    throw new ReplyDeletedError()
  }

  const parentRef = {
    uri: parentPost.uri,
    cid: parentPost.cid,
  }
  let rootRef: com.atproto.repo.strongRef.Main = parentRef

  if (bsky.isType(app.bsky.feed.post, parentPost.record)) {
    if (parentPost.record.reply) {
      rootRef = parentPost.record.reply.root
    }
  }

  return {
    root: rootRef,
    parent: parentRef,
  }
}

export async function resolveEmbed(
  appviewClient: Client,
  chatClient: Client,
  pdsClient: Client,
  queryClient: QueryClient,
  draft: PostDraft,
  onStateChange: ((state: string) => void) | undefined,
  postContext: PostContext,
): Promise<app.bsky.feed.post.Main['embed']> {
  if (draft.embed.event) {
    return resolveEvent(pdsClient, draft, draft.embed.event)
  }
  if (draft.embed.poll) {
    return resolvePoll(
      appviewClient,
      chatClient,
      pdsClient,
      queryClient,
      draft,
      draft.embed.poll,
      onStateChange,
    )
  }
  if (draft.embed.quote) {
    const [resolvedMedia, resolvedQuote] = await Promise.all([
      resolveMedia(
        appviewClient,
        chatClient,
        pdsClient,
        queryClient,
        draft.embed,
        onStateChange,
        postContext,
      ),
      resolveRecord(
        {appviewClient, chatClient},
        queryClient,
        draft.embed.quote.uri,
      ),
    ])
    if (resolvedMedia) {
      return {
        $type: 'app.bsky.embed.recordWithMedia',
        record: {
          $type: 'app.bsky.embed.record',
          record: resolvedQuote,
        },
        media: resolvedMedia,
      }
    }
    return {
      $type: 'app.bsky.embed.record',
      record: resolvedQuote,
    }
  }
  const resolvedMedia = await resolveMedia(
    appviewClient,
    chatClient,
    pdsClient,
    queryClient,
    draft.embed,
    onStateChange,
    postContext,
  )
  if (resolvedMedia) {
    return resolvedMedia
  }
  if (draft.embed.link) {
    const resolvedLink = await fetchResolveLinkQuery(
      queryClient,
      {appviewClient, chatClient},
      draft.embed.link.uri,
    )
    if (resolvedLink.type === 'record') {
      return {
        $type: 'app.bsky.embed.record',
        record: resolvedLink.record,
      }
    }
  }
  return undefined
}

/**
 * The post's link card for an event it created. The event record itself is
 * written earlier in `post()`, so the URI is already known; it just has to be
 * rendered as an absolute witchsky URL so `parseEventUrl` picks it up.
 *
 * `associatedRefs` names the event record the card was built from. Its CID is
 * the version written before the post: `finalizeEvent` then adds the post's
 * own ref, and the two records cannot hold each other's final CIDs.
 */
function resolveEvent(
  pdsClient: Client,
  draft: PostDraft,
  event: EventDraft,
): $Typed<app.bsky.embed.external.Main> {
  refuseEventWithAttachments(draft)
  const ref = event.record
  if (!ref) {
    throw new Error(t`The event record was not created.`)
  }
  const rkey = new AtUri(ref.uri).rkey
  const description = [event.description?.trim(), event.place?.trim()]
    .filter(Boolean)
    .join('\n\n')
  return {
    $type: 'app.bsky.embed.external',
    external: {
      uri: makeEventUrl({did: pdsClient.assertDid}, rkey) as UriString,
      title: event.name.trim(),
      description,
      // The cover doubles as the card image, for apps that don't know events.
      ...(event.uploadedCover ? {thumb: event.uploadedCover.blob} : {}),
      associatedRefs: [{uri: ref.uri as AtUriString, cid: ref.cid}],
    },
  }
}

/**
 * Resolve a published poll through the same preview and upload path as links.
 */
async function resolvePoll(
  appviewClient: Client,
  chatClient: Client,
  pdsClient: Client,
  queryClient: QueryClient,
  draft: PostDraft,
  poll: PollDraft,
  onStateChange: ((state: string) => void) | undefined,
): Promise<$Typed<app.bsky.embed.external.Main>> {
  refusePollWithAttachments(draft)
  if (!poll.rkey) {
    throw new Error('A poll cannot be posted without its record key')
  }
  const uri = tokimekiPollUrl(pdsClient.assertDid, poll.rkey) as UriString
  // Give TOKIMEKI time to index the new record without caching an empty preview.
  return retry(
    3,
    () => true,
    async () => {
      await queryClient.invalidateQueries({
        queryKey: RQKEY_LINK(uri),
        refetchType: 'none',
      })
      const embed = await resolveMedia(
        appviewClient,
        chatClient,
        pdsClient,
        queryClient,
        {
          quote: undefined,
          media: undefined,
          link: {type: 'link', uri},
        },
        onStateChange,
        {postUrl: uri},
      )
      if (embed?.$type !== 'app.bsky.embed.external' || !embed.external.thumb) {
        throw new Error(
          t`Could not load the poll link preview. Please try again.`,
        )
      }
      return embed
    },
    1000,
  )
}

async function uploadPostImage(
  client: Client,
  image: ComposerImage,
  origoMode = false,
) {
  const {path, width, height, mime} = await compressImage(
    image,
    origoMode
      ? {
          ...IMAGE_SIZE_CONFIG_POSTS,
          maxSize: IMAGE_SIZE_CONFIG_POSTS.maxSize - ORIGO_EXIF_MAX_BYTES,
        }
      : IMAGE_SIZE_CONFIG_POSTS,
  )
  const blob = origoMode
    ? await uploadOrigoImage(client, path, mime)
    : (await uploadBlob(client, path, mime)).blob
  return {blob, width, height}
}

async function resolveMedia(
  appviewClient: Client,
  chatClient: Client,
  pdsClient: Client,
  queryClient: QueryClient,
  embedDraft: EmbedDraft,
  onStateChange: ((state: string) => void) | undefined,
  postContext: PostContext,
): Promise<
  | $Typed<app.bsky.embed.external.Main>
  | $Typed<app.bsky.embed.images.Main>
  | $Typed<app.bsky.embed.gallery.Main>
  | $Typed<app.bsky.embed.video.Main>
  | undefined
> {
  if (embedDraft.media?.type === 'images') {
    const imagesDraft = embedDraft.media.images
    logger.debug(`Uploading images`, {
      count: imagesDraft.length,
    })
    onStateChange?.(t`Uploading images...`)
    const images: app.bsky.embed.images.Image[] = await Promise.all(
      imagesDraft.map(async (image, i) => {
        if (image.blobRef) {
          logger.debug(`Reusing existing blob for image #${i}`)
          return {
            image:
              image.blobRef as unknown as app.bsky.embed.images.Image['image'],
            alt: image.alt,
            aspectRatio: {
              width: image.source.width,
              height: image.source.height,
            },
          }
        }
        logger.debug(`Compressing image #${i}`)
        const {blob, width, height} = await uploadPostImage(
          pdsClient,
          image,
          postContext.origoMode,
        )
        return {
          image: blob,
          alt: image.alt,
          aspectRatio: {width, height},
        }
      }),
    )
    return {
      $type: 'app.bsky.embed.images',
      images,
    }
  }
  if (embedDraft.media?.type === 'gallery') {
    const imagesDraft = embedDraft.media.images
    logger.debug(`Uploading images`, {
      count: imagesDraft.length,
    })
    onStateChange?.(t`Uploading images...`)
    const items: $Typed<app.bsky.embed.gallery.Image>[] = await Promise.all(
      imagesDraft.map(async (image, i) => {
        const reusedImage = reuseGalleryImageBlob(image)
        if (reusedImage) {
          logger.debug(`Reusing existing blob for gallery image #${i}`)
          return reusedImage as unknown as $Typed<app.bsky.embed.gallery.Image>
        }
        logger.debug(`Compressing image #${i}`)
        const {blob, width, height} = await uploadPostImage(
          pdsClient,
          image,
          postContext.origoMode,
        )
        return {
          $type: 'app.bsky.embed.gallery#image' as const,
          image: blob,
          alt: image.alt,
          aspectRatio: {width, height},
        }
      }),
    )
    return {
      $type: 'app.bsky.embed.gallery',
      items,
    }
  }
  if (
    embedDraft.media?.type === 'video' &&
    embedDraft.media.video.status === 'done'
  ) {
    const videoDraft = embedDraft.media.video
    const captions = await Promise.all(
      videoDraft.captions
        .filter(caption => caption.lang !== '')
        .map(async caption => {
          const res = await pdsClient.uploadBlob(caption.file, {
            encoding: 'text/vtt',
          })
          return {lang: caption.lang, file: res.body.blob}
        }),
    )

    if ('originalCaptions' in videoDraft) {
      captions.push(...(videoDraft.originalCaptions ?? []))
    }

    const width = Math.round(
      videoDraft.asset?.width ||
        ('redraftDimensions' in videoDraft
          ? videoDraft.redraftDimensions.width
          : 1000),
    )
    const height = Math.round(
      videoDraft.asset?.height ||
        ('redraftDimensions' in videoDraft
          ? videoDraft.redraftDimensions.height
          : 1000),
    )

    // aspect ratio values must be >0 - better to leave as unset otherwise
    // posting will fail if aspect ratio is set to 0
    const aspectRatio = width > 0 && height > 0 ? {width, height} : undefined

    if (!aspectRatio) {
      logger.error(
        `Invalid aspect ratio - got { width: ${width}, height: ${height} }`,
      )
    }

    return {
      $type: 'app.bsky.embed.video',
      /*
       * The video blob is a plain lex blob from the video pipeline
       * (getJobStatus, in composer state/video). Its structural shape matches
       * the lexicon blob field and the CID hasher (see computeCid).
       */
      video: videoDraft.pendingPublish.blobRef,
      alt: videoDraft.altText || undefined,
      captions: captions.length === 0 ? undefined : captions,
      aspectRatio,
      presentation:
        videoDraft.video?.mimeType === 'image/gif' ? 'gif' : 'default',
    }
  }
  if (embedDraft.media?.type === 'gif') {
    const gifDraft = embedDraft.media
    const resolvedGif = await fetchResolveGifQuery(queryClient, gifDraft.gif)
    let blob: app.bsky.embed.external.External['thumb']
    if (resolvedGif.thumb) {
      onStateChange?.(t`Uploading link thumbnail...`)
      const {path, mime} = resolvedGif.thumb.source
      const response = await uploadBlob(pdsClient, path, mime)
      blob = response.blob
    }
    return {
      $type: 'app.bsky.embed.external',
      external: {
        uri: resolvedGif.uri as UriString,
        title: resolvedGif.title,
        description: createGIFDescription(resolvedGif.title, gifDraft.alt),
        thumb: blob,
      },
    }
  }
  if (embedDraft.link) {
    const resolvedLink = await fetchResolveLinkQuery(
      queryClient,
      {appviewClient, chatClient},
      embedDraft.link.uri,
    )
    if (resolvedLink.type === 'external') {
      let blob: app.bsky.embed.external.External['thumb']
      if (resolvedLink.thumb) {
        onStateChange?.(t`Uploading link thumbnail...`)
        const {path, mime} = resolvedLink.thumb.source
        const response = await uploadBlob(pdsClient, path, mime)
        blob = response.blob
      }
      /*
       * The card links through Mu's tiles host to the post, so other clients
       * can open it in a browser and the catalogue can discover it.
       */
      if (resolvedLink.tile) {
        if (await fetchTilesPaused(queryClient)) {
          throw new TilesPausedError()
        }
        const external: TileExternal = {
          uri: tileCardLink(postContext.postUrl) as UriString,
          title: resolvedLink.title,
          description: resolvedLink.description,
          thumb: blob,
          tile: resolvedLink.tile,
        }
        return {
          $type: 'app.bsky.embed.external',
          external,
        }
      }
      return {
        $type: 'app.bsky.embed.external',
        external: withCreator(
          {
            uri: resolvedLink.uri as UriString,
            title: resolvedLink.title,
            description: resolvedLink.description,
            thumb: blob,
            associatedRefs: resolvedLink.associatedRefs,
          },
          resolvedLink.authorDid,
        ),
      }
    }
    if (
      resolvedLink.type === 'chat-invite' &&
      bsky.isType(chat.bsky.group.defs.joinLinkPreviewView, resolvedLink.view)
    ) {
      return {
        $type: 'app.bsky.embed.external',
        external: {
          uri: resolvedLink.uri as UriString,
          title: resolvedLink.view.name,
          description: `${resolvedLink.view.memberCount}/${resolvedLink.view.memberLimit}`,
        },
      }
    }
  }
  return undefined
}

async function resolveRecord(
  clients: LinkResolvers,
  queryClient: QueryClient,
  uri: string,
): Promise<com.atproto.repo.strongRef.Main> {
  const resolvedLink = await fetchResolveLinkQuery(queryClient, clients, uri)
  if (resolvedLink.type !== 'record') {
    throw Error(t`Expected uri to resolve to a record`)
  }
  return resolvedLink.record
}
