import {useMemo, useRef, useState} from 'react'
import {type StyleProp, Text as NativeText, type TextStyle, View} from 'react-native'
import {RichText as RichTextAPI} from '@bsky/sdk/richtext'
import {useLingui} from '@lingui/react/macro'

import {type HtmlSegment, segmentsToText} from '#/lib/strings/bridged-html'
import {
  type CodeBlock,
  codeBlocksIn,
  type Kind,
  kindOf,
  type Piece,
  piecesOf,
} from '#/lib/strings/formatting'
import {isRTLText} from '#/lib/strings/text-direction'
import {toShortUrl} from '#/lib/strings/url-helpers'
import {
  android,
  atoms as a,
  flatten,
  type TextStyleProp,
  useAlf,
  useTheme,
  web,
} from '#/alf'
import {useNativeFontScale} from '#/alf/util/dimensions'
import {HighlightedCode} from '#/components/HighlightedCode'
import {InlineLinkText, type LinkProps} from '#/components/Link'
import {ProfileHoverCard} from '#/components/ProfileHoverCard'
import {RichTextTag} from '#/components/RichTextTag'
import {Text, type TextProps} from '#/components/Typography'
import {ToneIndicator} from '#/deltas/feat/ToneIndicator'
import {TONE_INDICATORS} from '#/deltas/feat/toneIndicators'
import {useDeltasPreferences} from '#/deltas/preferences'
import {IS_ANDROID, IS_IOS, IS_NATIVE} from '#/env'
import {InlineBluemoji} from '#/features/bluemoji/InlineBluemoji'
import {isOnlyEmojiRichText} from '#/features/bluemoji/richText'
import {getBluemojiFacet} from '#/features/bluemoji/util'
import {stripPollLines} from '#/features/pollblue/parse'
import {type PollPostParts} from '#/features/pollblue/types'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'

const WORD_WRAP = {wordWrap: 1}
const NBSP = '\u00A0'

// lifted from facet detection in `RichText` impl, _without_ `gm` flags
const URL_REGEX =
  /(^|\s|\()(?!javascript:)([a-z][a-z0-9+.-]*:\/\/[\S]+|(?:[a-z0-9]+\.)+[a-z0-9]+(:[0-9]+)?[\S]*|[a-z][a-z0-9+.-]*:[^\s()]+)/i

export type RichTextProps = TextStyleProp &
  Pick<TextProps, 'selectable' | 'onLayout' | 'onTextLayout'> & {
    value: RichTextAPI | string
    testID?: string
    numberOfLines?: number
    disableLinks?: boolean
    /** Enable emoji details on the focused native post. */
    enableEmojiDetails?: boolean
    enableTags?: boolean
    /** Render recognized tone indicators in post text when enabled in preferences. */
    enableToneIndicators?: boolean
    authorHandle?: string
    onLinkPress?: LinkProps['onPress']
    interactiveStyle?: StyleProp<TextStyle>
    emojiMultiplier?: number
    shouldProxyLinks?: boolean
    /**
     * Inline view rendered after the text, joined to the last word with a
     * no-break space. On iOS, a line holding only an inline view takes its
     * baseline from the view's height instead of the font, which drops a
     * baseline-aligned suffix out of the clipped text bounds.
     */
    suffix?: React.ReactNode
    /**
     * How far below the text baseline `suffix` extends, in px.
     *
     * Android clips inline views that are translated below the measured text
     * bounds. Reserve matching room there and cancel it with a negative margin
     * so content following the text does not move. iOS does not need this
     * compensation, since a suffix that shares a line with text stays within
     * the text bounds.
     *
     * Overrides any `paddingBottom`/`marginBottom` set via `style` on Android.
     */
    suffixOffset?: number
    /**
     * DANGEROUS: Disable facet lexicon validation
     *
     * `detectFacetsWithoutResolution()` generates technically invalid facets,
     * with a handle in place of the DID. This means that RichText that uses it
     * won't be able to render links.
     *
     * Use with care - only use if you're rendering facets you're generating yourself.
     */
    disableMentionFacetValidation?: true
    /**
     * Formatted text from a bridged fediverse post, rendered instead of
     * `value`. Mention facets on `value` are still used to link mentions to
     * profiles.
     */
    htmlSegments?: HtmlSegment[]
    /**
     * A poll.blue post's own option lines repeat what the poll card renders.
     * Pass `pollPostParts(record)` to drop those lines and keep the question.
     */
    pollParts?: PollPostParts | null
  }

export function RichText({
  testID,
  value,
  style,
  numberOfLines,
  disableLinks,
  enableEmojiDetails = false,
  selectable,
  enableTags = false,
  enableToneIndicators = false,
  authorHandle,
  onLinkPress,
  interactiveStyle,
  emojiMultiplier = 1.85,
  onLayout,
  onTextLayout,
  shouldProxyLinks,
  suffix,
  suffixOffset = 0,
  disableMentionFacetValidation,
  htmlSegments,
  pollParts,
}: RichTextProps) {
  const richText = useMemo(() => {
    if (!pollParts) {
      if (value instanceof RichTextAPI) {
        return value
      }
      const rt = new RichTextAPI({text: value})
      rt.detectFacetsWithoutResolution()
      return rt
    }
    /*
     * A poll post repeats its options as single-line facets. Keep the question
     * only; the facets share the same byte offsets, so they stay aligned.
     */
    const base =
      value instanceof RichTextAPI ? value : new RichTextAPI({text: value})
    const text = stripPollLines(base.text, pollParts)
    /*
     * The option lines carried their own facets. Keep only the ones still
     * inside the trimmed text so nothing points past the end of the string.
     */
    const maxBytes = new TextEncoder().encode(text).length
    const facets = base.facets?.filter(facet => facet.index.byteEnd <= maxBytes)
    return new RichTextAPI({text, facets})
  }, [value, pollParts])

  const t = useTheme()
  const {showToneIndicators} = useDeltasPreferences()
  const {fonts} = useAlf()
  const nativeFontScale = useNativeFontScale()
  const [nativeEmojiMeasurement, setNativeEmojiMeasurement] = useState<{
    fontSize: number
    width: number
    descender: number
  }>()
  const {facets} = richText
  const text = htmlSegments ? segmentsToText(htmlSegments) : richText.text
  const blocks = htmlSegments ? [] : codeBlocksIn(text)
  const emojiOnly = !htmlSegments && isOnlyEmojiRichText(richText)
  const fontSize =
    (flatten(style).fontSize ?? a.text_sm.fontSize) *
    (emojiOnly ? emojiMultiplier : 1)
  const plainStyles: StyleProp<TextStyle> = [
    style,
    emojiOnly ? {fontSize} : null,
    IS_NATIVE && isRTLText(text) ? {textAlign: 'right'} : null,
  ]
  const lastTouch = useRef<{x: number; y: number; time: number} | undefined>(
    undefined,
  )
  // Match against the whole text so facet boundaries cannot turn part of a word into an indicator.
  const toneIndicators =
    enableToneIndicators && showToneIndicators
      ? [
          ...text.matchAll(
            /(?<=^|[\s([*_~])\/([a-z]+)(?=$|\s|[.,!?;:)\]*_~]+(?=\s|$))/gi,
          ),
        ]
      : []

  // The selectable iOS text view emits fragment presses without touch coordinates.
  const onTouchStart: TextProps['onTouchStart'] =
    IS_IOS && selectable && toneIndicators.length
      ? event => {
          const {pageX, pageY} = event.nativeEvent
          if (Number.isFinite(pageX) && Number.isFinite(pageY)) {
            lastTouch.current = {x: pageX, y: pageY, time: Date.now()}
          }
        }
      : undefined
  function getTouchPoint() {
    const touch = lastTouch.current
    lastTouch.current = undefined
    if (touch && Date.now() - touch.time < 1000)
      return {x: touch.x, y: touch.y}
  }

  function renderToneIndicators(
    value: string,
    start: number,
    textStyle: StyleProp<TextStyle>,
  ): React.ReactNode {
    const children: React.ReactNode[] = []
    let offset = 0
    for (const match of toneIndicators) {
      const index = match.index - start
      const end = index + match[0].length
      const indicator = match[1].toLowerCase()
      if (
        index < 0 ||
        end > value.length ||
        !Object.hasOwn(TONE_INDICATORS, indicator)
      )
        continue
      children.push(value.slice(offset, index))
      children.push(
        <ToneIndicator
          key={match.index}
          indicator={indicator as keyof typeof TONE_INDICATORS}
          text={match[0]}
          style={textStyle}
          selectable={selectable}
          getTouchPoint={getTouchPoint}
        />,
      )
      offset = end
    }
    if (!children.length) return value
    children.push(value.slice(offset))
    return children
  }

  const suffixStyles =
    suffix && suffixOffset
      ? android({paddingBottom: suffixOffset, marginBottom: -suffixOffset})
      : null
  const interactiveStyles = [plainStyles, interactiveStyle]
  const scaledFontSize = fontSize * fonts.scaleMultiplier
  const nativeEmojiFontSize = scaledFontSize * nativeFontScale
  const customEmojiSize = IS_NATIVE
    ? nativeEmojiMeasurement?.fontSize === nativeEmojiFontSize
      ? nativeEmojiMeasurement.width
      : nativeEmojiFontSize
    : scaledFontSize

  if (!facets?.length && !htmlSegments && !blocks.length) {
    return (
      <Text
        emoji
        selectable={selectable}
        testID={testID}
        style={[plainStyles, suffixStyles]}
        numberOfLines={emojiOnly ? undefined : numberOfLines}
        onLayout={onLayout}
        onTextLayout={onTextLayout}
        onTouchStart={onTouchStart}
        dataSet={WORD_WRAP}>
        {renderToneIndicators(text, 0, plainStyles)}
        {suffix ? NBSP : null}
        {suffix}
      </Text>
    )
  }

  const els = []
  const codeBlockIndices = new Set<number>()
  let key = 0
  if (htmlSegments) {
    const mentionDids = new Map<string, string>()
    for (const segment of richText.segments()) {
      if (
        segment.mention &&
        bsky.matches(app.bsky.richtext.facet.mention, segment.mention)
      ) {
        mentionDids.set(segment.text, segment.mention.did)
      }
    }
    let offset = 0
    for (const segment of htmlSegments) {
      const start = offset
      offset += segment.text.length
      const did =
        segment.mention && (segment.did ?? mentionDids.get(segment.text))
      const canShowTone =
        !segment.code && !segment.link && !segment.mention && !segment.tag
      if (!disableLinks && did) {
        els.push(
          <ProfileHoverCard key={key} did={did}>
            <InlineLinkText
              selectable={selectable}
              to={`/profile/${did}`}
              style={interactiveStyles}
              // @ts-expect-error TODO
              dataSet={WORD_WRAP}
              shouldProxy={shouldProxyLinks}
              onPress={onLinkPress}>
              {segment.text}
            </InlineLinkText>
          </ProfileHoverCard>,
        )
      } else if (!disableLinks && segment.link) {
        els.push(
          <InlineLinkText
            selectable={selectable}
            key={key}
            to={segment.link}
            style={interactiveStyles}
            // @ts-expect-error TODO
            dataSet={WORD_WRAP}
            shareOnLongPress
            shouldProxy={shouldProxyLinks}
            onPress={onLinkPress}
            emoji>
            {segment.text}
          </InlineLinkText>,
        )
      } else if (!disableLinks && enableTags && segment.tag) {
        els.push(
          <RichTextTag
            key={key}
            display={segment.text}
            tag={segment.tag}
            textStyle={interactiveStyles}
            authorHandle={authorHandle}
          />,
        )
      } else if (
        segment.bold ||
        segment.italic ||
        segment.underline ||
        segment.strike ||
        segment.code ||
        segment.quote
      ) {
        const segmentStyle: StyleProp<TextStyle> = [
          plainStyles,
          segment.bold && a.font_bold,
          segment.italic && a.italic,
          segment.underline && a.underline,
          segment.strike && a.strike_through,
          segment.quote && t.atoms.text_contrast_medium,
          segment.code && {
            fontFamily: IS_ANDROID ? 'monospace' : 'Courier New',
          },
        ]
        els.push(
          <Text key={key} emoji selectable={selectable} style={segmentStyle}>
            {canShowTone
              ? renderToneIndicators(segment.text, start, segmentStyle)
              : segment.text}
          </Text>,
        )
      } else {
        els.push(
          canShowTone
            ? renderToneIndicators(segment.text, start, plainStyles)
            : segment.text,
        )
      }
      key++
    }
    if (htmlSegments.some(segment => segment.quote)) {
      const lineHeight = flatten([a.leading_snug, style]).lineHeight ?? 1.3
      const scaledLineHeight =
        (lineHeight <= 2 ? fontSize * lineHeight : lineHeight) *
        fonts.scaleMultiplier *
        (IS_NATIVE ? nativeFontScale : 1)
      const groups: {
        quote: boolean
        children: React.ReactNode[]
        spacing: number
      }[] = []
      let spacing = 0
      for (let i = 0; i < htmlSegments.length; i++) {
        const segment = htmlSegments[i]
        const previous = htmlSegments[i - 1]
        const next = htmlSegments[i + 1]
        if (
          /^\n+$/.test(segment.text) &&
          previous &&
          next &&
          !!previous.quote !== !!next.quote
        ) {
          spacing = Math.max(0, segment.text.length - 1) * scaledLineHeight
          continue
        }
        const quote = !!segment.quote
        let group = groups[groups.length - 1]
        if (!group || group.quote !== quote || spacing) {
          group = {quote, children: [], spacing}
          groups.push(group)
          spacing = 0
        }
        group.children.push(els[i])
      }
      return (
        <View
          testID={testID}
          onLayout={onLayout}
          style={
            numberOfLines
              ? {maxHeight: numberOfLines * scaledLineHeight, overflow: 'hidden'}
              : undefined
          }>
          {groups.map((group, index) => (
            <View
              key={index}
              style={[
                {marginTop: group.spacing},
                group.quote && {
                  borderLeftWidth: 3,
                  borderLeftColor: t.palette.contrast_300,
                  paddingLeft: 12,
                },
              ]}>
              <Text
                emoji
                selectable={selectable}
                style={[plainStyles, index === groups.length - 1 && suffixStyles]}
                onTextLayout={onTextLayout}
                onTouchStart={onTouchStart}
                dataSet={WORD_WRAP}>
                {group.children}
                {index === groups.length - 1 && suffix ? ' ' : null}
                {index === groups.length - 1 ? suffix : null}
              </Text>
            </View>
          ))}
        </View>
      )
    }
  } else {
    const pieces = withCodeBlocks(richText, blocks)
    const formatStyles = (kinds: Kind[]): StyleProp<TextStyle> => [
      kinds.includes('bold') && a.font_bold,
      kinds.includes('italic') && a.italic,
      kinds.includes('strikethrough') && a.strike_through,
      kinds.includes('code') && {
        fontFamily: IS_ANDROID ? 'monospace' : 'Courier New',
        backgroundColor: t.palette.contrast_25,
      },
    ]
    for (let i = 0; i < pieces.length; i++) {
      const original = pieces[i]
      let text = original.text
      const leadingNewline = pieces[i - 1]?.block && text.startsWith('\n')
      if (leadingNewline) text = text.slice(1)
      if (pieces[i + 1]?.block) text = text.replace(/\n$/, '')
      const segment = text === original.text ? original : {...original, text}
      if (!segment.text && !segment.block) continue
      if (segment.block) {
        codeBlockIndices.add(els.length)
        els.push(
          <HighlightedCode
            key={key++}
            code={segment.block.code}
            language={segment.block.language}
            style={plainStyles}
            selectable={selectable}
          />,
        )
        continue
      }
      if (segment.spoiler !== undefined) {
        const group = [segment]
        while (pieces[i + 1]?.spoiler === segment.spoiler) {
          group.push(pieces[++i])
        }
        els.push(
          <Spoiler
            key={`${richText.text}:${segment.start}`}
            style={plainStyles}
            selectable={selectable}>
            {revealed => (
              <Text
                accessibilityElementsHidden={!revealed}
                importantForAccessibility={revealed ? 'auto' : 'no-hide-descendants'}
                {...web({'aria-hidden': !revealed})}
                style={!revealed && {opacity: 0}}>
                {group.map(piece => (
                  <Text
                    key={piece.start}
                    emoji
                    style={[plainStyles, formatStyles(piece.kinds)]}>
                    {piece.text}
                  </Text>
                ))}
              </Text>
            )}
          </Spoiler>,
        )
        continue
      }
      // Code and spoilers are always literal, even if another client adds
      // interactive facets over them.
      const features = segment.kinds.includes('code') ? [] : segment.features
      const mention = features.find(feature =>
        bsky.isType(app.bsky.richtext.facet.mention, feature),
      )
      const link = features.find(feature =>
        bsky.isType(app.bsky.richtext.facet.link, feature),
      )
      const tag = features.find(feature =>
        bsky.isType(app.bsky.richtext.facet.tag, feature),
      )
      const bluemojiFeature = features.find(feature =>
        getBluemojiFacet(feature),
      )
      const bluemoji = getBluemojiFacet(bluemojiFeature)
      const formatting = formatStyles(segment.kinds)
      const pieceStyles = [interactiveStyles, formatting]
      if (
        mention &&
        (disableMentionFacetValidation ||
          bsky.matches(app.bsky.richtext.facet.mention, mention)) &&
        !disableLinks
      ) {
        els.push(
          <ProfileHoverCard key={key} did={mention.did}>
            <InlineLinkText
              selectable={selectable}
              to={`/profile/${mention.did}`}
              style={pieceStyles}
              // @ts-expect-error TODO
              dataSet={WORD_WRAP}
              shouldProxy={shouldProxyLinks}
              onPress={onLinkPress}>
              {segment.text}
            </InlineLinkText>
          </ProfileHoverCard>,
        )
      } else if (link && bsky.matches(app.bsky.richtext.facet.link, link)) {
        const isValidLink = URL_REGEX.test(link.uri)
        // Shortening a fragment would discard text at a formatting boundary.
        const split =
          pieces[i - 1]?.features.includes(link) ||
          pieces[i + 1]?.features.includes(link)
        const label = split ? segment.text : toShortUrl(segment.text)
        if (!isValidLink || disableLinks) {
          els.push(
            segment.kinds.length ? (
              <Text
                key={key}
                emoji
                selectable={selectable}
                style={[plainStyles, formatting]}>
                {label}
              </Text>
            ) : (
              label
            ),
          )
        } else {
          els.push(
            <InlineLinkText
              selectable={selectable}
              key={key}
              to={link.uri}
              style={pieceStyles}
              // @ts-expect-error TODO
              dataSet={WORD_WRAP}
              shareOnLongPress
              shouldProxy={shouldProxyLinks}
              onPress={onLinkPress}
              emoji>
              {label}
            </InlineLinkText>,
          )
        }
      } else if (
        !disableLinks &&
        enableTags &&
        tag &&
        bsky.matches(app.bsky.richtext.facet.tag, tag)
      ) {
        els.push(
          <RichTextTag
            key={key}
            display={segment.text}
            tag={tag.tag}
            textStyle={pieceStyles}
            authorHandle={authorHandle}
          />,
        )
      } else if (
        bluemoji &&
        bluemojiFeature &&
        !pieces.some(
          piece =>
            (piece.spoiler !== undefined || piece.kinds.includes('code')) &&
            piece.features.includes(bluemojiFeature),
        )
      ) {
        // An emoji is one attachment, even when formatting splits its alias.
        let fallbackText = segment.text
        while (pieces[i + 1]?.features.includes(bluemojiFeature)) {
          fallbackText += pieces[++i].text
        }
        els.push(
          <InlineBluemoji
            key={key}
            interactive={enableEmojiDetails}
            claim={bluemoji}
            fallbackText={fallbackText}
            size={customEmojiSize}
            baselineOffset={
              IS_NATIVE &&
              nativeEmojiMeasurement?.fontSize === nativeEmojiFontSize
                ? nativeEmojiMeasurement.descender
                : undefined
            }
          />,
        )
      } else {
        const content =
          segment.kinds.includes('code') || mention || link || tag || bluemoji
            ? segment.text
            : renderToneIndicators(
                segment.text,
                segment.start + (leadingNewline ? 1 : 0),
                [plainStyles, formatting],
              )
        els.push(
          segment.kinds.length ? (
            <Text
              key={key}
              emoji
              selectable={selectable}
              style={[plainStyles, formatting]}>
              {content}
            </Text>
          ) : (
            content
          ),
        )
      }
      key++
    }
  }

  const lineHeight = flatten([a.leading_snug, style]).lineHeight ?? 1.3
  const scaledLineHeight =
    (lineHeight <= 2 ? fontSize * lineHeight : lineHeight) *
    fonts.scaleMultiplier *
    (IS_NATIVE ? nativeFontScale : 1)
  const groups: {block: boolean; children: React.ReactNode[]}[] = []
  if (codeBlockIndices.size) {
    els.forEach((element, index) => {
      const block = codeBlockIndices.has(index)
      let group = groups[groups.length - 1]
      if (!group || group.block !== block || block) {
        group = {block, children: []}
        groups.push(group)
      }
      group.children.push(element)
    })
  }
  const content = codeBlockIndices.size ? (
    <View
      testID={testID}
      onLayout={onLayout}
      style={
        numberOfLines
          ? {maxHeight: numberOfLines * scaledLineHeight, overflow: 'hidden'}
          : undefined
      }>
      {groups.map((group, index) =>
        group.block ? (
          <View
            key={index}
            testID="codeBlock"
            style={{
              backgroundColor: t.palette.contrast_25,
              borderRadius: 6,
              padding: 12,
            }}>
            {group.children}
          </View>
        ) : (
          <Text
            key={index}
            emoji
            selectable={selectable}
            style={plainStyles}
            onTextLayout={onTextLayout}
            onTouchStart={onTouchStart}
            dataSet={WORD_WRAP}>
            {group.children}
            {index === groups.length - 1 && suffix ? ' ' : null}
            {index === groups.length - 1 ? suffix : null}
          </Text>
        ),
      )}
      {suffix && groups[groups.length - 1]?.block ? (
        <Text emoji selectable={selectable} style={[plainStyles, suffixStyles]}>
          {suffix}
        </Text>
      ) : null}
    </View>
  ) : (
    <Text
      emoji
      selectable={selectable}
      testID={testID}
      style={[plainStyles, suffixStyles]}
      numberOfLines={emojiOnly ? undefined : numberOfLines}
      onLayout={onLayout}
      onTextLayout={onTextLayout}
      onTouchStart={onTouchStart}
      dataSet={WORD_WRAP}>
      {els}
      {suffix ? NBSP : null}
      {suffix}
    </Text>
  )
  if (
    !IS_NATIVE ||
    !facets?.some(facet => facet.features.some(getBluemojiFacet))
  )
    return content

  /*
   * Native emoji fonts can draw a glyph wider than its nominal font size.
   * Measuring its advance also includes the system's accessibility font scale.
   * Opacity hides color emoji, which ignore a transparent text color.
   */
  return (
    <>
      {content}
      <NativeText
        testID="nativeEmojiMeasurement"
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        allowFontScaling
        numberOfLines={1}
        style={{
          position: 'absolute',
          pointerEvents: 'none',
          opacity: 0,
          width: 10000,
          fontSize: scaledFontSize,
          includeFontPadding: false,
        }}
        onTextLayout={event => {
          const line = event.nativeEvent.lines[0]
          const width = line?.width
          const descender = line?.descender
          if (!width || !Number.isFinite(width)) return
          if (!Number.isFinite(descender) || descender < 0) return
          setNativeEmojiMeasurement(previous =>
            previous?.fontSize === nativeEmojiFontSize &&
            previous.width === width &&
            previous.descender === descender
              ? previous
              : {fontSize: nativeEmojiFontSize, width, descender},
          )
        }}>
        😀
      </NativeText>
    </>
  )
}

type CodePiece = Piece & {block?: CodeBlock}

/** Replace fenced source ranges, retaining the original facet positions outside. */
function withCodeBlocks(
  richText: RichTextAPI,
  candidates: CodeBlock[],
): CodePiece[] {
  const pieces = piecesOf(richText.text, richText.facets)
  const facetedBlocks: CodeBlock[] = []
  for (let i = 0; i < pieces.length; i++) {
    const first = pieces[i]
    if (!first.kinds.includes('code') || first.spoiler !== undefined) continue
    let end = first.end
    while (
      pieces[i + 1]?.start === end &&
      pieces[i + 1].kinds.includes('code') &&
      pieces[i + 1].spoiler === undefined
    ) {
      end = pieces[++i].end
    }
    const code = richText.text.slice(first.start, end)
    if (
      code.includes('\n') &&
      (first.start === 0 || richText.text[first.start - 1] === '\n') &&
      (end === richText.text.length ||
        richText.text[end] === '\n' ||
        code.endsWith('\n')) &&
      !candidates.some(block => block.start < end && first.start < block.end)
    ) {
      facetedBlocks.push({start: first.start, end, code, language: ''})
    }
  }
  candidates = [...candidates, ...facetedBlocks].sort((a, b) => a.start - b.start)
  const spoilers = richText.facets?.filter(facet =>
    facet.features.some(feature => kindOf(feature) === 'spoiler'),
  )
  // Check the original facets: another format may hide an overlapping marker.
  const blocks = !spoilers?.length
    ? candidates
    : candidates.filter(block => {
        const start = richText.unicodeText.utf16IndexToUtf8Index(block.start)
        const end = richText.unicodeText.utf16IndexToUtf8Index(block.end)
        return !spoilers.some(
          facet => facet.index.byteStart < end && start < facet.index.byteEnd,
        )
      })
  if (!blocks.length) return pieces
  const result: CodePiece[] = []
  for (const piece of pieces) {
    let start = piece.start
    for (const block of blocks) {
      if (block.end <= start) continue
      if (block.start >= piece.end) break
      if (start < block.start) {
        result.push({
          ...piece,
          start,
          end: block.start,
          text: piece.text.slice(
            start - piece.start,
            block.start - piece.start,
          ),
        })
      }
      start = Math.max(start, block.end)
    }
    if (start < piece.end) {
      result.push({
        ...piece,
        start,
        text: piece.text.slice(start - piece.start),
      })
    }
  }
  for (const block of blocks) {
    result.push({
      ...block,
      block,
      text: block.code,
      kinds: ['code'],
      // Retain feature identity for split labels and emoji crossing a boundary.
      features: [
        ...new Set(
          pieces
            .filter(piece => piece.start < block.end && block.start < piece.end)
            .flatMap(piece => piece.features),
        ),
      ],
    })
  }
  return result.sort((left, right) => left.start - right.start)
}

function Spoiler({
  children,
  style,
  selectable,
}: Pick<TextProps, 'style' | 'selectable'> & {
  children: (revealed: boolean) => React.ReactNode
}) {
  const {t} = useLingui()
  const theme = useTheme()
  const [revealed, setRevealed] = useState(false)
  return (
    <Text
      emoji
      accessible
      accessibilityRole="button"
      accessibilityLabel={revealed ? undefined : t`Reveal spoiler`}
      accessibilityHint={revealed ? t`Hide spoiler` : t`Shows hidden text`}
      accessibilityState={{expanded: revealed}}
      selectable={revealed && selectable}
      style={[
        style,
        {
          backgroundColor: theme.palette.contrast_100,
          borderRadius: 3,
        },
        !revealed && web({userSelect: 'none'}),
      ]}
      {...web({
        tabIndex: 0,
        onKeyDown: (event: React.KeyboardEvent) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          event.stopPropagation()
          if (!event.repeat) setRevealed(value => !value)
        },
      })}
      onPress={event => {
        event.preventDefault()
        event.stopPropagation()
        setRevealed(value => !value)
      }}>
      {children(revealed)}
    </Text>
  )
}
