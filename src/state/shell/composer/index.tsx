import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {type BlobRef} from '@atproto/api'
import {type ModerationDecision} from '@bsky/sdk/moderation'
import {useLingui} from '@lingui/react/macro'
import {useQueryClient} from '@tanstack/react-query'
import {nanoid} from 'nanoid/non-secure'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {postUriToRelativePath, toBskyAppUrl} from '#/lib/strings/url-helpers'
import {purgeTemporaryImageFiles} from '#/state/gallery'
import {
  precacheResolveLinkQuery,
  RQKEY_GIF_ROOT,
  RQKEY_LINK_ROOT,
} from '#/state/queries/resolve-link'
import {useSession} from '#/state/session'
import {clearRecovery, readRecovery} from '#/state/shell/composer/recovery'
import {type Recovery} from '#/state/shell/composer/recovery/codec'
import {type ComposerState} from '#/view/com/composer/state/composer'
import {MinimizedComposerPrompt} from '#/components/MinimizedComposerPrompt'
import * as Prompt from '#/components/Prompt'
import * as Toast from '#/components/Toast'
import {IS_NATIVE} from '#/env'
import {type BluemojiRef} from '#/features/bluemoji/util'
import {type app} from '#/lexicons'

/** Native provides idle callbacks; use the next frame on web for browser support. */
function schedulePurge(callback: () => void): number {
  return IS_NATIVE
    ? requestIdleCallback(callback)
    : requestAnimationFrame(callback)
}
function cancelPurge(id: number) {
  if (IS_NATIVE) {
    cancelIdleCallback(id)
  } else {
    cancelAnimationFrame(id)
  }
}

export interface ComposerOptsPostRef {
  uri: string
  cid: string
  text: string
  facets?: app.bsky.feed.post.Main['facets']
  langs?: string[]
  author: app.bsky.actor.defs.ProfileViewBasic
  embed?: app.bsky.feed.defs.PostView['embed']
  moderation?: ModerationDecision
}

export type OnPostSuccessData =
  | {
      replyToUri?: string
      posts: app.bsky.unspecced.getPostThreadV2.ThreadItem[]
    }
  | undefined

export type ComposerLogContext =
  | 'Fab'
  | 'PostReply'
  | 'QuotePost'
  | 'ProfileFeed'
  | 'Deeplink'
  | 'Hashtag'
  | 'Other'

export interface ComposerOpts {
  /** Retain the minimized presentation when recovering a composition. */
  isMinimized?: boolean

  /** Local composition restored after an account switch or native app termination. */
  recoveredState?: ComposerState

  /** Open the account picker when the composer mounts. */
  openAccountSwitcher?: boolean
  activeAccountDid?: string
  replyTo?: ComposerOptsPostRef
  onPost?: (postUri: string | undefined, data?: OnPostSuccessData) => void
  onPostSuccess?: (data: OnPostSuccessData) => void
  quote?: app.bsky.feed.defs.PostView
  /**
   * A post to quote by at-uri, for callers that only have the URI. Unlike
   * `quote`, the composer fetches and checks the post itself, and drops the
   * quote if it can't be loaded or quoted.
   */
  quoteUri?: string
  mention?: string // handle of user to mention
  text?: string
  /** Preserve the original custom emoji sources when redrafting. */
  bluemoji?: Record<string, BluemojiRef>
  /**
   * Seeds an external link-card embed without putting the URL in the text
   * input, so the composer opens to a blank message with just the card.
   */
  externalUri?: string
  /** Tile at-URI supplied by a compose intent. */
  tileUri?: string
  topic?: app.bsky.feed.post.Topic
  /**
   * Outline tags from `app.bsky.feed.post` `tags` (e.g. when redrafting).
   */
  tags?: string[]
  imageUris?: {
    uri: string
    width: number
    height: number
    altText?: string
    blobRef?: BlobRef
  }[]
  videoUri?: {
    ownerDid?: string
    captions?: {lang: string; file: File}[]
    originalCaptions?: app.bsky.embed.video.Caption[]
    uri: string
    width: number
    height: number
    blobRef?: BlobRef
    altText?: string
  }
  openGallery?: boolean
  logContext?: ComposerLogContext
  /**
   * A post of the viewer's to edit. Opens the edit composer instead, and the
   * other options are ignored.
   */
  editPost?: app.bsky.feed.defs.PostView
  /**
   * The post this one redrafts, which `onPost` deletes once the new one is
   * published.
   */
  redraftOf?: string
}

type ComposerTarget = Pick<ComposerOpts, 'replyTo' | 'quote' | 'quoteUri'> & {
  /** Leave the post's quote as it is, rather than set it from `quote`. */
  keepQuote?: boolean
}
type StateContext =
  | (ComposerOpts & {
      isMinimized?: boolean
      target?: ComposerTarget
      /**
       * Identifies one composition, so the composer remounts when another
       * replaces it without closing in between.
       */
      sessionKey?: string
    })
  | undefined

/**
 * What the mounted composer says about its composition, so that opening
 * another one while it's minimized can offer what makes sense.
 */
export type ComposerHandle = {
  getSummary: () => {
    isEmpty: boolean
    /** The start of its text, or empty if it has none. */
    preview: string
    replyTo?: ComposerOptsPostRef
    replyToUri?: string
    quoteUri?: string
    canSaveDraft: boolean
    /**
     * Whether it's publishing, or waiting on an upload to publish, so it has
     * to stay mounted.
     */
    isBusy: boolean
    hasPoll: boolean
  }
  /** Saves the composition as a draft, without closing. */
  saveDraft: () => Promise<boolean>
  /** Everything needed to remount the composer as it is now. */
  snapshot: () => Pick<
    ComposerOpts,
    'recoveredState' | 'replyTo' | 'activeAccountDid'
  >
}
type ControlsContext = {
  openComposer: (opts: ComposerOpts) => void
  closeComposer: (opts?: {includeMinimized?: boolean}) => boolean
  minimizeComposer: () => void
  restoreComposer: () => void
}

const stateContext = createContext<StateContext>(undefined)
stateContext.displayName = 'ComposerStateContext'
const handleContext = createContext<(handle: ComposerHandle | null) => void>(
  () => {},
)
handleContext.displayName = 'ComposerHandleContext'
const controlsContext = createContext<ControlsContext>({
  openComposer(_opts: ComposerOpts) {},
  closeComposer() {
    return false
  },
  minimizeComposer() {},
  restoreComposer() {},
})
controlsContext.displayName = 'ComposerControlsContext'

export function Provider({children}: React.PropsWithChildren<{}>) {
  const {t: l} = useLingui()
  const switchControl = Prompt.usePromptControl()
  const [pendingTarget, setPendingTarget] = useState<{
    opts: ComposerOpts
    session: NonNullable<StateContext>
    summary?: ReturnType<ComposerHandle['getSummary']>
  }>()
  const composerHandle = useRef<ComposerHandle | null>(null)
  /**
   * A minimized composition set aside while the edit composer is open, to
   * come back once the edit is done.
   */
  const setAside = useRef<NonNullable<StateContext>>(undefined)
  const registerComposerHandle = useNonReactiveCallback(
    (handle: ComposerHandle | null) => {
      composerHandle.current = handle
    },
  )
  const {currentAccount, accounts} = useSession()
  const [recovery] = useState<
    Recovery | Promise<Recovery | undefined> | undefined
  >(() => (currentAccount ? readRecovery(currentAccount.did) : undefined))
  const recoveryCancelled = useRef(false)
  const [state, setState] = useState<StateContext>(() => {
    if (
      !recovery ||
      recovery instanceof Promise ||
      !accounts.some(a => a.did === recovery.opts.activeAccountDid)
    ) {
      return undefined
    }
    return {...recovery.opts, recoveredState: recovery.state}
  })
  const queryClient = useQueryClient()
  const pendingPurgeRef = useRef<number | undefined>(undefined)

  function cancelPendingPurge() {
    if (pendingPurgeRef.current !== undefined) {
      cancelPurge(pendingPurgeRef.current)
      pendingPurgeRef.current = undefined
    }
  }

  useEffect(() => {
    return () => {
      if (pendingPurgeRef.current !== undefined) {
        cancelPurge(pendingPurgeRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!(recovery instanceof Promise)) return
    let cancelled = false
    void recovery.then(restored => {
      if (
        cancelled ||
        recoveryCancelled.current ||
        !restored ||
        !accounts.some(
          account => account.did === restored.opts.activeAccountDid,
        )
      ) {
        return
      }
      setState(
        previous =>
          previous ?? {...restored.opts, recoveredState: restored.state},
      )
    })
    return () => {
      cancelled = true
    }
  }, [recovery, accounts])

  const openComposer = useNonReactiveCallback((opts: ComposerOpts) => {
    recoveryCancelled.current = true
    if (opts.quote) {
      const path = postUriToRelativePath(opts.quote.uri)
      if (path) {
        const appUrl = toBskyAppUrl(path)
        precacheResolveLinkQuery(queryClient, appUrl, {
          type: 'record',
          kind: 'post',
          record: {
            cid: opts.quote.cid,
            uri: opts.quote.uri,
          },
          view: opts.quote,
        })
      }
    }
    const author = opts.replyTo?.author || opts.quote?.author
    const isBlocked = Boolean(
      author &&
      (author.viewer?.blocking ||
        author.viewer?.blockedBy ||
        author.viewer?.blockingByList),
    )
    if (isBlocked) {
      Toast.show(l`Cannot interact with a blocked user`, {
        type: 'warning',
      })
    } else {
      if (state) {
        if (!state.isMinimized) return
        const summary = composerHandle.current?.getSummary()
        if (opts.editPost && summary && !summary.isEmpty) {
          editAside(opts, summary)
        } else if (!bringsContent(opts) || isSameTarget(opts, summary)) {
          setState({...state, isMinimized: false})
        } else if (summary?.isEmpty) {
          // Nothing to lose, so the new composition just takes its place
          startFresh(opts)
        } else {
          setPendingTarget({opts, session: state, summary})
          switchControl.open()
        }
        return
      }
      /*
       * A purge scheduled by the previous composer must not delete files from
       * a composer that is opened before the callback gets to run.
       */
      cancelPendingPurge()
      setState(prevOpts => {
        if (prevOpts) {
          // Never replace an already open composer.
          return prevOpts
        }
        return {...opts, sessionKey: nanoid()}
      })
    }
  })

  /**
   * Replaces the minimized composition with a new one. Its temporary files
   * stay until the composer next closes, as the new composition may share
   * them.
   */
  const startFresh = useNonReactiveCallback((opts: ComposerOpts) => {
    setAside.current = undefined
    if (currentAccount) clearRecovery(currentAccount.did)
    setState({...opts, sessionKey: nanoid()})
  })

  /**
   * Edits a post without asking about the minimized composition: an edit is
   * short and can't be minimized, so the minimized post sets aside until it's
   * done, then comes back minimized as it was. Its recovery copy and temporary
   * files stay meanwhile.
   */
  const editAside = useNonReactiveCallback(
    (opts: ComposerOpts, summary: ReturnType<ComposerHandle['getSummary']>) => {
      if (!state || !composerHandle.current) return
      if (summary.isBusy) {
        // Unmounting it now would cancel its publish
        Toast.show(l`Wait for your minimized post to finish sending`, {
          type: 'warning',
        })
        return
      }
      setAside.current = {
        ...state,
        ...composerHandle.current.snapshot(),
        target: undefined,
        openGallery: false,
        openAccountSwitcher: false,
        isMinimized: true,
      }
      setState({...opts, sessionKey: nanoid()})
    },
  )

  const closeComposer = useNonReactiveCallback(
    (opts?: {includeMinimized?: boolean}) => {
      let wasOpen = !!state && (!state.isMinimized || !!opts?.includeMinimized)
      if (wasOpen && state?.editPost && setAside.current) {
        // Bring back the post that was minimized before the edit
        setState(setAside.current)
        setAside.current = undefined
      } else if (wasOpen) {
        recoveryCancelled.current = true
        setState(undefined)
        if (currentAccount) clearRecovery(currentAccount.did)
        cancelPendingPurge()
        pendingPurgeRef.current = schedulePurge(() => {
          pendingPurgeRef.current = undefined
          void purgeTemporaryImageFiles()
          // Purging deletes cached thumbnails on disk, so remove the query
          // caches that may hold references to those now-deleted file paths.
          // Without this, restoring a draft would serve stale ResolvedLink
          // data pointing at missing files, causing "Failed to load blob".
          queryClient.removeQueries({queryKey: [RQKEY_LINK_ROOT]})
          queryClient.removeQueries({queryKey: [RQKEY_GIF_ROOT]})
        })
      }

      return wasOpen
    },
  )

  const minimizeComposer = useNonReactiveCallback(() => {
    setState(previous =>
      previous
        ? {
            ...previous,
            isMinimized: true,
            openGallery: false,
            openAccountSwitcher: false,
          }
        : previous,
    )
  })

  const restoreComposer = useNonReactiveCallback(() => {
    setState(previous =>
      previous ? {...previous, isMinimized: false} : previous,
    )
  })

  const api = useMemo(
    () => ({
      openComposer,
      closeComposer,
      minimizeComposer,
      restoreComposer,
    }),
    [openComposer, closeComposer, minimizeComposer, restoreComposer],
  )

  return (
    <stateContext.Provider value={state}>
      <handleContext.Provider value={registerComposerHandle}>
        <controlsContext.Provider value={api}>
          {children}
          <MinimizedComposerPrompt
            control={switchControl}
            kind={
              pendingTarget?.opts.redraftOf
                ? 'redraft'
                : pendingTarget?.opts.editPost
                  ? 'edit'
                  : pendingTarget?.opts.replyTo
                    ? 'reply'
                    : pendingTarget?.opts.quote || pendingTarget?.opts.quoteUri
                      ? 'quote'
                      : 'other'
            }
            isRedraft={!!pendingTarget?.session.redraftOf}
            canMove={
              !!pendingTarget &&
              !pendingTarget.summary?.hasPoll &&
              canMoveTo(pendingTarget.opts)
            }
            before={{
              replyTo: pendingTarget?.summary?.replyTo,
              quoteUri: pendingTarget?.summary?.quoteUri,
            }}
            after={{
              replyTo: pendingTarget?.opts.replyTo,
              quote: pendingTarget?.opts.quote,
              quoteUri: pendingTarget?.opts.quoteUri,
            }}
            preview={pendingTarget?.summary?.preview}
            canSaveDraft={!!pendingTarget?.summary?.canSaveDraft}
            hasPoll={!!pendingTarget?.summary?.hasPoll}
            onClose={() => setPendingTarget(undefined)}
            onMove={() => {
              if (!pendingTarget) return
              const {opts, session} = pendingTarget
              /*
               * Replying keeps the post's quote; quoting replaces it. Either
               * way, a reply it had goes.
               */
              const keepQuote = !opts.quote && !opts.quoteUri
              setState(previous =>
                previous === session
                  ? {
                      ...previous,
                      replyTo: opts.replyTo,
                      ...(keepQuote
                        ? {}
                        : {quote: opts.quote, quoteUri: opts.quoteUri}),
                      // A redraft still replaces its original once posted
                      onPost: previous.redraftOf
                        ? chainOnPost(previous.onPost, opts.onPost)
                        : opts.onPost,
                      onPostSuccess: opts.onPostSuccess,
                      logContext: opts.logContext,
                      target: {
                        replyTo: opts.replyTo,
                        quote: opts.quote,
                        quoteUri: opts.quoteUri,
                        keepQuote,
                      },
                      isMinimized: false,
                    }
                  : previous,
              )
            }}
            onSaveAndStartNew={() => {
              if (!pendingTarget) return
              const {opts} = pendingTarget
              void composerHandle.current?.saveDraft().then(saved => {
                if (saved) {
                  startFresh(opts)
                } else {
                  Toast.show(l`Couldn’t save your post as a draft`, {
                    type: 'error',
                  })
                }
              })
            }}
            onDiscardAndStartNew={() => {
              if (pendingTarget) startFresh(pendingTarget.opts)
            }}
          />
        </controlsContext.Provider>
      </handleContext.Provider>
    </stateContext.Provider>
  )
}

function chainOnPost(
  first: ComposerOpts['onPost'],
  second: ComposerOpts['onPost'],
): ComposerOpts['onPost'] {
  return (postUri, data) => {
    first?.(postUri, data)
    second?.(postUri, data)
  }
}

/**
 * Whether opening the composer with `opts` adds something to it, rather than
 * just opening it.
 */
function bringsContent(opts: ComposerOpts) {
  return Boolean(
    opts.replyTo ||
    opts.quote ||
    opts.quoteUri ||
    opts.mention ||
    opts.text ||
    opts.topic ||
    opts.tags?.length ||
    opts.imageUris?.length ||
    opts.videoUri ||
    opts.editPost,
  )
}

/**
 * Whether `opts` only reply to or quote what the minimized composition
 * already does, so reopening it is all that's needed.
 */
function isSameTarget(
  opts: ComposerOpts,
  summary: ReturnType<ComposerHandle['getSummary']> | undefined,
) {
  if (!summary || !canMoveTo(opts)) return false
  const quoteUri = opts.quote?.uri ?? opts.quoteUri
  if (opts.replyTo) {
    return opts.replyTo.uri === summary.replyToUri && !quoteUri
  }
  return !!quoteUri && quoteUri === summary.quoteUri
}

/**
 * Whether a minimized composition can move to what `opts` reply to or quote:
 * they bring nothing else that it would have to take in.
 */
function canMoveTo(opts: ComposerOpts) {
  return Boolean(
    (opts.replyTo || opts.quote || opts.quoteUri) &&
    !opts.mention &&
    !opts.text &&
    !opts.topic &&
    !opts.tags?.length &&
    !opts.imageUris?.length &&
    !opts.videoUri &&
    !opts.editPost,
  )
}

/**
 * For the composer: lets the shell ask about its composition while it's
 * minimized. Register `null` on unmount.
 */
export function useRegisterComposerHandle() {
  return useContext(handleContext)
}

export function useComposerState() {
  return useContext(stateContext)
}

export function useComposerControls() {
  const {closeComposer, minimizeComposer, restoreComposer} =
    useContext(controlsContext)
  return useMemo(
    () => ({closeComposer, minimizeComposer, restoreComposer}),
    [closeComposer, minimizeComposer, restoreComposer],
  )
}

/**
 * DO NOT USE DIRECTLY. The deprecation notice as a warning only, it's not
 * actually deprecated.
 *
 * @deprecated use `#/lib/hooks/useOpenComposer` instead
 */
export function useOpenComposer() {
  const {openComposer} = useContext(controlsContext)
  return useMemo(() => ({openComposer}), [openComposer])
}
