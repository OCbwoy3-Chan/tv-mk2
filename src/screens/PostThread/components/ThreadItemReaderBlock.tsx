import {Fragment, memo, useEffect, useMemo, useRef, useState} from 'react'
import {
  type HostInstance,
  type LayoutChangeEvent,
  type TextLayoutEvent,
  type TextStyle,
  View,
} from 'react-native'
import {AtUri} from '@atproto/syntax'
import {RichText as RichTextAPI} from '@bsky/sdk/richtext'
import {Trans} from '@lingui/react/macro'

import {makeProfileLink} from '#/lib/routes/links'
import {userStyle} from '#/lib/userstyles'
import {
  POST_TOMBSTONE,
  type Shadow,
  usePostShadow,
} from '#/state/cache/post-shadow'
import {useCompactPosts} from '#/state/preferences/compact-posts'
import {
  type ReaderPartRange,
  useReaderFocus,
} from '#/screens/PostThread/components/ReaderFocus'
import {
  OUTER_SPACE,
  READER_BAR_ACTIONS,
  READER_PART_PADDING as PART_PADDING,
} from '#/screens/PostThread/const'
import {measureViewRect} from '#/screens/PostThread/measure'
import {
  getReaderModeration,
  type ReaderBlockItem,
  type ThreadPostItem,
} from '#/screens/PostThread/reader'
import {atoms as a, useTheme, utils, web} from '#/alf'
import {Trash_Stroke2_Corner0_Rounded as TrashIcon} from '#/components/icons/Trash'
import {GalleryBleed} from '#/components/images/Gallery'
import {ContentHider} from '#/components/moderation/ContentHider'
import {LabelsOnMyPost} from '#/components/moderation/LabelsOnMe'
import {PostAlerts} from '#/components/moderation/PostAlerts'
import {Embed, PostEmbedViewContext} from '#/components/Post/Embed'
import {TranslatedPost} from '#/components/Post/Translated'
import {useBridgedHtmlSegments} from '#/components/Post/useBridgedHtmlSegments'
import {PostTags} from '#/components/PostTags'
import {RichText} from '#/components/RichText'
import {Span, Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {PostPoll} from '#/features/pollblue/components/PostPoll'
import {pollPostParts} from '#/features/pollblue/parse'
import {type app} from '#/lexicons'

/**
 * Separates the posts of a text run. The zero-width space marks the blank
 * line between them, so text layout can tell where each post starts.
 */
const PART_SEPARATOR = '\n\u200B\n'

/** A press that moves less than this is a tap, not a scroll. */
const TAP_SLOP = 8
/** A press longer than this is a long-press, e.g. to select text. */
const TAP_MAX_DURATION = 350

/**
 * Makes a post of the reader thread a stop for j/k keyboard navigation. While
 * the reader bar shows, post actions (like, reply, ...) go to it, and the
 * selection is marked by the focus highlight instead of the usual outline.
 */
function keyboardNavigationData(
  part: ThreadPostItem,
  withBar: boolean,
  focusedUri: string | undefined,
) {
  return {
    keyboardNavigationPost: part.uri,
    keyboardNavigationHref: makeProfileLink(
      part.value.post.author,
      'post',
      new AtUri(part.uri).rkey,
    ),
    ...(withBar
      ? {
          keyboardNavigationActions: READER_BAR_ACTIONS,
          keyboardNavigationReader: 'true',
          /*
           * The post the bar acts on, which keyboard shortcuts follow too,
           * even when it changed by scrolling rather than by j/k
           */
          keyboardNavigationCurrent:
            part.uri === focusedUri ? 'true' : undefined,
        }
      : {}),
  }
}

function useReaderLayout() {
  const compact = useCompactPosts()
  return {
    sidePadding: compact ? OUTER_SPACE - 2 : OUTER_SPACE,
    textSize: compact ? a.text_md : a.text_lg,
  }
}

/** Position of a post within its block, relative to the block's top. */
type LocalRange = {uri: string; top: number; bottom: number}

/**
 * Posts of the reader thread rendered as plain body content: no avatar, meta
 * row, thread lines or action bar. Plain text posts in a row share one
 * selectable text, so they can be selected as one. Tapping a post focuses it
 * for the reader's floating bar, which acts on it.
 */
export const ThreadItemReaderBlock = memo(function ThreadItemReaderBlock({
  block,
}: {
  block: ReaderBlockItem
}) {
  const {focusedUri, showFocus, focusPart, register} = useReaderFocus()
  const ref = useRef<HostInstance | null>(null)
  /*
   * Kept in state to render the focus marker, and mirrored in a ref for the
   * measurement callback, which runs outside render
   */
  const [localRanges, setLocalRanges] = useState<LocalRange[]>([])
  const ranges = useRef<LocalRange[]>([])
  const touchStart = useRef<{x: number; y: number; time: number} | null>(null)
  const focusRange = showFocus
    ? localRanges.find(range => range.uri === focusedUri)
    : undefined

  useEffect(() => {
    return register(block.key, callback => {
      measureViewRect(ref.current, rect => {
        if (!rect) return callback([])
        callback(
          ranges.current.map((range): ReaderPartRange => ({
            uri: range.uri,
            top: rect.y + range.top,
            bottom: rect.y + range.bottom,
          })),
        )
      })
    })
  }, [register, block.key])

  const onRanges = (next: LocalRange[]) => {
    ranges.current = next
    setLocalRanges(current => (rangesEqual(current, next) ? current : next))
  }

  const focusAt = (windowY: number) => {
    if (block.parts.length === 1) {
      focusPart(block.parts[0].uri)
      return
    }
    measureViewRect(ref.current, rect => {
      if (!rect) return
      const y = windowY - rect.y
      const hit =
        ranges.current.find(range => y >= range.top && y < range.bottom) ??
        ranges.current[ranges.current.length - 1]
      if (hit) focusPart(hit.uri)
    })
  }

  return (
    <View
      ref={ref}
      // Keyboard navigation selects a post by focusing it
      onFocus={(event: {target: unknown}) => {
        const target = event.target as HTMLElement | null
        const uri = target?.closest?.<HTMLElement>(
          '[data-keyboard-navigation-post]',
        )?.dataset.keyboardNavigationPost
        if (uri && block.parts.some(part => part.uri === uri)) {
          focusPart(uri)
        }
      }}
      // Touch handlers don't take part in responder negotiation, so links,
      // media and text selection inside keep working as normal
      onTouchStart={event => {
        const {pageX, pageY} = event.nativeEvent
        touchStart.current = {x: pageX, y: pageY, time: Date.now()}
      }}
      onTouchEnd={event => {
        const start = touchStart.current
        touchStart.current = null
        if (!start || IS_WEB) return
        const {pageX, pageY} = event.nativeEvent
        if (
          Math.abs(pageX - start.x) < TAP_SLOP &&
          Math.abs(pageY - start.y) < TAP_SLOP &&
          Date.now() - start.time < TAP_MAX_DURATION
        ) {
          focusAt(pageY)
        }
      }}
      {...web({
        onClick: (event: MouseEvent) => {
          // A click that ends a text selection isn't a tap
          if (!window.getSelection()?.isCollapsed) return
          focusAt(event.clientY)
        },
      })}
      style={[
        a.relative,
        // The thread's end gets the same room below as at its sides
        block.isThreadEnd && {paddingBottom: OUTER_SPACE - PART_PADDING},
        userStyle('wsky-post', 'wsky-post__surface'),
      ]}>
      {/* Before the content, so it paints behind it */}
      {focusRange && (
        <FocusHighlight top={focusRange.top} bottom={focusRange.bottom} />
      )}
      {block.isTextRun ? (
        <ReaderTextRun parts={block.parts} onRanges={onRanges} />
      ) : (
        <ReaderPart part={block.parts[0]} onRanges={onRanges} />
      )}
    </View>
  )
})

function rangesEqual(prev: LocalRange[], next: LocalRange[]) {
  return (
    prev.length === next.length &&
    prev.every(
      (range, i) =>
        range.uri === next[i].uri &&
        Math.round(range.top) === Math.round(next[i].top) &&
        Math.round(range.bottom) === Math.round(next[i].bottom),
    )
  )
}

/** How far the highlight reaches past the focused post's content. */
const HIGHLIGHT_OUTSET = 6

/**
 * A soft tint behind the focused post's content.
 */
function FocusHighlight({top, bottom}: {top: number; bottom: number}) {
  const t = useTheme()
  return (
    <View
      pointerEvents="none"
      style={[
        a.absolute,
        a.rounded_md,
        {
          left: OUTER_SPACE - HIGHLIGHT_OUTSET * 1.5,
          right: OUTER_SPACE - HIGHLIGHT_OUTSET * 1.5,
          top: top - HIGHLIGHT_OUTSET,
          height: Math.max(0, bottom - top + HIGHLIGHT_OUTSET * 2),
          backgroundColor: utils.alpha(t.palette.primary_500, 0.08),
        },
      ]}
    />
  )
}

/**
 * Plain text posts as one selectable text, separated by blank lines.
 */
function ReaderTextRun({
  parts,
  onRanges,
}: {
  parts: ThreadPostItem[]
  onRanges: (ranges: LocalRange[]) => void
}) {
  const {showFocus, focusedUri} = useReaderFocus()
  const {sidePadding, textSize} = useReaderLayout()
  const textTop = useRef(0)
  const textHeight = useRef(0)
  const lines = useRef<TextLine[] | null>(null)
  const spans = useRef<(HostInstance | null)[]>([])
  const container = useRef<HostInstance | null>(null)

  const richTexts = useMemo(
    () =>
      parts.map(
        part =>
          new RichTextAPI({
            text: part.value.post.record.text,
            facets: part.value.post.record.facets,
          }),
      ),
    [parts],
  )

  const report = () => {
    if (IS_WEB) {
      // Web lays out spans we can measure directly
      const box = (
        container.current as unknown as Element | null
      )?.getBoundingClientRect()
      if (!box) return
      onRanges(
        parts.map((part, i) => {
          const span = spans.current[i] as unknown as Element | null
          const rect = span?.getBoundingClientRect()
          return {
            uri: part.uri,
            // Just the text, not the padding around it
            top: rect ? rect.top - box.top + PART_PADDING : 0,
            bottom: rect ? rect.bottom - box.top - PART_PADDING : 0,
          }
        }),
      )
      return
    }
    if (!lines.current) return
    onRanges(
      rangesFromLines({
        uris: parts.map(part => part.uri),
        lines: lines.current,
        top: textTop.current,
        height: textHeight.current,
      }),
    )
  }

  return (
    <View
      ref={container}
      onLayout={report}
      style={[
        !IS_WEB && {
          paddingHorizontal: sidePadding,
          paddingVertical: PART_PADDING,
        },
      ]}>
      <Text
        selectable
        onLayout={(event: LayoutChangeEvent) => {
          textTop.current = event.nativeEvent.layout.y
          textHeight.current = event.nativeEvent.layout.height
          report()
        }}
        onTextLayout={(event: TextLayoutEvent) => {
          // iOS's UITextView reports each line as a plain string
          lines.current = event.nativeEvent.lines
          report()
        }}
        style={[textSize, userStyle('wsky-post__text')]}>
        {parts.map((part, i) => (
          <Fragment key={part.uri}>
            {i > 0 && !IS_WEB ? PART_SEPARATOR : null}
            <Span
              ref={(node: HostInstance | null) => {
                spans.current[i] = node
              }}
              style={web({
                display: 'block',
                paddingHorizontal: sidePadding,
                paddingVertical: PART_PADDING,
              }) as TextStyle | undefined}
              {...{
                dataSet: keyboardNavigationData(part, showFocus, focusedUri),
              }}>
              <RichText
                enableToneIndicators
                enableTags
                selectable
                value={richTexts[i]}
                style={[textSize]}
                authorHandle={part.value.post.author.handle}
                shouldProxyLinks
              />
            </Span>
          </Fragment>
        ))}
      </Text>
      <View style={[IS_WEB && {paddingHorizontal: sidePadding}]}>
        {parts.map(part => (
          <TranslatedPost
            key={part.uri}
            hideTranslateLink
            post={part.value.post}
            postTextStyle={[textSize]}
          />
        ))}
      </View>
    </View>
  )
}

type TextLine = string | {text: string; y: number; height: number}

/**
 * Where each post of a text run starts and ends, from the run's text layout.
 * Posts are separated by a line holding only `PART_SEPARATOR`'s zero-width
 * space. Lines without positions (iOS reports only their text) are spread
 * evenly over the text's height.
 */
export function rangesFromLines({
  uris,
  lines,
  top,
  height,
}: {
  uris: string[]
  lines: TextLine[]
  top: number
  height: number
}): LocalRange[] {
  const lineHeight = lines.length ? height / lines.length : 0
  const lineTop = (i: number) => {
    const line = lines[i]
    return top + (typeof line === 'string' ? i * lineHeight : line.y)
  }
  const starts = [0]
  lines.forEach((line, i) => {
    const text = typeof line === 'string' ? line : line.text
    if (text.trim() === '\u200B' && starts.length < uris.length) {
      starts.push(i + 1)
    }
  })
  return uris.map((uri, i) => {
    const start = starts[i]
    const end = starts[i + 1]
    return {
      uri,
      top: start === undefined ? top + height : lineTop(start),
      bottom:
        end === undefined
          ? top + height
          : // The separator line ends the post
            lineTop(end - 1),
    }
  })
}

/**
 * A post with more than text: media, an embed, a poll, tags or moderation
 * notices.
 */
function ReaderPart({
  part,
  onRanges,
}: {
  part: ThreadPostItem
  onRanges: (ranges: LocalRange[]) => void
}) {
  const postShadow = usePostShadow(part.value.post)
  // Only the content counts, not the padding below it
  const onContentLayout = (event: LayoutChangeEvent) => {
    const {y, height} = event.nativeEvent.layout
    onRanges([{uri: part.uri, top: y, bottom: y + height}])
  }

  if (postShadow === POST_TOMBSTONE) {
    return <ReaderPartDeleted />
  }

  return (
    <ReaderPartInner
      part={part}
      post={postShadow}
      onContentLayout={onContentLayout}
    />
  )
}

function ReaderPartDeleted() {
  const t = useTheme()

  return (
    <View
      style={[{paddingHorizontal: OUTER_SPACE, paddingVertical: PART_PADDING}]}>
      <View
        style={[
          a.flex_row,
          a.align_center,
          a.gap_md,
          a.p_md,
          a.rounded_sm,
          t.atoms.bg_contrast_25,
        ]}>
        <TrashIcon style={[t.atoms.text_contrast_medium]} />
        <Text
          style={[a.text_md, a.font_semi_bold, t.atoms.text_contrast_medium]}>
          <Trans>Post has been deleted</Trans>
        </Text>
      </View>
    </View>
  )
}

function ReaderPartInner({
  part,
  post,
  onContentLayout,
}: {
  part: ThreadPostItem
  post: Shadow<app.bsky.feed.defs.PostView>
  onContentLayout: (event: LayoutChangeEvent) => void
}) {
  const {showFocus, focusedUri} = useReaderFocus()
  const {sidePadding, textSize} = useReaderLayout()
  const record = part.value.post.record
  const moderation = part.moderation
  const modui = getReaderModeration(moderation.ui('contentView'), 'post')
  const richText = useMemo(
    () => new RichTextAPI({text: record.text, facets: record.facets}),
    [record],
  )
  const htmlSegments = useBridgedHtmlSegments(record)

  return (
    <GalleryBleed>
      <View
        {...{dataSet: keyboardNavigationData(part, showFocus, focusedUri)}}
        style={[
          {
            paddingHorizontal: sidePadding,
            paddingVertical: PART_PADDING,
          },
          userStyle('wsky-post__content'),
        ]}>
        <View onLayout={onContentLayout}>
          <LabelsOnMyPost post={post} style={[a.pb_xs]} />
          <ContentHider
            modui={modui}
            ignoreMute
            childContainerStyle={[a.pt_2xs]}>
            <PostAlerts
              post={post}
              modui={modui}
              style={[a.pb_xs]}
            />
            {htmlSegments?.length || richText.text ? (
              <View style={[a.mb_2xs, userStyle('wsky-post__text')]}>
                {/* Not line-limited: reader view is for uninterrupted reading */}
                <RichText
                  enableToneIndicators
                  enableTags
                  selectable
                  value={richText}
                  htmlSegments={htmlSegments}
                  pollParts={pollPostParts(post.record)}
                  style={[a.flex_1, textSize]}
                  authorHandle={post.author.handle}
                  shouldProxyLinks
                />
              </View>
            ) : null}
            <PostPoll post={post} />
            <TranslatedPost
              hideTranslateLink
              post={post}
              postTextStyle={[textSize]}
            />
            {post.embed && (
              <View style={[a.pb_2xs, userStyle('wsky-post__embed')]}>
                <Embed
                  embed={post.embed}
                  moderation={moderation}
                  viewContext={PostEmbedViewContext.ThreadHighlighted}
                  post={post}
                />
              </View>
            )}
            <PostTags post={post} style={[a.pb_2xs]} />
          </ContentHider>
        </View>
      </View>
    </GalleryBleed>
  )
}
