import {memo, useMemo, useRef, useState} from 'react'
import {Text as RNText, View} from 'react-native'
import {AtUri} from '@atproto/syntax'
import {RichText as RichTextAPI} from '@bsky/sdk/richtext'
import {Plural, Trans, useLingui} from '@lingui/react/macro'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {useOpenComposer} from '#/lib/hooks/useOpenComposer'
import {
  type CountsMetricsDisplay,
  formatCountsMetricNumber,
  shouldShowCountsMetricLabelOnly,
  shouldShowThreadExpandedMetric,
} from '#/lib/metrics-display'
import {makeProfileLink} from '#/lib/routes/links'
import {getShapeRadius, getShapeStyle} from '#/lib/shapes'
import {getAuthorPrimaryName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {niceDate} from '#/lib/strings/time'
import {
  getShadowedPostRecord,
  POST_TOMBSTONE,
  type Shadow,
  usePostShadow,
} from '#/state/cache/post-shadow'
import {useProfileShadow} from '#/state/cache/profile-shadow'
import {useCompactPosts} from '#/state/preferences/compact-posts'
import {useEnableSquareAvatars} from '#/state/preferences/enable-square-avatars'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {useHideDisplayNames} from '#/state/preferences/hide-display-names'
import {useHideScaryFollowButtons} from '#/state/preferences/hide-scary-follow-buttons'
import {
  useLikesMetricsDisplay,
  useQuotesMetricsDisplay,
  useRepostsMetricsDisplay,
  useSavesMetricsDisplay,
} from '#/state/preferences/metrics-display-preference'
import {useShowViaClient} from '#/state/preferences/show-via-client'
import {type ThreadItem} from '#/state/queries/usePostThread/types'
import {useSession} from '#/state/session'
import {type OnPostSuccessData} from '#/state/shell/composer'
import {useMergedThreadgateHiddenReplies} from '#/state/threadgate-hidden-replies'
import {PreviewableUserAvatar} from '#/view/com/util/UserAvatar'
import {PostTopicCard} from '#/screens/PostThread/components/PostTopicCard'
import {PostViewCount} from '#/screens/PostThread/components/PostViewCount'
import {ThreadItemAnchorFollowButton} from '#/screens/PostThread/components/ThreadItemAnchorFollowButton'
import {
  LINEAR_AVI_WIDTH,
  OUTER_SPACE,
  READER_PART_PADDING,
  REPLY_LINE_WIDTH,
} from '#/screens/PostThread/const'
import {getReaderModeration} from '#/screens/PostThread/reader'
import {atoms as a, tokens, useTheme, web} from '#/alf'
import {Button} from '#/components/Button'
import {DebugFieldDisplay} from '#/components/DebugFieldDisplay'
import {CalendarClock_Stroke2_Corner0_Rounded as CalendarClockIcon} from '#/components/icons/Calendar'
import {Trash_Stroke2_Corner0_Rounded as TrashIcon} from '#/components/icons/Trash'
import {GalleryBleed} from '#/components/images/Gallery'
import {Link} from '#/components/Link'
import {ContentHider} from '#/components/moderation/ContentHider'
import {PostAlerts} from '#/components/moderation/PostAlerts'
import * as ReportDialogMetadataContext from '#/components/moderation/ReportDialog/ReportDialogMetadataContext'
import {type AppModerationCause} from '#/components/Pills'
import {EditedLabel} from '#/components/Post/Edited'
import {Embed, PostEmbedViewContext} from '#/components/Post/Embed'
import {KnownLikers} from '#/components/Post/KnownLikers'
import {PostTopic} from '#/components/Post/PostTopic'
import {TranslatedPost} from '#/components/Post/Translated'
import {useBridgedHtmlSegments} from '#/components/Post/useBridgedHtmlSegments'
import {PostControls, PostControlsSkeleton} from '#/components/PostControls'
import {PostTags} from '#/components/PostTags'
import {ProfileBadges} from '#/components/ProfileBadges'
import {ProfileHoverCard} from '#/components/ProfileHoverCard'
import * as Prompt from '#/components/Prompt'
import {PronounPill} from '#/components/PronounPill'
import {RichText} from '#/components/RichText'
import * as Skele from '#/components/Skeleton'
import * as Tooltip from '#/components/Tooltip'
import {Text} from '#/components/Typography'
import {WhoCanReply} from '#/components/WhoCanReply'
import {Features, useAnalytics} from '#/analytics'
import {useNameGradient, useNameStyle} from '#/deltas/feat/avatarDecorations'
import {useFeedItemFeedback} from '#/features/feedFeedback'
import {EuroskyMiniAppInvite} from '#/deltas/components/EuroskyMiniAppInvite'
import {useActorStatus} from '#/features/liveNow'
import {getTileRef} from '#/features/tiles/record'
import {PostPoll} from '#/features/pollblue/components/PostPoll'
import {pollPostParts} from '#/features/pollblue/parse'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'

export function ThreadItemAnchor({
  item,
  readerHeader = false,
  showViewCount = false,
  onPostSuccess,
  threadgateRecord,
}: {
  item: Extract<ThreadItem, {type: 'threadPost'}>
  /**
   * Set in reader view, where the post's body renders as the first part of
   * the reader thread: renders only the author header.
   */
  readerHeader?: boolean
  showViewCount?: boolean
  onPostSuccess?: (data: OnPostSuccessData) => void
  threadgateRecord?: app.bsky.feed.threadgate.Main
}) {
  const postShadow = usePostShadow(item.value.post)
  const threadRootUri = item.value.post.record.reply?.root?.uri || item.uri
  const isRoot = threadRootUri === item.uri

  if (postShadow === POST_TOMBSTONE) {
    return <ThreadItemAnchorDeleted isRoot={isRoot} />
  }

  return (
    <ReportDialogMetadataContext.Provider key={postShadow.uri}>
      <ThreadItemAnchorInner
        item={item}
        showViewCount={showViewCount}
        isRoot={isRoot}
        readerHeader={readerHeader}
        postShadow={postShadow}
        onPostSuccess={onPostSuccess}
        threadgateRecord={threadgateRecord}
      />
    </ReportDialogMetadataContext.Provider>
  )
}

function ThreadItemAnchorDeleted({isRoot}: {isRoot: boolean}) {
  const t = useTheme()

  return (
    <>
      <ThreadItemAnchorParentReplyLine isRoot={isRoot} />

      <View
        style={[
          {
            paddingHorizontal: OUTER_SPACE,
            paddingBottom: OUTER_SPACE,
          },
          isRoot && [a.pt_lg],
        ]}>
        <View
          style={[
            a.flex_row,
            a.align_center,
            a.py_md,
            a.rounded_sm,
            t.atoms.bg_contrast_25,
          ]}>
          <View
            style={[
              a.flex_row,
              a.align_center,
              a.justify_center,
              {
                width: LINEAR_AVI_WIDTH,
              },
            ]}>
            <TrashIcon style={[t.atoms.text_contrast_medium]} />
          </View>
          <Text
            style={[a.text_md, a.font_semi_bold, t.atoms.text_contrast_medium]}>
            <Trans>Post has been deleted</Trans>
          </Text>
        </View>
      </View>
    </>
  )
}

function ThreadItemAnchorParentReplyLine({
  isRoot,
  compactPosts = false,
}: {
  isRoot: boolean
  compactPosts?: boolean
}) {
  const t = useTheme()
  const avatarSize = compactPosts ? 34 : 42
  const sidePadding = compactPosts ? OUTER_SPACE - 2 : OUTER_SPACE

  return !isRoot ? (
    <View
      style={[
        a.flex_row,
        compactPosts ? a.pb_2xs : a.pb_xs,
        {
          paddingLeft: sidePadding,
          height: compactPosts ? a.pt_md.paddingTop : a.pt_lg.paddingTop,
        },
      ]}>
      <View style={{width: avatarSize}}>
        <View
          style={[
            {
              width: REPLY_LINE_WIDTH,
              marginLeft: 'auto',
              marginRight: 'auto',
              flexGrow: 1,
              backgroundColor: t.atoms.border_contrast_low.borderColor,
            },
          ]}
        />
      </View>
    </View>
  ) : null
}

const ThreadItemAnchorInner = memo(function ThreadItemAnchorInner({
  item,
  showViewCount,
  isRoot,
  readerHeader,
  postShadow,
  onPostSuccess,
  threadgateRecord,
}: {
  item: Extract<ThreadItem, {type: 'threadPost'}>
  showViewCount: boolean
  isRoot: boolean
  readerHeader: boolean
  postShadow: Shadow<app.bsky.feed.defs.PostView>
  onPostSuccess?: (data: OnPostSuccessData) => void
  threadgateRecord?: app.bsky.feed.threadgate.Main
}) {
  const t = useTheme()
  const [nameRowHeight, setNameRowHeight] = useState<number>()
  const ax = useAnalytics()
  const {t: l} = useLingui()
  const {openComposer} = useOpenComposer()
  const {currentAccount} = useSession()
  const feedItem = useFeedItemFeedback()
  const compactPosts = useCompactPosts()
  const isCompactPosts = !!compactPosts
  // The first Reader block already includes its own top padding.
  const authorGap = isCompactPosts ? tokens.space.sm : tokens.space.md
  const readerInset = readerHeader ? READER_PART_PADDING : 0
  const avatarSize = isCompactPosts ? 34 : 42
  const sidePadding = isCompactPosts ? OUTER_SPACE - 2 : OUTER_SPACE

  const post = postShadow
  const record = getShadowedPostRecord(postShadow, item.value.post.record)
  const postNumbering = item.value
  const moderation = item.moderation
  const authorShadow = useProfileShadow(post.author)
  const {isActive: live} = useActorStatus(post.author)
  const richText = useMemo(
    () =>
      new RichTextAPI({
        text: record.text,
        facets: record.facets,
      }),
    [record],
  )
  const htmlSegments = useBridgedHtmlSegments(record)

  const threadRootUri = record.reply?.root?.uri || post.uri
  const authorHref = makeProfileLink(post.author)
  const hideDisplayNames = useHideDisplayNames()
  const displayName = getAuthorPrimaryName(post.author, {
    hideDisplayNames,
    moderation: moderation.ui('displayName'),
  })
  const decorated = !hideDisplayNames && !moderation.ui('displayName').blur
  const nameGradient = useNameGradient(post.author.did)
  const nameStyle = useNameStyle(post.author.did)
  const isAllLowercaseDisplayName =
    displayName === displayName.toLowerCase() && /[a-z]/.test(displayName)
  const topic =
    record.topic && ax.features.enabled(Features.TopicsEnable)
      ? record.topic.value
      : undefined
  const isThreadAuthor = getThreadAuthor(post, record) === currentAccount?.did

  const likesMetricsDisplay = useLikesMetricsDisplay()
  const repostsMetricsDisplay = useRepostsMetricsDisplay()
  const quotesMetricsDisplay = useQuotesMetricsDisplay()
  const savesMetricsDisplay = useSavesMetricsDisplay()
  const showExpandedMetrics =
    shouldShowThreadExpandedMetric(repostsMetricsDisplay, post.repostCount) ||
    shouldShowThreadExpandedMetric(likesMetricsDisplay, post.likeCount) ||
    shouldShowThreadExpandedMetric(quotesMetricsDisplay, post.quoteCount) ||
    shouldShowThreadExpandedMetric(savesMetricsDisplay, post.bookmarkCount)

  const likesHref = useMemo(() => {
    const urip = new AtUri(post.uri)
    return makeProfileLink(post.author, 'post', urip.rkey, 'liked-by')
  }, [post.uri, post.author])
  const repostsHref = useMemo(() => {
    const urip = new AtUri(post.uri)
    return makeProfileLink(post.author, 'post', urip.rkey, 'reposted-by')
  }, [post.uri, post.author])
  const quotesHref = useMemo(() => {
    const urip = new AtUri(post.uri)
    return makeProfileLink(post.author, 'post', urip.rkey, 'quotes')
  }, [post.uri, post.author])

  const threadgateHiddenReplies = useMergedThreadgateHiddenReplies({
    threadgateRecord,
  })
  const additionalPostAlerts: AppModerationCause[] = useMemo(() => {
    const isPostHiddenByThreadgate = threadgateHiddenReplies.has(post.uri)
    const isControlledByViewer =
      new AtUri(threadRootUri).host === currentAccount?.did
    return isControlledByViewer && isPostHiddenByThreadgate
      ? [
          {
            type: 'reply-hidden',
            source: {type: 'user', did: currentAccount?.did},
            priority: 6,
          },
        ]
      : []
  }, [post, currentAccount?.did, threadgateHiddenReplies, threadRootUri])
  const onlyFollowersCanReply = !!threadgateRecord?.allow?.find(
    rule => rule.$type === 'app.bsky.feed.threadgate#followerRule',
  )
  const hideScaryFollowButtons = useHideScaryFollowButtons()
  const showFollowButton =
    currentAccount?.did !== post.author.did &&
    !onlyFollowersCanReply &&
    !hideScaryFollowButtons

  const onPressReply = useNonReactiveCallback(() => {
    openComposer({
      replyTo: {
        uri: post.uri,
        cid: post.cid,
        text: record.text,
        facets: record.facets,
        author: post.author,
        embed: post.embed,
        moderation,
        langs: record.langs,
      },
      onPostSuccess: onPostSuccess,
      logContext: 'PostReply',
    })

    feedItem.send('app.bsky.feed.defs#interactionReply')
  })

  const onOpenAuthor = () => {
    ax.metric('post:clickthroughAuthor', {
      uri: post.uri,
      authorDid: post.author.did,
      logContext: 'PostThreadItem',
      feedDescriptor: feedItem.feedDescriptor,
    })
    feedItem.send('app.bsky.feed.defs#clickthroughAuthor')
  }

  const onOpenEmbed = () => {
    ax.metric('post:clickthroughEmbed', {
      uri: post.uri,
      authorDid: post.author.did,
      logContext: 'PostThreadItem',
      feedDescriptor: feedItem.feedDescriptor,
    })
    feedItem.send('app.bsky.feed.defs#clickthroughEmbed')
  }

  return (
    <View
      {...{
        // In reader view, the post's body is the keyboard stop instead
        dataSet: readerHeader
          ? undefined
          : {
              keyboardNavigationPost: post.uri,
              keyboardNavigationHref: makeProfileLink(
                post.author,
                'post',
                new AtUri(post.uri).rkey,
              ),
              keyboardNavigationClickable: 'false',
            },
      }}>
      <ThreadItemAnchorParentReplyLine
        isRoot={isRoot}
        compactPosts={isCompactPosts}
      />
      <GalleryBleed>
        <View
          testID={`postThreadItem-by-${post.author.handle}`}
          style={[
            {
              paddingHorizontal: sidePadding,
            },
            isRoot && [isCompactPosts ? a.pt_md : a.pt_lg],
          ]}>
          <View
            style={[
              a.flex_row,
              hideDisplayNames ? a.align_center : a.align_start,
              isCompactPosts ? a.gap_sm : a.gap_md,
              {
                paddingBottom:
                  topic && !readerHeader
                    ? tokens.space.sm
                    : authorGap - readerInset,
              },
            ]}>
            <View collapsable={false}>
              <PreviewableUserAvatar
                size={avatarSize}
                profile={post.author}
                moderation={moderation.ui('avatar')}
                type={post.author.associated?.labeler ? 'labeler' : 'user'}
                live={live}
                onBeforePress={onOpenAuthor}
              />
            </View>
            <Link
              to={authorHref}
              style={[
                a.flex_1,
                isCompactPosts &&
                  !hideDisplayNames && {
                    marginTop: isAllLowercaseDisplayName ? -4 : -3,
                  },
              ]}
              label={displayName}
              onPress={onOpenAuthor}>
              <View
                style={[
                  a.flex_1,
                  a.align_start,
                  hideDisplayNames && a.justify_center,
                ]}>
                <ProfileHoverCard
                  did={post.author.did}
                  align="start"
                  style={[a.w_full]}>
                  <View
                    style={[
                      a.flex_row,
                      a.flex_wrap,
                      a.align_center,
                      a.overflow_hidden,
                      {maxHeight: nameRowHeight},
                    ]}>
                    <Text
                      onLayout={event => {
                        const {height} = event.nativeEvent.layout
                        if (height > 0) setNameRowHeight(height)
                      }}
                      emoji
                      gradient={decorated ? nameGradient : undefined}
                      style={[
                        a.flex_shrink_0,
                        {maxWidth: '100%'},
                        isCompactPosts ? a.text_md : a.text_lg,
                        a.font_semi_bold,
                        a.leading_snug,
                        decorated && nameStyle,
                      ]}
                      numberOfLines={1}>
                      {displayName}
                    </Text>

                    <ProfileBadges
                      profile={authorShadow}
                      size="md"
                      interactive
                      style={[a.pl_xs, isCompactPosts && {marginTop: 1}]}
                    />
                    {post.author.pronouns && (
                      <View style={[a.pl_xs, a.flex_shrink_0]}>
                        <PronounPill pronouns={post.author.pronouns} />
                      </View>
                    )}
                  </View>
                  {!hideDisplayNames && (
                    <Text
                      style={[
                        isCompactPosts ? a.text_sm : a.text_md,
                        a.leading_snug,
                        t.atoms.text_contrast_medium,
                      ]}
                      numberOfLines={1}>
                      {sanitizeHandle(post.author.handle, '@')}
                    </Text>
                  )}
                </ProfileHoverCard>
              </View>
            </Link>
            <View collapsable={false} style={[a.self_start]}>
              <ThreadItemAnchorFollowButton
                did={post.author.did}
                enabled={showFollowButton}
              />
            </View>
          </View>
          {readerHeader ? (
            <PostAlerts
              modui={getReaderModeration(
                moderation.ui('contentView'),
                'author',
              )}
              view="compact"
              style={isCompactPosts ? [a.pt_xs, a.pb_2xs] : [a.pt_2xs, a.pb_xs]}
            />
          ) : (
            <View style={[isCompactPosts ? a.pb_2xs : a.pb_sm]}>
              <ContentHider
                modui={moderation.ui('contentView')}
                ignoreMute
                childContainerStyle={[isCompactPosts ? a.pt_2xs : a.pt_sm]}>
                {topic && <PostTopic value={topic} />}
                <PostAlerts
                  post={post}
                  modui={moderation.ui('contentView')}
                  view="expanded"
                  includeMute
                  style={[isCompactPosts ? a.pb_2xs : a.pb_sm]}
                  additionalCauses={additionalPostAlerts}
                />
                {htmlSegments?.length || richText?.text ? (
                  <RichText
                    enableToneIndicators
                    enableEmojiDetails
                    enableTags
                    selectable
                    value={richText}
                    htmlSegments={htmlSegments}
                    pollParts={pollPostParts(post.record)}
                    style={[a.flex_1, isCompactPosts ? a.text_md : a.text_lg]}
                    authorHandle={post.author.handle}
                    shouldProxyLinks={true}
                  />
                ) : null}
                <PostPoll post={post} />
                <TranslatedPost
                  post={post}
                  postTextStyle={[isCompactPosts ? a.text_md : a.text_lg]}
                />
                {post.embed && (
                  <View
                    style={[
                      richText?.text
                        ? isCompactPosts
                          ? a.py_2xs
                          : a.py_xs
                        : [],
                    ]}>
                    <Embed
                      embed={post.embed}
                      moderation={moderation}
                      viewContext={PostEmbedViewContext.ThreadHighlighted}
                      onOpen={onOpenEmbed}
                      post={post}
                      feedDescriptor={feedItem.feedDescriptor}
                    />
                  </View>
                )}
                {post.embed && getTileRef(post) && (
                  <EuroskyMiniAppInvite style={[a.mt_md, a.mb_sm]} />
                )}
                <PostTags post={post} style={[a.pb_0]} />
              </ContentHider>
              {topic && <PostTopicCard topic={topic} />}
              <>
                <ExpandedPostDetails
                  post={item.value.post}
                  editedAt={post.editedAt}
                  isThreadAuthor={isThreadAuthor}
                  showViewCount={showViewCount}
                />
                {showExpandedMetrics ? (
                  // Show this section unless we're *sure* it has no engagement.
                  <View
                    style={[
                      a.flex_row,
                      a.flex_wrap,
                      a.align_center,
                      {
                        rowGap: a.gap_sm.gap,
                        columnGap: a.gap_lg.gap,
                      },
                      a.border_t,
                      a.mt_md,
                      a.py_sm,
                      t.atoms.border_contrast_low,
                    ]}>
                    {shouldShowThreadExpandedMetric(
                      repostsMetricsDisplay,
                      post.repostCount,
                    ) ? (
                      <Link to={repostsHref} label={l`Reposts of this post`}>
                        <ThreadExpandedMetricText
                          testID="repostCount-expanded"
                          display={repostsMetricsDisplay}
                          count={post.repostCount!}
                          one="repost"
                          other="reposts"
                        />
                      </Link>
                    ) : null}
                    {shouldShowThreadExpandedMetric(
                      quotesMetricsDisplay,
                      post.quoteCount,
                    ) ? (
                      <Link to={quotesHref} label={l`Quotes of this post`}>
                        <ThreadExpandedMetricText
                          testID="quoteCount-expanded"
                          display={quotesMetricsDisplay}
                          count={post.quoteCount!}
                          one="quote"
                          other="quotes"
                        />
                      </Link>
                    ) : null}
                    {shouldShowThreadExpandedMetric(
                      likesMetricsDisplay,
                      post.likeCount,
                    ) ? (
                      <Link to={likesHref} label={l`Likes on this post`}>
                        <ThreadExpandedMetricText
                          testID="likeCount-expanded"
                          display={likesMetricsDisplay}
                          count={post.likeCount!}
                          one="like"
                          other="likes"
                        />
                      </Link>
                    ) : null}
                    {shouldShowThreadExpandedMetric(
                      savesMetricsDisplay,
                      post.bookmarkCount,
                    ) ? (
                      <ThreadExpandedMetricText
                        testID="bookmarkCount-expanded"
                        display={savesMetricsDisplay}
                        count={post.bookmarkCount!}
                        one="save"
                        other="saves"
                      />
                    ) : null}
                  </View>
                ) : null}
                <KnownLikers
                  post={post}
                  feature={Features.PostThreadKnownLikersEnable}
                  outerStyle={[a.pt_xs, a.pb_sm]}
                />
                <View
                  style={[
                    !showExpandedMetrics && a.pt_sm,
                    a.pb_2xs,
                    !isCompactPosts && {
                      marginLeft: -5,
                    },
                  ]}>
                  <PostControls
                    big={!isCompactPosts}
                    variant={isCompactPosts ? 'compact' : undefined}
                    post={postShadow}
                    record={record}
                    richText={richText}
                    onPressReply={onPressReply}
                    logContext="PostThreadItem"
                    threadgateRecord={threadgateRecord}
                    postNumbering={postNumbering}
                  />
                </View>
              </>
              <DebugFieldDisplay subject={post} />
            </View>
          )}
        </View>
      </GalleryBleed>
    </View>
  )
})

function ExpandedPostDetails({
  post,
  editedAt,
  isThreadAuthor,
  showViewCount,
}: {
  post: Extract<ThreadItem, {type: 'threadPost'}>['value']['post']
  editedAt: string | undefined
  isThreadAuthor: boolean
  showViewCount: boolean
}) {
  const t = useTheme()
  const {i18n} = useLingui()
  const showViaClient = useShowViaClient()
  const isRootPost = !('reply' in post.record)
  const via = (post.record as {via?: string}).via

  const [widths, setWidths] = useState({
    available: 0,
    date: 0,
    meta: 0,
    reply: 0,
    via: 0,
  })
  const hasMeta = widths.meta > 0
  const wrapMeta =
    hasMeta &&
    widths.available > 0 &&
    widths.date + a.gap_md.gap + widths.meta + widths.reply > widths.available

  const wrapReply =
    widths.reply > 0 &&
    widths.available > 0 &&
    widths.date + widths.reply > widths.available

  /*
   * The via client is left out of the date's measured width and is capped
   * to whatever room the reply setting and post meta leave, so a long
   * client name gets cut off rather than wrapping them onto a new line.
   * Native layout snaps sizes to the pixel grid, so onLayout can report a
   * fraction less than a sibling really takes; the spare point keeps that
   * from wrapping the reply setting anyway. The via text gets its own cap
   * too, rather than relying on flex shrinking alone.
   */
  const sameLineWidth = wrapReply
    ? 0
    : widths.reply + (hasMeta && !wrapMeta ? a.gap_md.gap + widths.meta : 0)
  const dateRowWidth =
    widths.available > 0
      ? Math.floor(widths.available - sameLineWidth) - 1
      : undefined
  const viaMaxWidth =
    dateRowWidth !== undefined && widths.date > 0
      ? Math.max(0, dateRowWidth - widths.date)
      : undefined
  const viaTruncated =
    !!via &&
    (via.length > VIA_MAX_LENGTH ||
      (viaMaxWidth !== undefined && widths.via > viaMaxWidth))

  /*
   * Only at very large font sizes, where the views and edited labels don't fit
   * side by side even on their own line.
   */
  const wrapMetaItems = widths.available > 0 && widths.meta > widths.available

  function measure(part: keyof typeof widths, width: number) {
    setWidths(prev => (prev[part] === width ? prev : {...prev, [part]: width}))
  }

  const metaRowRef = useRef<React.ComponentRef<typeof View>>(null)
  const editedRef = useRef<React.ComponentRef<typeof View>>(null)

  /*
   * The row's own width is capped at its parent's, so with an edited label the
   * natural width comes from that label's right edge, which isn't. It's read
   * from the row's onLayout because on web that only fires on size changes,
   * and the label can move without resizing. Once the label has wrapped to a
   * second line, keep the last value: the row wraps only while that is wider
   * than the available space, and unwraps (and re-measures) by itself if the
   * labels shrink.
   */
  function measureMetaRow(width: number) {
    const row = metaRowRef.current
    const edited = editedRef.current
    if (!row || !edited) {
      measure('meta', width)
      return
    }
    edited.measureLayout(row, (x, y, editedWidth, editedHeight) => {
      if (y < editedHeight) {
        measure('meta', x + editedWidth)
      }
    })
  }

  const meta =
    showViewCount || editedAt ? (
      <View
        key="meta"
        style={[
          {maxWidth: '100%'},
          (wrapMeta && !wrapReply) || wrapMetaItems
            ? {width: '100%'}
            : {marginLeft: hasMeta && !wrapMeta ? a.gap_md.gap : 0},
        ]}>
        {/*
         * Only wraps when it has a definite width. Yoga sizes a content-sized
         * wrapping row to exactly its children's width, then a sub-pixel
         * rounding difference can push the last child onto a second line.
         */}
        <View
          ref={metaRowRef}
          onLayout={e => measureMetaRow(e.nativeEvent.layout.width)}
          style={[
            a.flex_row,
            a.align_center,
            a.gap_md,
            wrapMetaItems
              ? [a.flex_wrap, {rowGap: a.gap_xs.gap}]
              : a.self_start,
          ]}>
          {showViewCount && <PostViewCount key={post.uri} post={post} />}
          {editedAt && (
            <View ref={editedRef}>
              <EditedLabel post={post} />
            </View>
          )}
        </View>
      </View>
    ) : null
  const reply = isRootPost ? (
    <View
      key="reply"
      onLayout={e => measure('reply', e.nativeEvent.layout.width)}
      style={{marginLeft: 'auto', paddingLeft: a.gap_md.gap, maxWidth: '100%'}}>
      <WhoCanReply post={post} isThreadAuthor={isThreadAuthor} plain />
    </View>
  ) : null

  return (
    <View style={[a.gap_md, a.pt_md, a.align_start]}>
      <BackdatedPostIndicator post={post} />
      <View
        onLayout={e => measure('available', e.nativeEvent.layout.width)}
        style={[
          a.self_stretch,
          a.flex_row,
          a.align_center,
          a.flex_wrap,
          {rowGap: a.gap_sm.gap},
        ]}>
        <View
          style={[
            a.flex_row,
            a.align_center,
            wrapReply && {width: '100%'},
            {maxWidth: wrapReply ? '100%' : (dateRowWidth ?? '100%')},
          ]}>
          <Text
            onLayout={e => measure('date', e.nativeEvent.layout.width)}
            style={[
              a.flex_shrink_0,
              a.text_sm,
              t.atoms.text_contrast_medium,
              {maxWidth: '100%'},
            ]}>
            {niceDate(i18n, post.indexedAt, 'dot separated')}
          </Text>
          {showViaClient && via ? (
            <>
              {/*
               * Measures the via client's full width off-screen, to tell
               * whether the visible copy is cut off.
               */}
              <View
                pointerEvents="none"
                aria-hidden
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[
                  a.absolute,
                  a.flex_row,
                  a.overflow_hidden,
                  {width: 0, height: 0},
                ]}>
                <Text
                  emoji
                  onLayout={e => measure('via', e.nativeEvent.layout.width)}
                  style={[a.absolute, a.text_sm, web({whiteSpace: 'nowrap'})]}>
                  {viaLabel(via)}
                </Text>
              </View>
              <ViaClient
                via={via}
                truncated={viaTruncated}
                maxWidth={viaMaxWidth}
              />
            </>
          ) : null}
        </View>
        {wrapMeta && !wrapReply ? [reply, meta] : [meta, reply]}
      </View>
    </View>
  )
}

const VIA_MAX_LENGTH = 48

/** Non-breaking spaces survive at the start of a line on web. */
function viaLabel(via: string) {
  const name =
    via.length > VIA_MAX_LENGTH ? `${via.slice(0, VIA_MAX_LENGTH - 1)}…` : via
  return `\u00a0·\u00a0${name}`
}

/**
 * The client a post was made with. When it's cut off, pressing it shows the
 * whole name in a tooltip, like the view count beside it.
 */
function ViaClient({
  via,
  truncated,
  maxWidth,
}: {
  via: string
  truncated: boolean
  maxWidth?: number
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const [tooltipVisible, setTooltipVisible] = useState(false)
  const textStyle = [a.text_sm, t.atoms.text_contrast_medium]

  if (!truncated) {
    return (
      <Text
        emoji
        numberOfLines={1}
        style={[a.flex_shrink, textStyle, {minWidth: 0, maxWidth}]}>
        {viaLabel(via)}
      </Text>
    )
  }

  return (
    <Tooltip.Outer
      color="outlined"
      maxWidth={272}
      visible={tooltipVisible}
      onVisibleChange={setTooltipVisible}>
      <Tooltip.Target>
        <Button
          label={l({
            message: `Posted via ${via}`,
            comment: 'Accessibility label for the client a post was made with.',
          })}
          accessibilityHint={l`Shows the full client name`}
          accessibilityState={{expanded: tooltipVisible}}
          onPress={() => setTooltipVisible(!tooltipVisible)}
          style={{maxWidth}}>
          {({hovered}) => (
            <Text
              emoji
              numberOfLines={1}
              style={[textStyle, (hovered || tooltipVisible) && t.atoms.text]}>
              {viaLabel(via)}
            </Text>
          )}
        </Button>
      </Tooltip.Target>
      <Tooltip.BubbleText label={via}>{via}</Tooltip.BubbleText>
    </Tooltip.Outer>
  )
}

function BackdatedPostIndicator({post}: {post: app.bsky.feed.defs.PostView}) {
  const t = useTheme()
  const {t: l, i18n} = useLingui()
  const control = Prompt.usePromptControl()
  const enableSquareButtons = useEnableSquareButtons()

  const indexedAt = new Date(post.indexedAt)
  const createdAt = bsky.isType(app.bsky.feed.post.main, post.record)
    ? new Date(post.record.createdAt)
    : new Date(post.indexedAt)

  // backdated if createdAt is 24 hours or more before indexedAt
  const isBackdated =
    indexedAt.getTime() - createdAt.getTime() > 24 * 60 * 60 * 1000

  if (!isBackdated) return null

  return (
    <>
      <Button
        label={l`Archived post`}
        accessibilityHint={l`Shows information about when this post was created`}
        onPress={e => {
          e.preventDefault()
          e.stopPropagation()
          control.open()
        }}>
        {({hovered, pressed}) => (
          <View
            style={[
              a.flex_row,
              a.align_center,
              getShapeStyle(enableSquareButtons, a.rounded_sm, a.rounded_full),
              t.atoms.bg_contrast_25,
              (hovered || pressed) && t.atoms.bg_contrast_50,
              {
                gap: 3,
                paddingHorizontal: 6,
                paddingVertical: 3,
              },
            ]}>
            <CalendarClockIcon fill={t.palette.yellow} size="sm" aria-hidden />
            <Text
              style={[
                a.text_xs,
                a.font_semi_bold,
                a.leading_tight,
                t.atoms.text_contrast_medium,
              ]}>
              <Trans>Archived from {niceDate(i18n, createdAt, 'medium')}</Trans>
            </Text>
          </View>
        )}
      </Button>

      <Prompt.Outer control={control}>
        <Prompt.Content>
          <Prompt.TitleText>
            <Trans>Archived post</Trans>
          </Prompt.TitleText>
          <Prompt.DescriptionText>
            <Trans>
              This post claims to have been created on{' '}
              <RNText style={[a.font_semi_bold]}>
                {niceDate(i18n, createdAt)}
              </RNText>
              , but was first seen by Bluesky on{' '}
              <RNText style={[a.font_semi_bold]}>
                {niceDate(i18n, indexedAt)}
              </RNText>
              .
            </Trans>
          </Prompt.DescriptionText>
          <Prompt.DescriptionText>
            <Trans>
              Bluesky cannot confirm the authenticity of the claimed date.
            </Trans>
          </Prompt.DescriptionText>
        </Prompt.Content>
        <Prompt.Actions>
          <Prompt.Action cta={l`Okay`} onPress={() => {}} />
        </Prompt.Actions>
      </Prompt.Outer>
    </>
  )
}

function ThreadExpandedMetricText({
  testID,
  display,
  count,
  one,
  other,
}: {
  testID: string
  display: CountsMetricsDisplay
  count: number
  one: string
  other: string
}) {
  const t = useTheme()
  const {i18n} = useLingui()
  const labelOnly = shouldShowCountsMetricLabelOnly(display, count)

  if (labelOnly) {
    return (
      <Text testID={testID} style={[a.text_md, t.atoms.text_contrast_medium]}>
        <Plural value={count} one={one} other={other} />
      </Text>
    )
  }

  return (
    <Text testID={testID} style={[a.text_md, t.atoms.text_contrast_medium]}>
      <Trans comment="Metric count display, the <0> tags enclose the number in bold (will never be 0)">
        <Text style={[a.text_md, a.font_semi_bold, t.atoms.text]}>
          {formatCountsMetricNumber(i18n, display, count)}
        </Text>{' '}
        <Plural value={count} one={one} other={other} />
      </Trans>
    </Text>
  )
}

function getThreadAuthor(
  post: app.bsky.feed.defs.PostView,
  record: app.bsky.feed.post.Main,
): string {
  if (!record.reply) {
    return post.author.did
  }
  try {
    return new AtUri(record.reply.root.uri).host
  } catch {
    return ''
  }
}

export function ThreadItemAnchorSkeleton() {
  const enableSquareAvatars = useEnableSquareAvatars()

  return (
    <View style={[a.p_lg, a.gap_md]}>
      <Skele.Row style={[a.align_center, a.gap_md]}>
        <Skele.Circle
          size={42}
          style={{borderRadius: getShapeRadius(enableSquareAvatars, 8, 999)}}
        />

        <Skele.Col>
          <Skele.Text style={[a.text_lg, {width: '20%'}]} />
          <Skele.Text blend style={[a.text_md, {width: '40%'}]} />
        </Skele.Col>
      </Skele.Row>

      <View>
        <Skele.Text style={[a.text_xl, {width: '100%'}]} />
        <Skele.Text style={[a.text_xl, {width: '60%'}]} />
      </View>

      <Skele.Text style={[a.text_sm, {width: '50%'}]} />

      <PostControlsSkeleton big />
    </View>
  )
}
