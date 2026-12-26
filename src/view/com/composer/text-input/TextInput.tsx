import {
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  PixelRatio,
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputSelectionChangeEvent,
  View,
} from 'react-native'
import {type PasteEventPayload, TextInputWrapper} from 'expo-paste-input'
import {RichText} from '@bsky/sdk/richtext'
import {useLingui} from '@lingui/react/macro'

import {IMAGE_SIZE_CONFIG_POSTS} from '#/lib/constants'
import {downloadAndResize} from '#/lib/media/manip'
import {isUriImage} from '#/lib/media/util'
import {maskPastedLink} from '#/lib/strings/masked-link-paste'
import {getMentionAt, insertMentionAt} from '#/lib/strings/mention-manip'
import {
  applyFacetSyntax,
  applyMarkdownLinkFacets,
  getFacetSyntaxRemovalIndices,
} from '#/lib/strings/rich-text-manip'
import {untrackedInsertion} from '#/lib/strings/trackers'
import {useTheme} from '#/lib/ThemeContext'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {
  initialLinkUris,
  type LinkFacetMatch,
  suggestLinkCardUri,
} from '#/view/com/composer/text-input/text-input-util'
import {atoms as a, useAlf, utils} from '#/alf'
import {normalizeTextStyles} from '#/alf/typography'
import {SyntaxText} from '#/components/Composer/SyntaxText'
import {useResolvedMentionHandles} from '#/components/Composer/useResolvedMentionHandles'
import {IS_ANDROID} from '#/env'
import {InlineBluemoji} from '#/features/bluemoji/InlineBluemoji'
import {NativeComposerEmoji} from '#/features/bluemoji/NativeComposerEmoji'
import {NativeComposerLayout} from '#/features/bluemoji/NativeComposerLayout'
import {
  applyNativeEmojiEditWithSelection,
  nativeToRaw,
  projectNativeEmoji,
  rawToNative,
} from '#/features/bluemoji/nativeEditor'
import {useComposerBluemojiItems} from '#/features/bluemoji/useComposerItems'
import {getBluemojiImage, getBluemojiModeration} from '#/features/bluemoji/util'
import {TILES_AVAILABLE} from '#/features/tiles/availability'
import {findTileUris, withoutTileUri} from '#/features/tiles/detect'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'
import {FormattingPreview} from './FormattingPreview'
import {Autocomplete} from './mobile/Autocomplete'
import {type TextInputProps} from './TextInput.types'

interface Selection {
  start: number
  end: number
}

export function TextInput({
  ref,
  header,
  richtext,
  bluemoji,
  bluemojiRepo,
  onSelectBluemoji: _onSelectBluemoji,
  placeholder,
  hasRightPadding,
  setRichText,
  onPhotoPasted,
  onNewLink,
  onError,
  canAddPost: _canAddPost,
  canMovePostUp: _canMovePostUp,
  canMovePostDown: _canMovePostDown,
  onBackspaceEmpty,
  onAddPost: _onAddPost,
  onMovePost: _onMovePost,
  onFocusPost: _onFocusPost,
  ...props
}: TextInputProps) {
  const {t: l} = useLingui()
  const {theme: t, fonts} = useAlf()
  const textInput = useRef<React.ComponentRef<typeof RNTextInput>>(null)
  const textInputSelection = useRef<Selection>({start: 0, end: 0})
  const items = useComposerBluemojiItems(richtext, bluemoji, bluemojiRepo)
  const moderationOpts = useModerationOpts()
  const verifiedItems = new Map(
    [...items].filter(
      ([, item]) =>
        getBluemojiImage(item) &&
        getBluemojiModeration(item, moderationOpts) === 'ignore',
    ),
  )
  const projection = projectNativeEmoji(richtext, verifiedItems)
  const projectionRef = useRef(projection)
  const pendingSelection = useRef<Selection | null>(null)
  useLayoutEffect(() => {
    const previous = projectionRef.current
    const selection = pendingSelection.current ?? {
      start: nativeToRaw(previous, textInputSelection.current.start),
      end: nativeToRaw(previous, textInputSelection.current.end),
    }
    projectionRef.current = projection
    if (
      pendingSelection.current ||
      (previous.text !== projection.text && previous.raw === projection.raw)
    ) {
      const next = {
        start: rawToNative(projection, selection.start),
        end: rawToNative(projection, selection.end),
      }
      textInputSelection.current = next
      textInput.current?.setNativeProps({selection: next})
    }
    pendingSelection.current = null
  }, [projection])
  /** The last non-empty selection, the text it was on, and when it ended. */
  const selectedRange = useRef<
    {selection: Selection; text: string; collapsedAt: number} | undefined
  >(undefined)
  const theme = useTheme()
  const [autocompletePrefix, setAutocompletePrefix] = useState('')
  const prevLength = useRef(richtext.length)
  const prevText = useRef(richtext.text)

  useImperativeHandle(ref, () => ({
    insertText: text => {
      const previous = projectionRef.current
      const start = nativeToRaw(previous, textInputSelection.current.start)
      const end = nativeToRaw(previous, textInputSelection.current.end)
      const nextText =
        previous.raw.slice(0, start) + text + previous.raw.slice(end)
      const cursor = start + text.length
      pendingSelection.current = {start: cursor, end: cursor}
      void onChangeText(nextText)
      textInput.current?.focus()
    },
    focus: () => textInput.current?.focus(),
    blur: () => {
      textInput.current?.blur()
    },
    getCursorPosition: () => undefined, // Not implemented on native
    maybeClosePopup: () => false, // Not needed on native
  }))

  const pastSuggestedUris = useRef(initialLinkUris(richtext))
  const prevDetectedUris = useRef(new Map<string, LinkFacetMatch>())
  const seenTileUris = useRef(new Set<string>())
  const onChangeText = useCallback(
    async (newText: string, editCursor?: number) => {
      const originalLength = newText.length
      const current = projectionRef.current
      const rawSelection = {
        start: nativeToRaw(current, textInputSelection.current.start),
        end: nativeToRaw(current, textInputSelection.current.end),
      }
      const mayBePaste = newText.length > prevLength.current + 1

      // Pasted links go in without their tracking params
      newText = untrackedInsertion(prevText.current, newText)

      /*
       * A link pasted over selected words becomes a masked link. Depending
       * on the platform, the paste's selection events can arrive before its
       * text change, collapsing the selection first, so the last selected
       * range on this text is tried too if it was only just collapsed.
       */
      const lastRange = selectedRange.current
      const ranges = [rawSelection]
      if (
        lastRange &&
        lastRange.text === prevText.current &&
        Date.now() - lastRange.collapsedAt < 1000
      ) {
        ranges.push(lastRange.selection)
      }
      for (const range of ranges) {
        const masked = maskPastedLink(prevText.current, newText, range)
        if (masked !== newText) {
          newText = masked
          break
        }
      }
      selectedRange.current = undefined
      /*
       * EUROSKY: a tile at-URI in the text (pasted, in all likelihood)
       * attaches the tile as the embed; facet detection never sees at-URIs.
       * A pasted URI stays out of the text, as on web: the card says what
       * it would. A URI that leaves the text may be attached again later.
       */
      for (const seen of seenTileUris.current) {
        if (!newText.includes(seen)) seenTileUris.current.delete(seen)
      }
      for (const tileUri of TILES_AVAILABLE ? findTileUris(newText) : []) {
        if (seenTileUris.current.has(tileUri)) continue
        seenTileUris.current.add(tileUri)
        onNewLink?.(tileUri)
        if (newText.trim() === tileUri || mayBePaste) {
          newText = withoutTileUri(newText, tileUri)
          break
        }
      }

      if (editCursor !== undefined && newText.length !== originalLength) {
        const cursor = editCursor + newText.length - originalLength
        pendingSelection.current = {start: cursor, end: cursor}
      }

      const newRt = new RichText({text: newText})
      newRt.detectFacetsWithoutResolution()

      applyMarkdownLinkFacets(newRt)
      applyFacetSyntax(newRt)
      prevLength.current = newText.length
      prevText.current = newText
      projectionRef.current = projectNativeEmoji(newRt, verifiedItems)
      setRichText(newRt)

      // NOTE: BinaryFiddler
      // onChangeText happens before onSelectionChange, cursorPos is out of bound if the user deletes characters,
      const cursorPos = rawSelection.start
      const prefix = getMentionAt(newText, Math.min(cursorPos, newText.length))

      if (prefix) {
        setAutocompletePrefix(prefix.value)
      } else if (autocompletePrefix) {
        setAutocompletePrefix('')
      }

      const nextDetectedUris = new Map<string, LinkFacetMatch>()
      if (newRt.facets) {
        for (const facet of newRt.facets) {
          for (const feature of facet.features) {
            if (bsky.isType(app.bsky.richtext.facet.link, feature)) {
              if (isUriImage(feature.uri)) {
                const res = await downloadAndResize({
                  uri: feature.uri,
                  ...IMAGE_SIZE_CONFIG_POSTS,
                  timeout: 15e3,
                })

                if (res !== undefined) {
                  onPhotoPasted(res.path)
                }
              } else {
                nextDetectedUris.set(feature.uri, {facet, rt: newRt})
              }
            }
          }
        }
      }
      const suggestedUri = suggestLinkCardUri(
        mayBePaste,
        nextDetectedUris,
        prevDetectedUris.current,
        pastSuggestedUris.current,
      )
      prevDetectedUris.current = nextDetectedUris
      if (suggestedUri) {
        onNewLink(suggestedUri)
      }
    },
    [setRichText, autocompletePrefix, onPhotoPasted, onNewLink, verifiedItems],
  )

  const onPaste = useCallback(
    (payload: PasteEventPayload) => {
      if (payload.type === 'unsupported') {
        onError(l`Unsupported clipboard content`)
        return
      }

      if (payload.type === 'images') {
        for (const uri of payload.uris) {
          if (isUriImage(uri)) {
            onPhotoPasted(uri)
          }
        }
      }
    },
    [l, onError, onPhotoPasted],
  )

  const onSelectionChange = useCallback(
    (evt: TextInputSelectionChangeEvent) => {
      // NOTE we track the input selection using a ref to avoid excessive renders -prf
      const selection = evt.nativeEvent.selection
      const previous = textInputSelection.current
      if (selection.start !== selection.end) {
        selectedRange.current = {
          selection: {
            start: nativeToRaw(projectionRef.current, selection.start),
            end: nativeToRaw(projectionRef.current, selection.end),
          },
          text: prevText.current,
          collapsedAt: Infinity,
        }
      } else if (
        previous.start !== previous.end &&
        selectedRange.current?.collapsedAt === Infinity
      ) {
        selectedRange.current.collapsedAt = Date.now()
      }
      textInputSelection.current = selection
    },
    [textInputSelection],
  )

  const onSelectAutocompleteItem = useCallback(
    (item: string) => {
      void onChangeText(
        insertMentionAt(
          richtext.text,
          nativeToRaw(projectionRef.current, textInputSelection.current.start),
          item,
        ),
      )
      setAutocompletePrefix('')
    },
    [onChangeText, richtext, setAutocompletePrefix],
  )

  const inputTextStyle = useMemo(() => {
    const style = normalizeTextStyles(
      [a.text_lg, a.leading_snug, t.atoms.text],
      {
        fontScale: fonts.scaleMultiplier,
        fontFamily: fonts.family,
        fontLetterSpacing: fonts.letterSpacing,
        flags: {},
      },
    )

    /*
     * Android impl of `PasteInput` doesn't support the array syntax for `fontVariant`
     */
    if (IS_ANDROID) {
      style.fontVariant =
        typeof style.fontVariant === 'string'
          ? style.fontVariant
          : style.fontVariant?.join(' ')
    }
    return style
  }, [t, fonts])

  const emojiSize =
    (inputTextStyle.fontSize ?? a.text_lg.fontSize) * PixelRatio.getFontScale()
  const occurrences = new Map<string, number>()
  const emojiTokens = projection.tokens.map(token => {
    const occurrence = occurrences.get(token.item.uri) ?? 0
    occurrences.set(token.item.uri, occurrence + 1)
    return {token, id: `composer-emoji-${token.item.uri}-${occurrence}`}
  })
  const emojiLayout = JSON.stringify({
    text: projection.text,
    emojis: emojiTokens.map(({token, id}) => ({id, index: token.index})),
  })
  const resolvedHandles = useResolvedMentionHandles(richtext)
  const removalIndices = new Set(
    [...getFacetSyntaxRemovalIndices(richtext)].map(index =>
      rawToNative(projection, index),
    ),
  )
  let rawOffset = 0
  const textContent = [...richtext.segments()].map((segment, index) => {
    const start = rawToNative(projection, rawOffset)
    rawOffset += segment.text.length
    const end = rawToNative(projection, rawOffset)
    const linked =
      segment.facet &&
      (!segment.mention ||
        segment.mention.did.startsWith('did:') ||
        resolvedHandles.includes(segment.mention.did.toLowerCase()))
    const color = linked ? t.atoms.text_link.color : t.atoms.text.color
    return (
      <RNText key={index} style={{color}}>
        <SyntaxText
          text={projection.text.slice(start, end)}
          start={start}
          removalIndices={removalIndices}
          color={color}
        />
      </RNText>
    )
  })

  return (
    <View style={[a.flex_1, a.pl_md, hasRightPadding && a.pr_4xl]}>
      {header}
      <TextInputWrapper
        onPaste={onPaste}
        style={header ? a.flex_shrink : !autocompletePrefix && a.flex_1}>
        <View
          testID="composerTextInputContainer"
          collapsable={false}
          style={[!autocompletePrefix && a.flex_1, props.style]}>
          {emojiTokens.map(({token, id}) => (
            <NativeComposerEmoji
              key={id}
              nativeID={id}
              collapsable={false}
              testID={`composerEmojiPosition-${token.index}`}
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: emojiSize,
                height: emojiSize,
              }}>
              <InlineBluemoji
                interactive={false}
                claim={{
                  did: token.item.did,
                  name: token.item.record.name,
                  record: {uri: token.item.uri, cid: token.item.cid},
                }}
                fallbackText=""
                size={emojiSize}
                baselineOffset={0}
              />
            </NativeComposerEmoji>
          ))}
          <RNTextInput
            testID="composerTextInput"
            ref={textInput}
            accessibilityValue={{text: richtext.text}}
            onChangeText={(newText: string) => {
              const edit = applyNativeEmojiEditWithSelection(
                projectionRef.current,
                newText,
                textInputSelection.current,
              )
              const next = projectNativeEmoji(
                new RichText({text: edit.raw}),
                verifiedItems,
              )
              if (next.text !== newText) {
                pendingSelection.current = {
                  start: edit.cursor,
                  end: edit.cursor,
                }
              }
              void onChangeText(edit.raw, edit.cursor)
            }}
            onSelectionChange={onSelectionChange}
            onKeyPress={({nativeEvent}) => {
              if (nativeEvent.key === 'Backspace' && prevText.current === '') {
                onBackspaceEmpty()
              }
            }}
            placeholder={placeholder}
            placeholderTextColor={t.atoms.text_contrast_low.color}
            keyboardAppearance={theme.colorScheme}
            autoFocus={props.autoFocus !== undefined ? props.autoFocus : true}
            allowFontScaling
            multiline
            textBreakStrategy="simple"
            scrollEnabled={false}
            // Note: should be the default value, but as of v1.104
            // it switched to "none" on Android
            autoCapitalize="sentences"
            selectionColor={utils.alpha(t.palette.primary_500, 0.4)}
            cursorColor={t.palette.primary_500}
            selectionHandleColor={t.palette.primary_500}
            {...props}
            style={[
              inputTextStyle,
              a.w_full,
              !autocompletePrefix && a.h_full,
              {
                padding: 0,
                textAlignVertical: 'top',
                minHeight: 60,
                includeFontPadding: false,
              },
              {
                borderWidth: 1,
                borderColor: 'transparent',
              },
            ]}>
            {textContent}
          </RNTextInput>
          <NativeComposerLayout
            testID="composerEmojiLayoutObserver"
            pointerEvents="none"
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{position: 'absolute', width: 0, height: 0, left: 0, top: 0}}
            emojiLayout={emojiLayout}
          />
        </View>
      </TextInputWrapper>
      <FormattingPreview richtext={richtext} />
      <Autocomplete
        prefix={autocompletePrefix}
        onSelect={onSelectAutocompleteItem}
      />
    </View>
  )
}
