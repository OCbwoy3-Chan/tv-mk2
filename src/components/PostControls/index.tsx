import {memo, useMemo, useRef, useState} from 'react'
import {type StyleProp, View, type ViewStyle} from 'react-native'
import {type RichText as RichTextAPI} from '@bsky/sdk/richtext'
import {plural} from '@lingui/core/macro'
import {useLingui} from '@lingui/react/macro'

import {CountWheel} from '#/lib/custom-animations/CountWheel'
import {AnimatedLikeIcon} from '#/lib/custom-animations/LikeIcon'
import {useOpenComposer} from '#/lib/hooks/useOpenComposer'
import {
  shouldShowCountsMetricLabelOnly,
  shouldShowCountsMetricRow,
} from '#/lib/metrics-display'
import {userStyle} from '#/lib/userstyles'
import {type Shadow} from '#/state/cache/types'
import {useAutoLikeOnRepost} from '#/state/preferences/auto-like-on-repost'
import {
  useLikesMetricsDisplay,
  useQuotesMetricsDisplay,
  useReplyMetricsDisplay,
  useRepostsMetricsDisplay,
} from '#/state/preferences/metrics-display-preference'
import {
  usePostLikeMutationQueue,
  usePostRepostMutationQueue,
} from '#/state/queries/post'
import {
  threadgateRecordToAllowUISetting,
  threadgateViewToAllowUISetting,
} from '#/state/queries/threadgate/util'
import {useRequireAuth, useSession} from '#/state/session'
import {
  ProgressGuideAction,
  useProgressGuideControls,
} from '#/state/shell/progress-guide'
import {type ThreadItemPostNumbering} from '#/screens/PostThread/components/ThreadItemPostNumber'
import {atoms as a, useBreakpoints, useTheme} from '#/alf'
import {EphemeralAccountSwitcherFromScope} from '#/components/EphemeralAccountSwitcher'
import {useEphemeralAccountError} from '#/components/hooks/useEphemeralAccountError'
import {useEphemeralPostToggle} from '#/components/hooks/useEphemeralPostToggle'
import {MuffinIcon} from '#/components/icons/Muffin'
import {useFormatPostStatCount} from '#/components/PostControls/util'
import * as Skele from '#/components/Skeleton'
import * as Toast from '#/components/Toast'
import {useAnalytics} from '#/analytics'
import {useDeltasPreferences} from '#/deltas/preferences'
import {ReactionBar} from '#/features/bluemoji/reactions/ReactionBar'
import {useFeedItemFeedback} from '#/features/feedFeedback'
import {TileInstallButton} from '#/features/tiles/components/TileInstallButton'
import {type app} from '#/lexicons'
import {useRunWithEphemeralAgent} from '../hooks/useRunWithEphemeralAgent'
import {BookmarkButton} from './BookmarkButton'
import {MetricCountLabel} from './MetricCountLabel'
import {
  PostControlButton,
  PostControlButtonIcon,
  PostControlButtonText,
} from './PostControlButton'
import {PostMenuButton} from './PostMenu'
import {useReplyIcon} from './ReplyIcon'
import {RepostButton} from './RepostButton'
import {ShareMenuButton} from './ShareMenu'
import {useAutoLikeAfterRepost} from './useAutoLikeAfterRepost'

function PostControlsInner({
  big,
  post,
  record,
  richText,
  style,
  onPressReply,
  onPostReply,
  logContext,
  threadgateRecord,
  postNumbering,
  onShowLess,
  variant,
  forceGoogleTranslate = false,
  hideMenu = false,
  leading,
}: {
  big?: boolean
  post: Shadow<app.bsky.feed.defs.PostView>
  record: app.bsky.feed.post.Main
  richText: RichTextAPI
  style?: StyleProp<ViewStyle>
  onPressReply: () => void
  onPostReply?: (postUri: string | undefined) => void
  logContext: 'FeedItem' | 'PostThreadItem' | 'Post' | 'ImmersiveVideo'
  threadgateRecord?: app.bsky.feed.threadgate.Main
  /** Where the post sits in its author's thread, for sharing it as an image. */
  postNumbering?: ThreadItemPostNumbering
  onShowLess?: (interaction: app.bsky.feed.defs.Interaction) => void
  variant?: 'compact' | 'normal' | 'large'
  forceGoogleTranslate?: boolean
  /** Leaves out the "…" menu, for bars with room for only the essentials. */
  hideMenu?: boolean
  /**
   * A control before reply, spaced like the reply, repost and like buttons,
   * e.g. the reader bar's post number.
   */
  leading?: React.ReactNode
}): React.ReactNode {
  const ax = useAnalytics()
  const t = useTheme()
  const {t: l} = useLingui()
  const {muffin} = useDeltasPreferences()
  const {openComposer} = useOpenComposer()
  const feedItem = useFeedItemFeedback()
  const {feedDescriptor} = feedItem
  const {accounts, currentAccount} = useSession()
  const runWithEphemeralAgent = useRunWithEphemeralAgent()
  const showEphemeralError = useEphemeralAccountError()
  const [queueLike, queueUnlike] = usePostLikeMutationQueue(
    post,
    feedItem.item?.via,
    feedDescriptor,
    logContext,
  )
  const [queueRepost, queueUnrepost] = usePostRepostMutationQueue(
    post,
    feedItem.item?.via,
    feedDescriptor,
    logContext,
  )
  const requireAuth = useRequireAuth()
  const {captureAction} = useProgressGuideControls()
  const isBlocked = Boolean(
    post.author.viewer?.blocking ||
    post.author.viewer?.blockedBy ||
    post.author.viewer?.blockingByList,
  )
  const replyDisabled = post.viewer?.replyDisabled
  const isReplyGatedPost = useMemo(() => {
    const settings = threadgateRecord
      ? threadgateRecordToAllowUISetting(threadgateRecord)
      : threadgateViewToAllowUISetting(post.threadgate)
    return !(settings.length === 1 && settings[0].type === 'everybody')
  }, [threadgateRecord, post.threadgate])
  const {gtPhone} = useBreakpoints()
  const likesMetricsDisplay = useLikesMetricsDisplay()
  const repostsMetricsDisplay = useRepostsMetricsDisplay()
  const replyMetricsDisplay = useReplyMetricsDisplay()
  const quotesMetricsDisplay = useQuotesMetricsDisplay()
  const formatPostStatCount = useFormatPostStatCount(likesMetricsDisplay)
  const ReplyIcon = useReplyIcon(post.replyCount ?? 0, isReplyGatedPost)

  const [hasLikeIconBeenToggled, setHasLikeIconBeenToggled] = useState(false)

  const autoLikeOnRepost = useAutoLikeOnRepost()
  const autoLikeAfterRepost = useAutoLikeAfterRepost({
    post,
    queueLike,
    onLike: () => setHasLikeIconBeenToggled(true),
  })

  const onPressToggleLike = async () => {
    if (isBlocked) {
      Toast.show(l`Cannot interact with a blocked user`, {
        type: 'warning',
      })
      return
    }

    const existingLike = post.viewer?.like
    try {
      setHasLikeIconBeenToggled(true)
      if (!existingLike) {
        feedItem.send('app.bsky.feed.defs#interactionLike')
        captureAction(ProgressGuideAction.Like)
        await queueLike()
      } else {
        await queueUnlike()
      }
    } catch (err) {
      const e = err as Error
      if (e?.name !== 'AbortError') {
        throw e
      }
    }
  }

  const repostInFlight = useRef(false)

  const onRepost = async (bump = false) => {
    if (repostInFlight.current) return
    if (isBlocked) {
      Toast.show(l`Cannot interact with a blocked user`, {
        type: 'warning',
      })
      return
    }

    const existingRepost = post.viewer?.repost
    repostInFlight.current = true
    try {
      if (bump && post.viewer?.repost) {
        await queueUnrepost()
        await queueRepost()
        Toast.show(l`Repost bumped`)
      } else if (!existingRepost) {
        feedItem.send('app.bsky.feed.defs#interactionRepost')
        await queueRepost()
        await autoLikeAfterRepost()
      } else {
        await queueUnrepost()
      }
    } catch (err) {
      const e = err as Error
      if (e?.name !== 'AbortError') {
        if (bump) {
          Toast.show(l`Could not bump repost. Please try again.`, {
            type: 'error',
          })
        } else {
          throw e
        }
      }
    } finally {
      repostInFlight.current = false
    }
  }

  const onQuote = (openAccountSwitcher = false) => {
    if (isBlocked) {
      Toast.show(l`Cannot interact with a blocked user`, {
        type: 'warning',
      })
      return
    }

    feedItem.send('app.bsky.feed.defs#interactionQuote')
    ax.metric('post:clickQuotePost', {
      uri: post.uri,
      authorDid: post.author.did,
      logContext,
      feedDescriptor,
    })
    openComposer({
      quote: post,
      openAccountSwitcher,
      onPost: onPostReply,
      logContext: 'QuotePost',
    })
  }

  const onShare = () => {
    feedItem.send('app.bsky.feed.defs#interactionShare')
  }

  const onReplyAsAccount = (accountDid: string) => {
    setTimeout(() => {
      ax.metric('post:clickReply', {
        uri: post.uri,
        authorDid: post.author.did,
        logContext,
        feedDescriptor,
      })
      openComposer({
        activeAccountDid: accountDid,
        replyTo: {
          uri: post.uri,
          cid: post.cid,
          text: record.text || '',
          facets: record.facets,
          author: post.author,
          embed: post.embed,
          langs: record.langs,
        },
        onPost: onPostReply,
        logContext: 'PostReply',
      })
    }, 0)
  }

  const secondaryControlSpacingStyles = useSecondaryControlSpacingStyles({
    variant,
    big,
    gtPhone,
  })
  const hasAlternateAccounts = accounts.length > 1 && Boolean(currentAccount)
  const onSelectReplyAccount = async (account: (typeof accounts)[number]) => {
    try {
      if (isReplyGatedPost) {
        const allowed = await runWithEphemeralAgent(account, async agent => {
          const res = await agent.getPosts({uris: [post.uri]})
          const target = res.data.posts[0]
          return Boolean(target && !target.viewer?.replyDisabled)
        })
        if (!allowed) {
          Toast.show(l`This account cannot reply to this post`, {
            type: 'warning',
          })
          return
        }
      }
      onReplyAsAccount(account.did)
    } catch (error) {
      showEphemeralError(error, account, onSelectReplyAccount)
    }
  }

  const ephemeralPost = useEphemeralPostToggle({
    uri: post.uri,
    cid: post.cid,
    via: feedItem.item?.via,
    autoLikeOnRepost,
  })
  const onSelectLikeAccount = (account: (typeof accounts)[number]) =>
    ephemeralPost.toggle('like', account)
  const onSelectRepostAccount = (account: (typeof accounts)[number]) =>
    ephemeralPost.toggle('repost', account)
  const onSelectBookmarkAccount = (account: (typeof accounts)[number]) =>
    ephemeralPost.toggle('bookmark', account)

  const renderReplyButton = (onLongPress?: () => void) => (
    <PostControlButton
      testID="replyBtn"
      onPress={
        !replyDisabled
          ? () =>
              requireAuth(() => {
                ax.metric('post:clickReply', {
                  uri: post.uri,
                  authorDid: post.author.did,
                  logContext,
                  feedDescriptor,
                })
                onPressReply()
              })
          : undefined
      }
      onLongPress={onLongPress}
      label={l({
        message: `Reply (${plural(post.replyCount || 0, {
          one: '# reply',
          other: '# replies',
        })})`,
        comment:
          'Accessibility label for the reply button, verb form followed by number of replies and noun form',
      })}
      big={big}>
      <PostControlButtonIcon icon={ReplyIcon} />
      <MetricCountLabel
        display={replyMetricsDisplay}
        count={post.replyCount ?? 0}
        labelOnly={plural(post.replyCount ?? 0, {
          one: 'reply',
          other: 'replies',
        })}
      />
    </PostControlButton>
  )

  const renderRepostButton = (onLongPress?: () => void) => (
    <RepostButton
      isReposted={!!post.viewer?.repost}
      repostCount={
        (shouldShowCountsMetricRow(repostsMetricsDisplay)
          ? (post.repostCount ?? 0)
          : 0) +
        (shouldShowCountsMetricRow(quotesMetricsDisplay)
          ? (post.quoteCount ?? 0)
          : 0)
      }
      metricsDisplay={
        (post.repostCount ?? 0) > 0
          ? repostsMetricsDisplay
          : quotesMetricsDisplay
      }
      onRepost={() => void onRepost()}
      onBumpRepost={() => void onRepost(true)}
      onQuote={onQuote}
      onLongPress={onLongPress}
      big={big}
      embeddingDisabled={Boolean(post.viewer?.embeddingDisabled)}
    />
  )

  const renderLikeButton = (onLongPress?: () => void) => (
    <PostControlButton
      testID="likeBtn"
      big={big}
      active={Boolean(post.viewer?.like)}
      activeColor={t.palette.pink}
      onPress={() => requireAuth(() => onPressToggleLike())}
      onLongPress={onLongPress}
      label={
        post.viewer?.like
          ? l({
              message: `Unlike (${plural(post.likeCount || 0, {
                one: '# like',
                other: '# likes',
              })})`,
              comment:
                'Accessibility label for the like button when the post has been liked, verb followed by number of likes and noun',
            })
          : l({
              message: `Like (${plural(post.likeCount || 0, {
                one: '# like',
                other: '# likes',
              })})`,
              comment:
                'Accessibility label for the like button when the post has not been liked, verb form followed by number of likes and noun form',
            })
      }>
      <AnimatedLikeIcon
        isLiked={Boolean(post.viewer?.like)}
        big={big}
        hasBeenToggled={hasLikeIconBeenToggled}
      />
      {shouldShowCountsMetricRow(likesMetricsDisplay) ? (
        shouldShowCountsMetricLabelOnly(
          likesMetricsDisplay,
          post.likeCount ?? 0,
        ) ? (
          <MetricCountLabel
            display={likesMetricsDisplay}
            count={post.likeCount ?? 0}
            testID="likeCount"
            labelOnly={plural(post.likeCount ?? 0, {
              one: 'like',
              other: 'likes',
            })}
          />
        ) : (
          <CountWheel
            count={post.likeCount ?? 0}
            isToggled={Boolean(post.viewer?.like)}
            hasBeenToggled={hasLikeIconBeenToggled}
            renderCount={({count}) => (
              <PostControlButtonText testID="likeCount">
                {formatPostStatCount(count)}
              </PostControlButtonText>
            )}
          />
        )
      ) : null}
    </PostControlButton>
  )

  return (
    <>
      <View
        style={[
          userStyle('wsky-post__actions'),
          a.flex_row,
          a.justify_between,
          a.align_center,
          !big && a.pt_2xs,
          a.gap_md,
          style,
        ]}>
        {/*
         * The reaction bar sits after the equal action slots to avoid
         * squeezing the reply, repost and like buttons.
         */}
        <View
          style={[
            a.flex_row,
            a.flex_1,
            a.align_center,
            {maxWidth: leading ? 500 : 420},
          ]}>
          {leading && <View style={[a.flex_1, a.align_start]}>{leading}</View>}
          <View
            style={[
              a.flex_1,
              a.align_start,
              !leading && {marginLeft: big ? -2 : -6},
              replyDisabled ? {opacity: 0.6} : undefined,
            ]}>
            {hasAlternateAccounts && currentAccount ? (
              <EphemeralAccountSwitcherFromScope
                selectedDid={currentAccount.did}
                title={l`Reply as`}
                triggerBehavior="longPress"
                onSelectAccount={account => {
                  void onSelectReplyAccount(account)
                }}
                renderTrigger={({triggerProps}) =>
                  renderReplyButton(triggerProps.onLongPress)
                }
              />
            ) : (
              renderReplyButton()
            )}
          </View>
          <View style={[a.flex_1, a.align_start]}>
            {hasAlternateAccounts && currentAccount ? (
              <EphemeralAccountSwitcherFromScope
                selectedDid={currentAccount.did}
                title={l`Repost as`}
                triggerBehavior="longPress"
                onSelectAccount={account => {
                  void onSelectRepostAccount(account)
                }}
                renderTrigger={({triggerProps}) =>
                  renderRepostButton(triggerProps.onLongPress)
                }
              />
            ) : (
              renderRepostButton()
            )}
          </View>
          <View style={[a.flex_1, a.align_start]}>
            {hasAlternateAccounts && currentAccount ? (
              <EphemeralAccountSwitcherFromScope
                selectedDid={currentAccount.did}
                title={l`Like as`}
                triggerBehavior="longPress"
                onSelectAccount={account => {
                  void onSelectLikeAccount(account)
                }}
                renderTrigger={({triggerProps}) =>
                  renderLikeButton(triggerProps.onLongPress)
                }
              />
            ) : (
              renderLikeButton()
            )}
          </View>
          <ReactionBar
            post={post}
            big={big}
            hitSlop={{left: a.gap_xs.gap, right: a.gap_xs.gap}}
          />
        </View>
        <View
          style={[a.flex_row, a.justify_end, secondaryControlSpacingStyles]}>
          {hasAlternateAccounts && currentAccount ? (
            <EphemeralAccountSwitcherFromScope
              selectedDid={currentAccount.did}
              title={l`Save as`}
              triggerBehavior="longPress"
              onSelectAccount={account => {
                void onSelectBookmarkAccount(account)
              }}
              renderTrigger={({triggerProps}) => (
                <BookmarkButton
                  post={post}
                  big={big}
                  logContext={logContext}
                  onLongPress={triggerProps.onLongPress}
                  hitSlop={{
                    right: secondaryControlSpacingStyles.gap / 2,
                  }}
                />
              )}
            />
          ) : (
            <BookmarkButton
              post={post}
              big={big}
              logContext={logContext}
              hitSlop={{
                right: secondaryControlSpacingStyles.gap / 2,
              }}
            />
          )}
          {muffin && (
            <PostControlButton
              testID="postMuffinBtn"
              big={big}
              label={l`Muffin`}
              onPress={() => Toast.show(l`Muffin!`)}
              hitSlop={{
                left: secondaryControlSpacingStyles.gap / 2,
                right: secondaryControlSpacingStyles.gap / 2,
              }}>
              <PostControlButtonIcon icon={MuffinIcon} />
            </PostControlButton>
          )}
          {/* EUROSKY: a post that carries a tile can install it; renders nothing otherwise. */}
          <TileInstallButton
            post={post}
            big={big}
            hitSlop={{
              right: secondaryControlSpacingStyles.gap / 2,
            }}
          />
          <ShareMenuButton
            testID="postShareBtn"
            post={post}
            big={big}
            record={record}
            richText={richText}
            timestamp={post.indexedAt}
            threadgateRecord={threadgateRecord}
            postNumbering={postNumbering}
            onShare={onShare}
            hitSlop={{
              left: secondaryControlSpacingStyles.gap / 2,
              right: secondaryControlSpacingStyles.gap / 2,
            }}
            logContext={logContext}
          />
          {!hideMenu && (
            <PostMenuButton
              testID="postDropdownBtn"
              post={post}
              big={big}
              record={record}
              richText={richText}
              timestamp={post.indexedAt}
              threadgateRecord={threadgateRecord}
              onShowLess={onShowLess}
              hitSlop={{
                left: secondaryControlSpacingStyles.gap / 2,
              }}
              logContext={logContext}
              forceGoogleTranslate={forceGoogleTranslate}
            />
          )}
        </View>
      </View>
      {ephemeralPost.prompt}
    </>
  )
}

const PostControls = memo(PostControlsInner)
export {PostControls}

export function PostControlsSkeleton({
  big,
  style,
  variant,
}: {
  big?: boolean
  style?: StyleProp<ViewStyle>
  variant?: 'compact' | 'normal' | 'large'
}) {
  const {gtPhone} = useBreakpoints()

  const rowHeight = big ? 32 : 28
  const padding = 4
  const size = rowHeight - padding * 2

  const secondaryControlSpacingStyles = useSecondaryControlSpacingStyles({
    variant,
    big,
    gtPhone,
  })

  const itemStyles = {
    padding,
  }

  return (
    <Skele.Row
      style={[a.flex_row, a.justify_between, a.align_center, a.gap_md, style]}>
      <View style={[a.flex_row, a.flex_1, {maxWidth: 320}]}>
        <View
          style={[itemStyles, a.flex_1, a.align_start, {marginLeft: -padding}]}>
          <Skele.Pill blend size={size} />
        </View>

        <View style={[itemStyles, a.flex_1, a.align_start]}>
          <Skele.Pill blend size={size} />
        </View>

        <View style={[itemStyles, a.flex_1, a.align_start]}>
          <Skele.Pill blend size={size} />
        </View>
      </View>
      <View style={[a.flex_row, a.justify_end, secondaryControlSpacingStyles]}>
        <View style={itemStyles}>
          <Skele.Circle blend size={size} />
        </View>
        <View style={itemStyles}>
          <Skele.Circle blend size={size} />
        </View>
        <View style={itemStyles}>
          <Skele.Circle blend size={size} />
        </View>
      </View>
    </Skele.Row>
  )
}

function useSecondaryControlSpacingStyles({
  variant,
  big,
  gtPhone,
}: {
  variant?: 'compact' | 'normal' | 'large'
  big?: boolean
  gtPhone: boolean
}) {
  return useMemo(() => {
    let gap = 0 // default, we want `gap` to be defined on the resulting object
    if (variant !== 'compact') gap = a.gap_xs.gap
    if (big || gtPhone) gap = a.gap_sm.gap
    return {gap}
  }, [variant, big, gtPhone])
}
