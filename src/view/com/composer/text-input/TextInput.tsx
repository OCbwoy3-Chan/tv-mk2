import {
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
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
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'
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
  /** The last non-empty selection, the text it was on, and when it ended. */
  const selectedRange = useRef<
    {selection: Selection; text: string; collapsedAt: number} | undefined
  >(undefined)
  const theme = useTheme()
  const [autocompletePrefix, setAutocompletePrefix] = useState('')
  const prevLength = useRef(richtext.length)
  const prevText = useRef(richtext.text)

  useImperativeHandle(ref, () => ({
    focus: () => textInput.current?.focus(),
    blur: () => {
      textInput.current?.blur()
    },
    getCursorPosition: () => undefined, // Not implemented on native
    maybeClosePopup: () => false, // Not needed on native
  }))

  const pastSuggestedUris = useRef(initialLinkUris(richtext))
  const prevDetectedUris = useRef(new Map<string, LinkFacetMatch>())
  const onChangeText = useCallback(
    async (newText: string) => {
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
      const ranges = [textInputSelection.current]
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

      const newRt = new RichText({text: newText})
      newRt.detectFacetsWithoutResolution()

      applyMarkdownLinkFacets(newRt)
      applyFacetSyntax(newRt)
      setRichText(newRt)

      // NOTE: BinaryFiddler
      // onChangeText happens before onSelectionChange, cursorPos is out of bound if the user deletes characters,
      const cursorPos = textInputSelection.current?.start ?? 0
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
      prevLength.current = newText.length
      prevText.current = newText
    },
    [setRichText, autocompletePrefix, onPhotoPasted, onNewLink],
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
          selection,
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
          textInputSelection.current?.start || 0,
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

  const resolvedHandles = useResolvedMentionHandles(richtext)
  const textDecorated = useMemo(() => {
    const removalIndices = getFacetSyntaxRemovalIndices(richtext)
    let start = 0
    return Array.from(richtext.segments()).map((segment, i) => {
      const handle = segment.mention?.did
      const linked =
        segment.facet &&
        (!handle ||
          handle.startsWith('did:') ||
          resolvedHandles.includes(handle.toLowerCase()))
      const color = linked ? t.atoms.text_link.color : t.atoms.text.color
      const segmentStart = start
      start += segment.text.length
      return (
        <RNText
          key={i}
          style={[
            inputTextStyle,
            {
              color,
              marginTop: -1,
            },
          ]}>
          <SyntaxText
            text={segment.text}
            start={segmentStart}
            removalIndices={removalIndices}
            color={color}
          />
        </RNText>
      )
    })
  }, [t, richtext, inputTextStyle, resolvedHandles])

  return (
    <View style={[a.flex_1, a.pl_md, hasRightPadding && a.pr_4xl]}>
      {header}
      <TextInputWrapper
        onPaste={onPaste}
        style={header ? a.flex_shrink : undefined}>
        <RNTextInput
          testID="composerTextInput"
          ref={textInput}
          onChangeText={(newText: string) => void onChangeText(newText)}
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
              textAlignVertical: 'top',
              minHeight: 60,
              includeFontPadding: false,
            },
            {
              borderWidth: 1,
              borderColor: 'transparent',
            },
            props.style,
          ]}>
          {textDecorated}
        </RNTextInput>
      </TextInputWrapper>
      <Autocomplete
        prefix={autocompletePrefix}
        onSelect={onSelectAutocompleteItem}
      />
    </View>
  )
}
