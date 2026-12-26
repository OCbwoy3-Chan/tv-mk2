import {memo, useCallback, useMemo} from 'react'
import {View} from 'react-native'
import {AtUri} from '@atproto/syntax'
import {RichText as RichTextAPI} from '@bsky/sdk/richtext'
import {Trans} from '@lingui/react/macro'

import {MAX_POST_LINES} from '#/lib/constants'
import {useOpenComposer} from '#/lib/hooks/useOpenComposer'
import {makeProfileLink} from '#/lib/routes/links'
import {getShapeRadius} from '#/lib/shapes'
import {userStyle} from '#/lib/userstyles'
import {
  getShadowedPostRecord,
  POST_TOMBSTONE,
  type Shadow,
  usePostShadow,
} from '#/state/cache/post-shadow'
import {useEnableSquareAvatars} from '#/state/preferences/enable-square-avatars'
import {type ThreadItem} from '#/state/queries/usePostThread/types'
import {useSession} from '#/state/session'
import {type OnPostSuccessData} from '#/state/shell/composer'
import {useMergedThreadgateHiddenReplies} from '#/state/threadgate-hidden-replies'
import {PostMeta, usePostMetaTopic} from '#/view/com/util/PostMeta'
import {useReplyLineStyle} from '#/screens/PostThread/components/ReplyBranch'
import {ThreadItemPostNumberText} from '#/screens/PostThread/components/ThreadItemPostNumber'
import {
  OUTER_SPACE,
  REPLY_LINE_WIDTH,
  TREE_AVI_GAP,
  TREE_AVI_WIDTH,
  TREE_BRANCH_GAP,
  TREE_BRANCH_WIDTH,
  TREE_INDENT,
} from '#/screens/PostThread/const'
import {atoms as a, useTheme, web} from '#/alf'
import {DebugFieldDisplay} from '#/components/DebugFieldDisplay'
import {useInteractionState} from '#/components/hooks/useInteractionState'
import {Trash_Stroke2_Corner0_Rounded as TrashIcon} from '#/components/icons/Trash'
import {GalleryBleed} from '#/components/images/Gallery'
import {PostAlerts, usePostLabels} from '#/components/moderation/PostAlerts'
import {PostHider} from '#/components/moderation/PostHider'
import * as ReportDialogMetadataContext from '#/components/moderation/ReportDialog/ReportDialogMetadataContext'
import {type AppModerationCause} from '#/components/Pills'
import {Embed, PostEmbedViewContext} from '#/components/Post/Embed'
import {PostTopic} from '#/components/Post/PostTopic'
import {ShowMoreTextButton} from '#/components/Post/ShowMoreTextButton'
import {TranslatedPost} from '#/components/Post/Translated'
import {useBridgedHtmlSegments} from '#/components/Post/useBridgedHtmlSegments'
import {usePostTextLimit} from '#/components/Post/usePostTextLimit'
import {PostControls, PostControlsSkeleton} from '#/components/PostControls'
import {PostTags} from '#/components/PostTags'
import {RichText} from '#/components/RichText'
import * as Skele from '#/components/Skeleton'
import {SubtleHover} from '#/components/SubtleHover'
import {Text} from '#/components/Typography'
import {PostPoll} from '#/features/pollblue/components/PostPoll'
import {pollPostParts} from '#/features/pollblue/parse'
import {type app} from '#/lexicons'

/** Attach to the header midpoint even when larger fonts exceed the avatar. */
function TreeBranch({item}: {item: Extract<ThreadItem, {type: 'threadPost'}>}) {
  const lineStyle = useReplyLineStyle()
  if (item.depth <= 1) return null
  if (item.ui.straightReply) {
    return (
      <View
        pointerEvents="none"
        style={[
          a.absolute,
          lineStyle('above'),
          {
            left: (TREE_AVI_WIDTH - REPLY_LINE_WIDTH) / 2,
            top: -OUTER_SPACE / 2,
            height: OUTER_SPACE / 2 - TREE_BRANCH_GAP,
            borderLeftWidth: REPLY_LINE_WIDTH,
          },
        ]}
      />
    )
  }
  return (
    <View
      pointerEvents="none"
      style={[
        a.absolute,
        lineStyle(item.ui.indent - 1),
        {
          left: -TREE_BRANCH_WIDTH - TREE_BRANCH_GAP,
          top: -OUTER_SPACE / 2,
          bottom: '50%',
          marginBottom: -REPLY_LINE_WIDTH / 2,
          width: TREE_BRANCH_WIDTH,
          borderLeftWidth: REPLY_LINE_WIDTH,
          borderBottomWidth: REPLY_LINE_WIDTH,
          borderBottomLeftRadius: a.rounded_sm.borderRadius,
        },
      ]}
    />
  )
}

export function ThreadItemTreePost({
  item,
  onExpand,
  overrides,
  onPostSuccess,
  threadgateRecord,
}: {
  item: Extract<ThreadItem, {type: 'threadPost'}>
  onExpand?: () => void
  overrides?: {
    moderation?: boolean
    topBorder?: boolean
  }
  onPostSuccess?: (data: OnPostSuccessData) => void
  threadgateRecord?: app.bsky.feed.threadgate.Main
}) {
  const postShadow = usePostShadow(item.value.post)

  if (postShadow === POST_TOMBSTONE) {
    return <ThreadItemTreePostDeleted item={item} />
  }

  return (
    <ReportDialogMetadataContext.Provider key={postShadow.uri}>
      <ThreadItemTreePostInner
        item={item}
        postShadow={postShadow}
        onExpand={onExpand}
        threadgateRecord={threadgateRecord}
        overrides={overrides}
        onPostSuccess={onPostSuccess}
      />
    </ReportDialogMetadataContext.Provider>
  )
}

function ThreadItemTreePostDeleted({
  item,
}: {
  item: Extract<ThreadItem, {type: 'threadPost'}>
}) {
  const t = useTheme()
  return (
    <ThreadItemTreePostOuterWrapper item={item}>
      <ThreadItemTreePostInnerWrapper item={item}>
        <View
          style={[
            a.flex_row,
            a.align_center,
            a.rounded_sm,
            t.atoms.bg_contrast_25,
            {
              gap: 6,
              paddingHorizontal: OUTER_SPACE / 2,
              minHeight: TREE_AVI_WIDTH,
            },
          ]}>
          <TreeBranch item={item} />
          <TrashIcon style={[t.atoms.text]} width={14} />
          <Text style={[t.atoms.text_contrast_medium, a.mt_2xs]}>
            <Trans>Post has been deleted</Trans>
          </Text>
        </View>
        {item.ui.isLastChild && !item.ui.precedesChildReadMore && (
          <View style={{height: OUTER_SPACE / 2}} />
        )}
      </ThreadItemTreePostInnerWrapper>
    </ThreadItemTreePostOuterWrapper>
  )
}

const ThreadItemTreePostOuterWrapper = memo(
  function ThreadItemTreePostOuterWrapper({
    item,
    children,
  }: {
    item: Extract<ThreadItem, {type: 'threadPost'}>
    children: React.ReactNode
  }) {
    const t = useTheme()
    const lineStyle = useReplyLineStyle()
    const indents = Math.max(0, item.ui.indent - 1)

    return (
      <GalleryBleed>
        <View
          // @ts-expect-error web only -wsky
          dataSet={{
            wskyEmbed: item.value.post.embed ? 'true' : 'false',
            wskyReply: item.value.post.record.reply ? 'true' : 'false',
            wskyRepost: 'false',
          }}
          style={[
            userStyle('wsky-post', 'wsky-post__surface'),
            a.flex_row,
            item.depth === 1 &&
              !item.ui.showParentReplyLine && [
                a.border_t,
                t.atoms.border_contrast_low,
              ],
          ]}>
          {Array.from(Array(indents)).map((_, n: number) => {
            const isSkipped = item.ui.skippedIndentIndices.has(n)
            return (
              <View
                key={`${item.value.post.uri}-padding-${n}`}
                style={[
                  lineStyle(n + 1),
                  {
                    borderRightWidth: isSkipped ? 0 : REPLY_LINE_WIDTH,
                    width: TREE_INDENT,
                    left: REPLY_LINE_WIDTH / 2,
                  },
                ]}
              />
            )
          })}
          {children}
        </View>
      </GalleryBleed>
    )
  },
)

const ThreadItemTreePostInnerWrapper = memo(
  function ThreadItemTreePostInnerWrapper({
    item,
    collapsed = false,
    children,
  }: {
    item: Extract<ThreadItem, {type: 'threadPost'}>
    collapsed?: boolean
    children: React.ReactNode
  }) {
    const paddingTop =
      item.depth === 1 && !item.ui.showParentReplyLine
        ? OUTER_SPACE / 1.5
        : OUTER_SPACE / 2
    /*
     * Do not give this wrapper (or the column inside it) `flex: 1`. In a
     * column, `flex: 1` means `flexBasis: 0`, so Yoga sizes the wrapper from
     * its parent's measured height instead of its own content. When the
     * lightbox rotates the device and back, that parent height can come from
     * a stale measurement, leaving the reply text and controls laid out at the
     * wrong size inside a correctly sized cell (APP-2687).
     */
    return (
      <View
        style={[
          {
            paddingHorizontal: OUTER_SPACE,
            paddingTop,
          },
          item.depth === 1 && !item.ui.showChildReplyLine && a.pb_sm,
          item.ui.isLastChild &&
            !item.ui.precedesChildReadMore && [
              {
                paddingBottom: OUTER_SPACE / 2,
              },
            ],
          collapsed && {
            paddingBottom: paddingTop,
            paddingRight: OUTER_SPACE * 3,
          },
        ]}>
        {children}
      </View>
    )
  },
)

const ThreadItemTreeReplyChildReplyLine = memo(
  function ThreadItemTreeReplyChildReplyLine({
    item,
  }: {
    item: Extract<ThreadItem, {type: 'threadPost'}>
  }) {
    const lineStyle = useReplyLineStyle()
    return (
      <View style={[a.pt_xs, {width: TREE_AVI_WIDTH + TREE_AVI_GAP}]}>
        {item.ui.showChildReplyLine && (
          <View
            style={[
              a.flex_1,
              lineStyle('below'),
              {
                borderLeftWidth: REPLY_LINE_WIDTH,
                marginLeft: (TREE_AVI_WIDTH - REPLY_LINE_WIDTH) / 2,
              },
            ]}
          />
        )}
      </View>
    )
  },
)

const ThreadItemTreePostInner = memo(function ThreadItemTreePostInner({
  item,
  onExpand,
  postShadow,
  overrides,
  onPostSuccess,
  threadgateRecord,
}: {
  item: Extract<ThreadItem, {type: 'threadPost'}>
  onExpand?: () => void
  postShadow: Shadow<app.bsky.feed.defs.PostView>
  overrides?: {
    moderation?: boolean
    topBorder?: boolean
  }
  onPostSuccess?: (data: OnPostSuccessData) => void
  threadgateRecord?: app.bsky.feed.threadgate.Main
}): React.ReactNode {
  const {openComposer} = useOpenComposer()
  const {currentAccount} = useSession()

  const collapsed = !!onExpand
  const post = item.value.post
  const record = getShadowedPostRecord(postShadow, item.value.post.record)
  const postNumbering = item.value
  const moderation = item.moderation
  const topic = usePostMetaTopic(record.topic?.value, moderation)
  const contentUI = moderation.ui('contentList')
  const labels = usePostLabels(contentUI, !!item.ui.followsSameAuthor)
  const richText = useMemo(
    () =>
      new RichTextAPI({
        text: record.text,
        facets: record.facets,
      }),
    [record],
  )
  const htmlSegments = useBridgedHtmlSegments(record)
  const {limitLines, onPressShowMore} = usePostTextLimit(
    richText?.text,
    htmlSegments,
  )
  const threadRootUri = record.reply?.root?.uri || post.uri
  const postHref = useMemo(() => {
    const urip = new AtUri(post.uri)
    return makeProfileLink(post.author, 'post', urip.rkey)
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

  const onPressReply = useCallback(() => {
    openComposer({
      replyTo: {
        uri: post.uri,
        cid: postShadow.cid,
        text: record.text,
        facets: record.facets,
        author: post.author,
        embed: postShadow.embed,
        moderation,
        langs: record.langs,
      },
      onPostSuccess: onPostSuccess,
      logContext: 'PostReply',
    })
  }, [openComposer, post, postShadow, record, onPostSuccess, moderation])

  return (
    <ThreadItemTreePostOuterWrapper item={item}>
      <SubtleHoverWrapper>
        <PostHider
          testID={`postThreadItem-by-${post.author.handle}`}
          {...(onExpand
            ? {
                onPress: onExpand,
                accessibilityRole: 'button',
                tabIndex: -1,
              }
            : {
                dataSet: {
                  keyboardNavigationPost: post.uri,
                  keyboardNavigationHref: postHref,
                  keyboardNavigationClickable: 'true',
                },
                href: postHref,
              })}
          disabled={overrides?.moderation === true}
          modui={contentUI}
          iconSize={42}
          iconStyles={{marginLeft: 2, marginRight: 2}}
          profile={post.author}
          interpretFilterAsBlur>
          <ThreadItemTreePostInnerWrapper item={item} collapsed={collapsed}>
            <View style={[userStyle('wsky-post__content')]}>
              {/* The avatar is in the header, so the thread position ends it */}
              <View style={[a.flex_row, a.align_center, a.gap_sm, web(a.z_20)]}>
                <TreeBranch item={item} />
                <PostMeta
                  accountLabels={labels?.header}
                  author={post.author}
                  moderation={moderation}
                  timestamp={post.indexedAt}
                  editedAt={postShadow.editedAt}
                  postHref={postHref}
                  postUri={post.uri}
                  linkDisabled={collapsed}
                  avatarSize={TREE_AVI_WIDTH}
                  style={[a.flex_1, a.pb_0]}
                  showAvatar
                />
                <ThreadItemPostNumberText value={postNumbering} />
              </View>
              {!collapsed && (
                <View style={[a.flex_row]}>
                  <ThreadItemTreeReplyChildReplyLine item={item} />
                  <View style={[a.flex_1]}>
                    {/* Keep the branch centered on the single-line header. */}
                    {topic && <PostTopic value={topic} />}
                    <PostAlerts
                      post={post}
                      modui={labels?.row ?? contentUI}
                      style={[a.pb_2xs]}
                      additionalCauses={additionalPostAlerts}
                    />
                    {htmlSegments?.length || richText?.text ? (
                      <View style={[a.mb_2xs, userStyle('wsky-post__text')]}>
                        <RichText
                          enableToneIndicators
                          enableTags
                          value={richText}
                          htmlSegments={htmlSegments}
                          pollParts={pollPostParts(post.record)}
                          style={[a.flex_1, a.text_md]}
                          numberOfLines={
                            limitLines ? MAX_POST_LINES : undefined
                          }
                          authorHandle={post.author.handle}
                          shouldProxyLinks={true}
                        />
                        {limitLines && (
                          <ShowMoreTextButton
                            style={[a.text_md]}
                            onPress={onPressShowMore}
                          />
                        )}
                      </View>
                    ) : null}
                    <PostPoll post={post} />
                    <TranslatedPost hideTranslateLink post={post} />
                    {post.embed && (
                      <View style={[a.pb_xs, userStyle('wsky-post__embed')]}>
                        <Embed
                          embed={post.embed}
                          moderation={moderation}
                          viewContext={PostEmbedViewContext.Feed}
                          post={post}
                        />
                      </View>
                    )}
                    <PostTags post={post} style={[a.pb_2xs]} />
                    <PostControls
                      variant="compact"
                      post={postShadow}
                      record={record}
                      richText={richText}
                      onPressReply={onPressReply}
                      logContext="PostThreadItem"
                      threadgateRecord={threadgateRecord}
                      postNumbering={postNumbering}
                    />
                    <DebugFieldDisplay subject={post} />
                  </View>
                </View>
              )}
            </View>
          </ThreadItemTreePostInnerWrapper>
        </PostHider>
      </SubtleHoverWrapper>
    </ThreadItemTreePostOuterWrapper>
  )
})

function SubtleHoverWrapper({children}: {children: React.ReactNode}) {
  const {
    state: hover,
    onIn: onHoverIn,
    onOut: onHoverOut,
  } = useInteractionState()
  return (
    <View
      onPointerEnter={onHoverIn}
      onPointerLeave={onHoverOut}
      style={[a.flex_1, a.pointer]}>
      <SubtleHover hover={hover} style={userStyle('wsky-post__hover')} />
      {children}
    </View>
  )
}

export function ThreadItemTreePostSkeleton({index}: {index: number}) {
  const t = useTheme()
  const enableSquareAvatars = useEnableSquareAvatars()
  const even = index % 2 === 0
  return (
    <View
      style={[
        {paddingHorizontal: OUTER_SPACE, paddingVertical: OUTER_SPACE / 1.5},
        a.border_t,
        t.atoms.border_contrast_low,
      ]}>
      <Skele.Row style={[a.align_start, {gap: TREE_AVI_GAP}]}>
        <Skele.Circle
          size={TREE_AVI_WIDTH}
          style={{borderRadius: getShapeRadius(enableSquareAvatars, 8, 999)}}
        />

        <Skele.Col style={[a.gap_xs]}>
          <Skele.Row style={[a.gap_sm]}>
            <Skele.Text style={[a.text_md, {width: '20%'}]} />
            <Skele.Text blend style={[a.text_md, {width: '30%'}]} />
          </Skele.Row>

          <Skele.Col>
            {even ? (
              <>
                <Skele.Text blend style={[a.text_md, {width: '100%'}]} />
                <Skele.Text blend style={[a.text_md, {width: '60%'}]} />
              </>
            ) : (
              <Skele.Text blend style={[a.text_md, {width: '60%'}]} />
            )}
          </Skele.Col>

          <PostControlsSkeleton />
        </Skele.Col>
      </Skele.Row>
    </View>
  )
}
