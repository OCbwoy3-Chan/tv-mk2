//@ts-nocheck
import {type ImagePickerAsset} from 'expo-image-picker'
import {type UriString} from '@atproto/lex'
import {type AtUriString, toDatetimeString} from '@atproto/syntax'
import {RichText} from '@bsky/sdk/richtext'
import {nanoid} from 'nanoid/non-secure'

import {
  deviceTimezone,
  type EventDraft,
  isEventDraftPublishable,
} from '#/lib/api/event'
import {
  DEFAULT_POLL_DURATION,
  isPollDraftPublishable,
  POLL_MAX_OPTIONS,
  POLL_MIN_OPTIONS,
  type PollDraft,
  type PollDuration,
  withSpareOption,
} from '#/lib/api/poll'
import {MAX_TAGS} from '#/lib/constants'
import {type VideoTelemetry} from '#/lib/media/video/telemetry'
import {type SelfLabel} from '#/lib/moderation'
import {MARKDOWN_LINK_PATTERN} from '#/lib/strings/markdown-links'
import {insertMentionAt} from '#/lib/strings/mention-manip'
import {
  applyFacetSyntax,
  applyMarkdownLinkFacets,
  parseMarkdownLinks,
  shortenLinks,
} from '#/lib/strings/rich-text-manip'
import {
  isBskyCustomFeedUrl,
  isBskyListUrl,
  isBskyPostUrl,
  isBskyStarterPackUrl,
  isBskyStartUrl,
  isShortLink,
  postUriToRelativePath,
  toBskyAppUrl,
} from '#/lib/strings/url-helpers'
import {logger} from '#/logger'
import {type ComposerImage, createInitialImages} from '#/state/gallery'
import {createPostgateRecord} from '#/state/queries/postgate/util'
import {threadgateRecordToAllowUISetting} from '#/state/queries/threadgate'
import {type ThreadgateAllowUISetting} from '#/state/queries/threadgate'
import {type ComposerOpts} from '#/state/shell/composer'
import {
  type LinkFacetMatch,
  suggestLinkCardUri,
} from '#/view/com/composer/text-input/text-input-util'
import {
  type BluemojiItem,
  type BluemojiRef,
  getBluemojiInsertionName,
} from '#/features/bluemoji/util'
import {type Gif} from '#/features/gifPicker/types'
import {
  addPollOption,
  createPollDraft,
  type PollDraft as BskyPollDraft,
  type PollEnd,
  removePollOption,
  reorderPollOptions,
  updatePollOption,
} from '#/features/polls/state'
import {type PollTheme} from '#/features/polls/themes'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'
import {moveItem} from './post-order'
import {
  createRedraftVideoState,
  createVideoState,
  type VideoAction,
  videoReducer,
  type VideoState,
} from './video'

type ImagesMedia = {
  type: 'images'
  images: ComposerImage[]
}

type GalleryMedia = {
  type: 'gallery'
  images: ComposerImage[]
}

type VideoMedia = {
  type: 'video'
  video: VideoState
}

type GifMedia = {
  type: 'gif'
  gif: Gif
  alt: string
}

type Link = {
  type: 'link'
  /*
   * A URL the user typed or pasted, validated by the link resolver rather than
   * at construction, so it carries lex's `uri` brand for the record and view
   * slots it flows into.
   */
  uri: UriString
}

type QuoteLink = Link & {
  /**
   * Whether it came from a post link in the text, so removing it loses
   * nothing: the link is still there.
   */
  fromText?: boolean
}

// This structure doesn't exactly correspond to the data model.
// Instead, it maps to how the UI is organized, and how we present a post.
export type EmbedDraft = {
  // We'll always submit quote and actual media (images, video, gifs) chosen by the user.
  quote: QuoteLink | undefined
  media: ImagesMedia | GalleryMedia | VideoMedia | GifMedia | undefined
  // This field may end up ignored if we have more important things to display than a link card:
  link: Link | undefined
  poll?: PollDraft
  event?: EventDraft
}

export type PostDraft = {
  bridgyOriginalText?: string
  bluemoji?: Record<string, BluemojiRef>
  id: string
  richtext: RichText
  topic?: app.bsky.feed.post.Main['topic']
  labels: SelfLabel[]
  /**
   * Outline tags written to `app.bsky.feed.post` `tags` (not in-text hashtags).
   */
  tags: string[]
  embed: EmbedDraft
  /**
   * Bluesky polls can accompany media and link cards, but not record
   * embeds, Witchsky polls (`embed.poll`), or events.
   */
  poll?: BskyPollDraft
  shortenedGraphemeLength: number
  atprotoRkeyV2?: {
    generation: 'tid' | 'prefix' | 'suffix'
    prefix?: string
    suffix?: string
  }
}

export type PostAction =
  | {type: 'update_bridgy_text'; text?: string}
  | {
      type: 'update_rkey'
      generation: 'tid' | 'prefix' | 'suffix'
      prefix?: string
      suffix?: string
    }
  | {type: 'register_bluemoji'; item: BluemojiItem}
  | {type: 'update_richtext'; richtext: RichText}
  | {type: 'update_topic'; topic: PostDraft['topic']}
  | {type: 'update_labels'; labels: SelfLabel[]}
  | {type: 'update_tags'; tags: string[]}
  | {type: 'embed_add_images'; images: ComposerImage[]}
  | {type: 'embed_move_image'; id: string; targetId: string}
  | {type: 'embed_update_image'; image: ComposerImage}
  | {type: 'embed_remove_image'; image: ComposerImage}
  | {
      type: 'embed_add_video'
      asset: ImagePickerAsset
      abortController: AbortController
      telemetry: VideoTelemetry
    }
  | {type: 'embed_remove_video'}
  | {type: 'embed_update_video'; videoAction: VideoAction}
  | {type: 'embed_add_uri'; uri: UriString}
  | {type: 'embed_remove_quote'}
  | {type: 'embed_remove_link'}
  | {type: 'embed_add_gif'; gif: Gif}
  | {type: 'embed_update_gif'; alt: string}
  | {type: 'embed_remove_gif'}
  | {type: 'embed_add_poll'}
  | {type: 'embed_remove_poll'}
  | {type: 'embed_update_poll_option'; index: number; text: string}
  | {type: 'embed_add_poll_option'}
  | {type: 'embed_remove_poll_option'; index: number}
  | {type: 'embed_set_poll_duration'; duration: PollDuration}
  /** A custom closing time (local `YYYY-MM-DDTHH:mm`), or undefined to clear it. */
  | {type: 'embed_set_poll_end'; endsAt: string | undefined}
  | {type: 'embed_set_poll_rkey'; rkey: string}
  | {type: 'embed_add_event'}
  | {type: 'embed_update_event'; patch: Partial<EventDraft>}
  | {type: 'embed_set_event_record'; record: {uri: string; cid: string}}
  | {type: 'embed_remove_event'}
  | {type: 'poll_add'}
  | {type: 'poll_remove'}
  | {type: 'poll_add_option'}
  | {type: 'poll_remove_option'; optionId: string}
  | {type: 'poll_update_option'; optionId: string; text: string}
  | {type: 'poll_reorder_options'; optionIds: string[]}
  | {type: 'poll_set_end'; end: PollEnd}
  | {type: 'poll_set_theme'; theme: PollTheme}

export function postHasAttachment(post: PostDraft): boolean {
  return Boolean(
    post.embed.media ||
    post.embed.link ||
    post.embed.quote ||
    post.embed.poll ||
    post.embed.event ||
    post.poll,
  )
}

export function postHasContent(post: PostDraft): boolean {
  return post.richtext.text.trim().length > 0 || postHasAttachment(post)
}

export function isPollPostable(post: PostDraft): boolean {
  const poll = post.embed.poll
  if (!poll) return true
  return (
    post.richtext.text.trim().length > 0 &&
    isPollDraftPublishable(poll) &&
    !post.embed.media &&
    !post.embed.link &&
    !post.embed.quote &&
    !post.embed.event
  )
}

export function isEventPostable(post: PostDraft): boolean {
  const event = post.embed.event
  if (!event) return true
  return (
    isEventDraftPublishable(event) &&
    !post.embed.media &&
    !post.embed.link &&
    !post.embed.quote &&
    !post.embed.poll
  )
}

export type ThreadDraft = {
  posts: PostDraft[]
  postgate: app.bsky.feed.postgate.Main
  threadgate: ThreadgateAllowUISetting[]
}

export type ComposerState = {
  thread: ThreadDraft
  activePostIndex: number
  mutableNeedsFocusActive: boolean
  /** ID of the draft being edited, if any. Used to update existing draft on save. */
  draftId?: string
  /** Whether the composer has been modified since loading a draft. */
  isDirty: boolean
  /** Map of localId -> loaded media path/URL for the current draft. Used for re-saving without re-copying media. */
  loadedMediaMap?: Map<string, string>
  /** Set of original localRef paths from the draft being edited. Used to identify orphaned media on save. */
  originalLocalRefs?: Set<string>
}

export type ComposerAction =
  | {type: 'retarget'; quoteUri?: string}
  | {type: 'update_postgate'; postgate: app.bsky.feed.postgate.Main}
  | {type: 'update_threadgate'; threadgate: ThreadgateAllowUISetting[]}
  | {
      type: 'update_post'
      postId: string
      postAction: PostAction
    }
  | {
      type: 'add_post'
    }
  | {
      type: 'remove_post'
      postId: string
    }
  | {
      type: 'move_post'
      postId: string
      direction: 'up' | 'down'
    }
  | {
      type: 'focus_adjacent_post'
      direction: 'up' | 'down'
    }
  | {
      type: 'focus_post'
      postId: string
    }
  | {
      type: 'restore_from_draft'
      draftId: string
      posts: PostDraft[]
      threadgateAllow: app.bsky.draft.defs.Draft['threadgateAllow']
      postgateEmbeddingRules: app.bsky.draft.defs.Draft['postgateEmbeddingRules']

      /** Map of localRefPath -> loaded media path/URL */
      loadedMedia: Map<string, string>
      /** Set of original localRef paths from the draft. Used to identify orphaned media on save. */
      originalLocalRefs: Set<string>
    }
  | {
      type: 'clear'
      initInteractionSettings:
        app.bsky.actor.defs.PostInteractionSettingsPref | undefined
    }
  | {
      type: 'mark_saved'
      draftId: string
    }

export function threadHasPoll(thread: ThreadDraft): boolean {
  return thread.posts.some(post => post.embed.poll)
}

function keepFirstPoll(posts: PostDraft[]): PostDraft[] {
  const first = posts.findIndex(post => post.embed.poll)
  return posts.map((post, index) =>
    post.embed.poll && index !== first
      ? postReducer(post, {type: 'embed_remove_poll'})
      : post,
  )
}

export function threadHasEvent(thread: ThreadDraft): boolean {
  return thread.posts.some(post => post.embed.event)
}

function keepFirstEvent(posts: PostDraft[]): PostDraft[] {
  const first = posts.findIndex(post => post.embed.event)
  return posts.map((post, index) =>
    post.embed.event && index !== first
      ? postReducer(post, {type: 'embed_remove_event'})
      : post,
  )
}

/**
 * Threshold for picking between embed variants. <= this count uses the
 * legacy `app.bsky.embed.images` shape; > this count promotes to
 * `app.bsky.embed.gallery`. Named to flag that if/when we deprecate the
 * legacy images embed entirely, this constant (and the variant split it
 * gates) should go away.
 */
export const LEGACY_IMAGES_EMBED_MAX = 4
export const MAX_GALLERY_IMAGES = 10

/**
 * Picks the embed variant for a set of images. <=4 lands in the legacy
 * `app.bsky.embed.images` shape; >4 promotes to `app.bsky.embed.gallery`.
 * Anything beyond the gallery cap is dropped by the hard slice; callers
 * should already have enforced the cap upstream (picker, paste, etc),
 * and the reducer logs a warning when the cap is exceeded so the UI
 * layer can surface a toast.
 */
function imagesToMediaVariant(
  images: ComposerImage[],
): ImagesMedia | GalleryMedia {
  return images.length <= LEGACY_IMAGES_EMBED_MAX
    ? {type: 'images', images: images.slice(0, LEGACY_IMAGES_EMBED_MAX)}
    : {type: 'gallery', images: images.slice(0, MAX_GALLERY_IMAGES)}
}

export function composerReducer(
  state: ComposerState,
  action: ComposerAction,
): ComposerState {
  switch (action.type) {
    case 'retarget': {
      const path = action.quoteUri && postUriToRelativePath(action.quoteUri)
      const quote: Link | undefined = path
        ? {type: 'link', uri: toBskyAppUrl(path) as UriString}
        : undefined
      return {
        ...state,
        isDirty: true,
        activePostIndex: 0,
        mutableNeedsFocusActive: true,
        thread: {
          ...state.thread,
          posts: state.thread.posts.map((post, index) =>
            index === 0 ? {...post, embed: {...post.embed, quote}} : post,
          ),
        },
      }
    }
    case 'update_postgate': {
      return {
        ...state,
        isDirty: true,
        thread: {
          ...state.thread,
          postgate: action.postgate,
        },
      }
    }
    case 'update_threadgate': {
      return {
        ...state,
        isDirty: true,
        thread: {
          ...state.thread,
          threadgate: action.threadgate,
        },
      }
    }
    case 'update_post': {
      if (
        action.postAction.type === 'embed_add_poll' &&
        threadHasPoll(state.thread)
      ) {
        return state
      }
      if (
        action.postAction.type === 'embed_add_event' &&
        threadHasEvent(state.thread)
      ) {
        return state
      }
      let nextPosts = state.thread.posts
      const postIndex = state.thread.posts.findIndex(
        p => p.id === action.postId,
      )
      if (postIndex !== -1) {
        nextPosts = state.thread.posts.slice()
        nextPosts[postIndex] = postReducer(
          state.thread.posts[postIndex],
          action.postAction,
        )
      }
      return {
        ...state,
        isDirty: true,
        thread: {
          ...state.thread,
          posts: nextPosts,
        },
      }
    }
    case 'add_post': {
      const activePostIndex = state.activePostIndex
      const nextPosts = [...state.thread.posts]
      nextPosts.splice(activePostIndex + 1, 0, {
        id: nanoid(),
        richtext: new RichText({text: ''}),
        shortenedGraphemeLength: 0,
        labels: [],
        tags: [],
        atprotoRkeyV2: state.thread.posts[activePostIndex]?.atprotoRkeyV2,
        embed: {
          quote: undefined,
          media: undefined,
          link: undefined,
        },
      })
      return {
        ...state,
        isDirty: true,
        activePostIndex: activePostIndex + 1,
        mutableNeedsFocusActive: true,
        thread: {
          ...state.thread,
          posts: nextPosts,
        },
      }
    }
    case 'remove_post': {
      if (state.thread.posts.length < 2) {
        return state
      }
      let nextActivePostIndex = state.activePostIndex
      const indexToRemove = state.thread.posts.findIndex(
        p => p.id === action.postId,
      )
      let nextPosts = [...state.thread.posts]
      if (indexToRemove !== -1) {
        const postToRemove = state.thread.posts[indexToRemove]
        if (postToRemove.embed.media?.type === 'video') {
          postToRemove.embed.media.video.abortController.abort()
        }
        nextPosts.splice(indexToRemove, 1)
        nextActivePostIndex = Math.max(0, indexToRemove - 1)
      }
      return {
        ...state,
        isDirty: true,
        activePostIndex: nextActivePostIndex,
        mutableNeedsFocusActive: true,
        thread: {
          ...state.thread,
          posts: nextPosts,
        },
      }
    }
    case 'move_post': {
      const nextPosts = moveItem(
        state.thread.posts,
        action.postId,
        action.direction,
      )
      // A Bluesky poll can only be attached to the first post.
      if (
        !nextPosts ||
        (state.thread.posts[0].poll && nextPosts[0] !== state.thread.posts[0])
      ) {
        return state
      }

      const activePostId = state.thread.posts[state.activePostIndex].id
      return {
        ...state,
        isDirty: true,
        activePostIndex: nextPosts.findIndex(post => post.id === activePostId),
        mutableNeedsFocusActive: true,
        thread: {
          ...state.thread,
          posts: nextPosts,
        },
      }
    }
    case 'focus_adjacent_post': {
      const index = state.activePostIndex + (action.direction === 'up' ? -1 : 1)
      if (index < 0 || index >= state.thread.posts.length) return state
      return {...state, activePostIndex: index, mutableNeedsFocusActive: true}
    }
    case 'focus_post': {
      const nextActivePostIndex = state.thread.posts.findIndex(
        p => p.id === action.postId,
      )
      if (nextActivePostIndex === -1) {
        return state
      }
      return {
        ...state,
        activePostIndex: nextActivePostIndex,
      }
    }
    case 'restore_from_draft': {
      const {
        draftId,
        posts,
        threadgateAllow,
        postgateEmbeddingRules,
        loadedMedia,
        originalLocalRefs,
      } = action

      return {
        activePostIndex: 0,
        mutableNeedsFocusActive: true,
        draftId,
        isDirty: false,
        loadedMediaMap: loadedMedia,
        originalLocalRefs,
        thread: {
          posts: keepFirstEvent(keepFirstPoll(posts)),
          postgate: createPostgateRecord({
            post: '',
            embeddingRules: postgateEmbeddingRules,
          }),
          threadgate: threadgateRecordToAllowUISetting({
            $type: 'app.bsky.feed.threadgate',
            post: '' as AtUriString,
            createdAt: toDatetimeString(new Date()),
            allow: threadgateAllow,
          }),
        },
      }
    }
    case 'clear': {
      return createComposerState({
        initText: undefined,
        initMention: undefined,
        initImageUris: [],
        initQuoteUri: undefined,
        initInteractionSettings: action.initInteractionSettings,
        initVideoUri: undefined,
        initTags: undefined,
      })
    }
    case 'mark_saved': {
      return {
        ...state,
        isDirty: false,
        draftId: action.draftId,
      }
    }
  }
}

const pad2 = (n: number) => String(n).padStart(2, '0')

function postReducer(state: PostDraft, action: PostAction): PostDraft {
  if (
    state.poll &&
    action.type === 'embed_add_uri' &&
    isRecordEmbedUri(action.uri)
  ) {
    return state
  }
  switch (action.type) {
    case 'update_bridgy_text': {
      return {...state, bridgyOriginalText: action.text}
    }
    case 'update_richtext': {
      return {
        ...state,
        richtext: action.richtext,
        shortenedGraphemeLength: getShortenedLength(action.richtext),
      }
    }
    case 'update_topic': {
      return {...state, topic: action.topic}
    }
    case 'update_labels': {
      return {
        ...state,
        labels: action.labels,
      }
    }
    case 'update_rkey': {
      return {
        ...state,
        atprotoRkeyV2: {
          generation: action.generation,
          prefix: action.prefix ?? '',
          suffix: action.suffix ?? '',
        },
      }
    }
    case 'update_tags': {
      return {
        ...state,
        tags: action.tags,
      }
    }
    case 'embed_add_images': {
      if (action.images.length === 0 || state.embed.poll || state.embed.event) {
        return state
      }
      const prevMedia = state.embed.media
      let nextMedia = prevMedia
      const prevCount =
        prevMedia?.type === 'images' || prevMedia?.type === 'gallery'
          ? prevMedia.images.length
          : 0
      const incomingCount = prevCount + action.images.length
      if (incomingCount > MAX_GALLERY_IMAGES) {
        // Defense in depth: callers (applyGalleryCap in Composer) should have
        // already trimmed and surfaced a toast. The hard slice in
        // imagesToMediaVariant still drops the excess so the cap holds.
        logger.warn('composer: image add exceeds MAX_GALLERY_IMAGES', {
          prevCount,
          incomingCount,
          dropped: incomingCount - MAX_GALLERY_IMAGES,
        })
      }
      if (!prevMedia) {
        nextMedia = imagesToMediaVariant(action.images)
      } else if (prevMedia.type === 'images' || prevMedia.type === 'gallery') {
        nextMedia = imagesToMediaVariant([
          ...prevMedia.images,
          ...action.images,
        ])
      }
      return {
        ...state,
        embed: {
          ...state.embed,
          media: nextMedia,
        },
      }
    }
    case 'embed_move_image': {
      const media = state.embed.media
      if (media?.type !== 'images' && media?.type !== 'gallery') return state
      const from = media.images.findIndex(img => img.source.id === action.id)
      const to = media.images.findIndex(
        img => img.source.id === action.targetId,
      )
      if (from < 0 || to < 0 || from === to) return state

      // Move the current image, including any edits made since the drag began.
      const images = media.images.slice()
      const [moved] = images.splice(from, 1)
      images.splice(to, 0, moved)
      return {...state, embed: {...state.embed, media: {...media, images}}}
    }
    case 'embed_update_image': {
      const prevMedia = state.embed.media
      if (prevMedia?.type === 'images' || prevMedia?.type === 'gallery') {
        const updatedImage = action.image
        const nextMedia = {
          ...prevMedia,
          images: prevMedia.images.map(img => {
            if (img.source.id === updatedImage.source.id) {
              return updatedImage
            }
            return img
          }),
        }
        return {
          ...state,
          embed: {
            ...state.embed,
            media: nextMedia,
          },
        }
      }
      return state
    }
    case 'embed_remove_image': {
      const prevMedia = state.embed.media
      let nextLabels = state.labels
      if (prevMedia?.type === 'images' || prevMedia?.type === 'gallery') {
        const removedImage = action.image
        const remainingImages = prevMedia.images.filter(img => {
          return img.source.id !== removedImage.source.id
        })
        let nextMedia: ImagesMedia | GalleryMedia | undefined
        if (remainingImages.length === 0) {
          nextMedia = undefined
          if (!state.embed.link) {
            nextLabels = []
          }
        } else {
          // Re-pick the variant so a gallery that shrinks to <=4 demotes
          // back to the legacy `app.bsky.embed.images` shape - keeps old
          // clients rendering it when possible.
          nextMedia = imagesToMediaVariant(remainingImages)
        }
        return {
          ...state,
          labels: nextLabels,
          embed: {
            ...state.embed,
            media: nextMedia,
          },
        }
      }
      return state
    }
    case 'embed_add_video': {
      if (state.embed.poll || state.embed.event) {
        return state
      }
      const prevMedia = state.embed.media
      let nextMedia = prevMedia
      if (!prevMedia) {
        nextMedia = {
          type: 'video',
          video: createVideoState(
            action.asset,
            action.abortController,
            action.telemetry,
          ),
        }
      }
      return {
        ...state,
        embed: {
          ...state.embed,
          media: nextMedia,
        },
      }
    }
    case 'embed_update_video': {
      const videoAction = action.videoAction
      const prevMedia = state.embed.media
      let nextMedia = prevMedia
      if (prevMedia?.type === 'video') {
        nextMedia = {
          ...prevMedia,
          video: videoReducer(prevMedia.video, videoAction),
        }
      }
      return {
        ...state,
        embed: {
          ...state.embed,
          media: nextMedia,
        },
      }
    }
    case 'embed_remove_video': {
      const prevMedia = state.embed.media
      let nextMedia = prevMedia
      if (prevMedia?.type === 'video') {
        prevMedia.video.abortController.abort()
        nextMedia = undefined
      }
      let nextLabels = state.labels
      if (!state.embed.link) {
        nextLabels = []
      }
      return {
        ...state,
        labels: nextLabels,
        embed: {
          ...state.embed,
          media: nextMedia,
        },
      }
    }
    case 'embed_add_uri': {
      if (state.embed.poll || state.embed.event) {
        return state
      }
      const prevQuote = state.embed.quote
      const prevLink = state.embed.link
      let nextQuote = prevQuote
      let nextLink = prevLink
      if (isBskyPostUrl(action.uri)) {
        if (!prevQuote) {
          nextQuote = {
            type: 'link',
            uri: action.uri,
            fromText: true,
          }
        }
      } else {
        if (!prevLink) {
          nextLink = {
            type: 'link',
            uri: action.uri,
          }
        }
      }
      return {
        ...state,
        embed: {
          ...state.embed,
          quote: nextQuote,
          link: nextLink,
        },
      }
    }
    case 'embed_remove_link': {
      let nextLabels = state.labels
      if (!state.embed.media) {
        nextLabels = []
      }
      return {
        ...state,
        labels: nextLabels,
        embed: {
          ...state.embed,
          link: undefined,
        },
      }
    }
    case 'embed_remove_quote': {
      return {
        ...state,
        embed: {
          ...state.embed,
          quote: undefined,
        },
      }
    }
    case 'embed_add_gif': {
      if (state.embed.poll || state.embed.event) {
        return state
      }
      const prevMedia = state.embed.media
      let nextMedia = prevMedia
      if (!prevMedia) {
        nextMedia = {
          type: 'gif',
          gif: action.gif,
          alt: '',
        }
      }
      return {
        ...state,
        embed: {
          ...state.embed,
          media: nextMedia,
        },
      }
    }
    case 'register_bluemoji': {
      return {
        ...state,
        bluemoji: {
          ...state.bluemoji,
          [getBluemojiInsertionName(action.item, state.bluemoji)]: {
            did: action.item.did,
            name: action.item.record.name,
            record: {uri: action.item.uri, cid: action.item.cid},
          },
        },
      }
    }
    case 'embed_update_gif': {
      const prevMedia = state.embed.media
      let nextMedia = prevMedia
      if (prevMedia?.type === 'gif') {
        nextMedia = {
          ...prevMedia,
          alt: action.alt,
        }
      }
      return {
        ...state,
        embed: {
          ...state.embed,
          media: nextMedia,
        },
      }
    }
    case 'embed_remove_gif': {
      const prevMedia = state.embed.media
      let nextMedia = prevMedia
      if (prevMedia?.type === 'gif') {
        nextMedia = undefined
      }
      return {
        ...state,
        embed: {
          ...state.embed,
          media: nextMedia,
        },
      }
    }
    case 'embed_add_poll': {
      if (postHasAttachment(state)) {
        return state
      }
      return {
        ...state,
        embed: {
          ...state.embed,
          poll: {
            options: ['', ''],
            duration: DEFAULT_POLL_DURATION,
          },
        },
      }
    }
    case 'embed_update_poll_option': {
      const poll = state.embed.poll
      if (!poll || action.index < 0 || action.index >= poll.options.length) {
        return state
      }
      return {
        ...state,
        embed: {
          ...state.embed,
          poll: {
            ...poll,
            options: withSpareOption(
              poll.options.map((text, i) =>
                i === action.index ? action.text : text,
              ),
            ),
          },
        },
      }
    }
    case 'embed_add_poll_option': {
      const poll = state.embed.poll
      if (!poll || poll.options.length >= POLL_MAX_OPTIONS) {
        return state
      }
      return {
        ...state,
        embed: {
          ...state.embed,
          poll: {...poll, options: [...poll.options, '']},
        },
      }
    }
    case 'embed_remove_poll_option': {
      const poll = state.embed.poll
      if (!poll || poll.options.length <= POLL_MIN_OPTIONS) {
        return state
      }
      return {
        ...state,
        embed: {
          ...state.embed,
          poll: {
            ...poll,
            options: poll.options.filter((_, i) => i !== action.index),
          },
        },
      }
    }
    case 'embed_set_poll_duration': {
      const poll = state.embed.poll
      if (!poll) {
        return state
      }
      return {
        ...state,
        embed: {
          ...state.embed,
          // Picking a preset replaces a custom closing time.
          poll: {...poll, duration: action.duration, endsAt: undefined},
        },
      }
    }
    case 'embed_set_poll_end': {
      const poll = state.embed.poll
      if (!poll) {
        return state
      }
      return {
        ...state,
        embed: {
          ...state.embed,
          poll: {...poll, endsAt: action.endsAt},
        },
      }
    }
    case 'embed_set_poll_rkey': {
      const poll = state.embed.poll
      if (!poll) {
        return state
      }
      return {
        ...state,
        embed: {
          ...state.embed,
          poll: {...poll, rkey: action.rkey},
        },
      }
    }
    case 'embed_remove_poll': {
      return {
        ...state,
        embed: {
          ...state.embed,
          poll: undefined,
        },
      }
    }
    case 'embed_add_event': {
      if (postHasAttachment(state)) {
        return state
      }
      const now = new Date()
      return {
        ...state,
        embed: {
          ...state.embed,
          event: {
            name: '',
            date: `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`,
            time: '18:00',
            timezone: deviceTimezone(),
            mode: 'inperson',
          },
        },
      }
    }
    case 'embed_update_event': {
      if (!state.embed.event) return state
      return {
        ...state,
        embed: {
          ...state.embed,
          event: {...state.embed.event, ...action.patch},
        },
      }
    }
    case 'embed_set_event_record': {
      if (!state.embed.event) return state
      return {
        ...state,
        embed: {
          ...state.embed,
          event: {...state.embed.event, record: action.record},
        },
      }
    }
    case 'embed_remove_event': {
      return {
        ...state,
        embed: {
          ...state.embed,
          event: undefined,
        },
      }
    }
    case 'poll_add': {
      if (
        state.poll ||
        state.embed.poll ||
        state.embed.event ||
        hasRecordEmbed(state.embed)
      ) {
        return state
      }
      return {...state, poll: createPollDraft()}
    }
    case 'poll_remove': {
      return {...state, poll: undefined}
    }
    case 'poll_add_option': {
      if (!state.poll) return state
      return {...state, poll: addPollOption(state.poll)}
    }
    case 'poll_remove_option': {
      if (!state.poll) return state
      return {...state, poll: removePollOption(state.poll, action.optionId)}
    }
    case 'poll_reorder_options': {
      if (!state.poll) return state
      return {...state, poll: reorderPollOptions(state.poll, action.optionIds)}
    }
    case 'poll_set_end': {
      if (!state.poll) return state
      return {...state, poll: {...state.poll, end: action.end}}
    }
    case 'poll_set_theme': {
      if (!state.poll) return state
      return {...state, poll: {...state.poll, theme: action.theme}}
    }
    case 'poll_update_option': {
      if (!state.poll) return state
      return {
        ...state,
        poll: updatePollOption(state.poll, action.optionId, action.text),
      }
    }
  }
}

/**
 * Bluesky links that publish as a record embed: posts, feeds, lists and
 * starter packs, including `go.bsky.app` short links to starter packs.
 */
export function isRecordEmbedUri(uri: string) {
  return (
    isBskyPostUrl(uri) ||
    isBskyCustomFeedUrl(uri) ||
    isBskyListUrl(uri) ||
    isBskyStartUrl(uri) ||
    isBskyStarterPackUrl(uri) ||
    isShortLink(uri)
  )
}

/** Whether the embed holds a record, which a post can't combine with a poll. */
export function hasRecordEmbed(embed: EmbedDraft) {
  return !!embed.quote || (!!embed.link && isRecordEmbedUri(embed.link.uri))
}

export function createComposerState({
  initText,
  initBluemoji,
  initExternalUri,
  initTopic,
  initMention,
  initImageUris,
  initQuoteUri,
  initInteractionSettings,
  initVideoUri,
  initatprotoRkeyV2,
  initTags,
}: {
  initText: string | undefined
  initBluemoji?: ComposerOpts['bluemoji']
  initExternalUri?: string
  initTopic?: ComposerOpts['topic']
  initMention: string | undefined
  initImageUris: ComposerOpts['imageUris']
  initQuoteUri: string | undefined
  initInteractionSettings:
    app.bsky.actor.defs.PostInteractionSettingsPref | undefined
  initVideoUri?: ComposerOpts['videoUri']
  initatprotoRkeyV2?: PostDraft['atprotoRkeyV2']
  initTags?: ComposerOpts['tags']
}): ComposerState {
  let media: ImagesMedia | GalleryMedia | VideoMedia | undefined
  if (initImageUris?.length) {
    media = imagesToMediaVariant(createInitialImages(initImageUris))
  } else if (initVideoUri?.blobRef) {
    media = {
      type: 'video',
      video: createRedraftVideoState({
        blobRef: initVideoUri.blobRef as unknown as Parameters<
          typeof createRedraftVideoState
        >[0]['blobRef'],
        width: initVideoUri.width,
        height: initVideoUri.height,
        altText: initVideoUri.altText || '',
        playlistUri: initVideoUri.uri,
        ownerDid: initVideoUri.ownerDid,
        captions: initVideoUri.captions,
        originalCaptions: initVideoUri.originalCaptions,
      }),
    }
  }
  let quote: Link | undefined
  if (initQuoteUri) {
    // TODO: Consider passing the app url directly.
    const path = postUriToRelativePath(initQuoteUri)
    if (path) {
      quote = {
        type: 'link',
        uri: toBskyAppUrl(path) as UriString,
      }
    }
  }
  const initRichText = new RichText({
    text: initText
      ? initText
      : initMention
        ? insertMentionAt(
            `@${initMention}`,
            initMention.length + 1,
            `${initMention}`,
          )
        : '',
  })

  let link: Link | undefined

  /**
   * `initText` atm is only used for compose intents, meaning share links from
   * external sources. If `initText` is defined, we want to extract links/posts
   * from `initText` and suggest them as embeds.
   *
   * This checks for posts separately from other types of links so that posts
   * can become quotes. The util `suggestLinkCardUri` is then applied to ensure
   * we suggest at most 1 of each.
   */
  if (initText) {
    initRichText.detectFacetsWithoutResolution()
    applyMarkdownLinkFacets(initRichText)
    applyFacetSyntax(initRichText)
    const detectedExtUris = new Map<string, LinkFacetMatch>()
    const detectedPostUris = new Map<string, LinkFacetMatch>()
    if (initRichText.facets) {
      for (const facet of initRichText.facets) {
        for (const feature of facet.features) {
          if (bsky.isType(app.bsky.richtext.facet.link, feature)) {
            if (isBskyPostUrl(feature.uri)) {
              detectedPostUris.set(feature.uri, {facet, rt: initRichText})
            } else {
              detectedExtUris.set(feature.uri, {facet, rt: initRichText})
            }
          }
        }
      }
    }
    const pastSuggestedUris = new Set<string>()
    const suggestedExtUri = suggestLinkCardUri(
      true,
      detectedExtUris,
      new Map(),
      pastSuggestedUris,
    )
    if (suggestedExtUri) {
      link = {
        type: 'link',
        uri: suggestedExtUri as UriString,
      }
    }
    const suggestedPostUri = suggestLinkCardUri(
      true,
      detectedPostUris,
      new Map(),
      pastSuggestedUris,
    )
    if (suggestedPostUri) {
      /*
       * `initQuote` is only populated via in-app user action, but we're being
       * future-defensive here.
       */
      if (!quote) {
        quote = {
          type: 'link',
          uri: suggestedPostUri as UriString,
        }
      }
    }
  } else if (initMention) {
    // highlight the mention
    initRichText.detectFacetsWithoutResolution()
    applyMarkdownLinkFacets(initRichText)
    applyFacetSyntax(initRichText)
  }

  /*
   * A directly seeded external embed (a tile to post) attaches the link card
   * without putting the URL in the text input, so the composer opens to a
   * blank message with just the card on it.
   */
  if (!link && initExternalUri) {
    link = {
      type: 'link',
      uri: initExternalUri as UriString,
    }
  }

  return {
    activePostIndex: 0,
    mutableNeedsFocusActive: false,
    isDirty: false,
    thread: {
      posts: [
        {
          id: nanoid(),
          richtext: initRichText,
          bluemoji: initBluemoji,
          topic: initTopic,
          shortenedGraphemeLength: getShortenedLength(initRichText),
          labels: [],
          tags: initTags?.length ? initTags.slice(0, MAX_TAGS) : [],
          atprotoRkeyV2: initatprotoRkeyV2,
          embed: {
            quote,
            media,
            link,
          },
        },
      ],
      postgate: createPostgateRecord({
        post: '',
        embeddingRules: initInteractionSettings?.postgateEmbeddingRules || [],
      }),
      threadgate: threadgateRecordToAllowUISetting({
        $type: 'app.bsky.feed.threadgate',
        post: '' as AtUriString,
        createdAt: toDatetimeString(new Date()),
        allow: initInteractionSettings?.threadgateAllowRules,
      }),
    },
  }
}

const MARKDOWN_LINK_RE = new RegExp(MARKDOWN_LINK_PATTERN.source)

/**
 * Grapheme length for the char counter. TextInput already ran
 * detectFacetsWithoutResolution (and merged markdown facets) on `rt`, so we
 * only re-parse when markdown link syntax is present — that path rewrites
 * `[text](url)` to display text before measuring.
 */
export function getShortenedLength(rt: RichText) {
  const parsed = MARKDOWN_LINK_RE.test(rt.text)
    ? parseMarkdownLinks(rt.text)
    : {text: rt.text, facets: []}
  const measuredRt = new RichText({text: parsed.text})
  measuredRt.detectFacetsWithoutResolution()
  measuredRt.facets = [
    ...(measuredRt.facets ?? []).filter(
      facet =>
        !parsed.facets.some(
          markdown =>
            facet.index.byteStart < markdown.index.byteEnd &&
            facet.index.byteEnd > markdown.index.byteStart,
        ),
    ),
    ...(parsed.facets as unknown as NonNullable<typeof measuredRt.facets>),
  ]
  applyFacetSyntax(measuredRt, {removeSyntax: true})
  return shortenLinks(measuredRt, true, parsed.facets).graphemeLength
}
