import {useEffect, useImperativeHandle, useRef, useState} from 'react'
import {
  BackHandler,
  Keyboard,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native'
import {KeyboardAvoidingView} from 'react-native-keyboard-controller'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import {Image} from 'expo-image'
import {BottomSheetPortalProvider} from '@bsky.app/bottom-sheet'
import {RichText} from '@bsky/sdk/richtext'
import {Trans, useLingui} from '@lingui/react/macro'

import {MAX_GRAPHEME_LENGTH} from '#/lib/constants'
import {SHARP_CORNERS} from '#/lib/shapes'
import {getBridgedHtml} from '#/lib/strings/bridged-html'
import {
  applyFacetSyntax,
  applyMarkdownLinkFacets,
} from '#/lib/strings/rich-text-manip'
import {userStyle} from '#/lib/userstyles'
import {useDialogStateControlContext} from '#/state/dialogs'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {toPostLanguages} from '#/state/preferences/languages'
import {useProfileQuery} from '#/state/queries/profile'
import {useSession} from '#/state/session'
import {useComposerControls} from '#/state/shell/composer'
import {CharProgress} from '#/view/com/composer/char-progress/CharProgress'
import {type CancelRef} from '#/view/com/composer/Composer'
import {LabelsBtn} from '#/view/com/composer/labels/LabelsBtn'
import {ImageAltTextDialog} from '#/view/com/composer/photos/ImageAltTextDialog'
import {OpenCameraBtn} from '#/view/com/composer/photos/OpenCameraBtn'
import {SelectGifBtn} from '#/view/com/composer/photos/SelectGifBtn'
import {PostLanguageSelect} from '#/view/com/composer/select-language/PostLanguageSelect'
import {SelectMediaButton} from '#/view/com/composer/SelectMediaButton'
import {getShortenedLength} from '#/view/com/composer/state/composer'
import {TextInput} from '#/view/com/composer/text-input/TextInput'
import {type TextInputRef} from '#/view/com/composer/text-input/TextInput.types'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, tokens, useTheme} from '#/alf'
import {ActivityIndicator} from '#/components/ActivityIndicator'
import {Button, ButtonText} from '#/components/Button'
import {SpoofFediverseBtn} from '#/components/Composer/SpoofFediverseBtn'
import * as Dialog from '#/components/Dialog'
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {Embed} from '#/components/Post/Embed'
import * as Prompt from '#/components/Prompt'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {IS_ANDROID, IS_IOS, IS_IPAD, IS_LIQUID_GLASS, IS_NATIVE} from '#/env'
import {BluemojiPickerButton} from '#/features/bluemoji/Picker'
import {
  type BluemojiItem,
  type BluemojiRef,
  getBluemojiInsertionName,
} from '#/features/bluemoji/util'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'
import {EditInteractionSettingsBtn} from './EditInteractionSettingsBtn'
import {Hourglass} from './Hourglass'
import {
  EditNotConfirmedError,
  PostChangedError,
  useEditPostMutation,
} from './useEditPostMutation'
import {
  canAddSelfLabels,
  type EditableImage,
  formatTimeRemaining,
  getEditableImages,
  getEditableText,
  getEditTimeRemaining,
  getSelfLabels,
} from './util'

const IMAGE_GAP = 8

export function EditPostComposer({
  post,
  cancelRef,
}: {
  post: app.bsky.feed.defs.PostView
  cancelRef?: React.RefObject<CancelRef | null>
}) {
  const record = bsky.isType(app.bsky.feed.post, post.record)
    ? post.record
    : undefined
  if (!record) return null
  return <Inner post={post} record={record} cancelRef={cancelRef} />
}

function Inner({
  post,
  record,
  cancelRef,
}: {
  post: app.bsky.feed.defs.PostView
  record: app.bsky.feed.post.Main
  cancelRef?: React.RefObject<CancelRef | null>
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const ax = useAnalytics()
  const insets = useSafeAreaInsets()
  const {currentAccount} = useSession()
  const {data: profile} = useProfileQuery({did: currentAccount?.did})
  const {closeComposer} = useComposerControls()
  const {closeAllDialogs} = useDialogStateControlContext()
  const textInputRef = useRef<TextInputRef>(null)
  const discardPromptControl = Prompt.usePromptControl()
  const timeUpPromptControl = Prompt.usePromptControl()
  const {mutate: editPost, isPending} = useEditPostMutation()
  const [openedAt] = useState(() => Date.now())

  const [{initialText, initialBluemoji}] = useState(() => {
    const initialBluemoji: Record<string, BluemojiRef> = {}
    return {
      initialText: getEditableText(record, initialBluemoji),
      initialBluemoji,
    }
  })
  const [bluemoji, setBluemoji] = useState(initialBluemoji)
  const [initialBridgedText] = useState(() => getBridgedHtml(record))
  const [bridgedText, setBridgedText] = useState(initialBridgedText)
  const registerBluemoji = (item: BluemojiItem) => {
    const name = getBluemojiInsertionName(item, bluemoji)
    if (bluemoji[name]) return name
    setBluemoji(prev => ({
      ...prev,
      [name]: {
        did: item.did,
        name: item.record.name,
        record: {uri: item.uri, cid: item.cid},
      },
    }))
    return name
  }
  const [initialLangs] = useState(() => record.langs ?? [])
  const [initialImages] = useState(() => getEditableImages(post, record))
  const [richtext, setRichText] = useState(() => {
    // As the post composer prepares its initial text
    const rt = new RichText({text: initialText})
    rt.detectFacetsWithoutResolution()
    applyMarkdownLinkFacets(rt)
    applyFacetSyntax(rt)
    return rt
  })
  const [initialLabels] = useState(() => getSelfLabels(record))
  const [langs, setLangs] = useState(initialLangs)
  const [alts, setAlts] = useState(() => initialImages.map(image => image.alt))
  const [labels, setLabels] = useState(initialLabels)

  const timeRemaining = useTimeRemaining(post)
  const isTimeUp = timeRemaining === 0
  const isTimeRunningOut = timeRemaining <= 30e3

  const textChanged =
    richtext.text !== initialText ||
    Object.keys(bluemoji).some(
      name => !initialBluemoji[name] && richtext.text.includes(name),
    )
  const bridgedTextChanged = bridgedText !== initialBridgedText
  const langsChanged = langs.join(',') !== initialLangs.join(',')
  const altsChanged = alts.some((alt, i) => alt !== initialImages[i]?.alt)
  const labelsChanged = labels.some(label => !initialLabels.includes(label))
  const isChanged =
    textChanged || langsChanged || altsChanged || labelsChanged || bridgedTextChanged
  const graphemeLength = getShortenedLength(richtext)
  const hasContent = richtext.text.trim().length > 0 || !!record.embed
  const getSessionMetric = () => ({
    uri: post.uri,
    textChanged,
    langsChanged,
    altTextChanged: altsChanged,
    labelsAdded: labelsChanged,
    timeRemainingMs: getEditTimeRemaining(post),
    durationMs: Date.now() - openedAt,
  })
  const canSave =
    isChanged &&
    hasContent &&
    graphemeLength <= MAX_GRAPHEME_LENGTH &&
    !isTimeUp &&
    !isPending

  const hasHandledTimeUp = useRef(false)
  /*
   * On iOS the composer stays mounted while its sheet slides out, so make sure
   * the time running out meanwhile doesn't open the prompt on a closing sheet
   */
  const close = () => {
    hasHandledTimeUp.current = true
    closeComposer()
  }

  const cancel = () => {
    ax.metric('post:edit:cancel', getSessionMetric())
    close()
  }

  const onPressCancel = () => {
    if (isPending) return
    if (textInputRef.current?.maybeClosePopup()) return
    if (isChanged) {
      closeAllDialogs()
      Keyboard.dismiss()
      discardPromptControl.open()
    } else {
      cancel()
    }
  }

  // The edit composer can't be minimized, so minimizing goes through cancel
  useImperativeHandle(cancelRef, () => ({
    onPressCancel,
    onPressMinimize: onPressCancel,
  }))

  useEffect(() => {
    if (!IS_ANDROID) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (closeAllDialogs()) return true
      onPressCancel()
      return true
    })
    return () => sub.remove()
  })

  useEffect(() => {
    if (!isTimeUp || isPending || hasHandledTimeUp.current) return
    hasHandledTimeUp.current = true
    ax.metric('post:edit:timeUp', getSessionMetric())
    closeAllDialogs()
    Keyboard.dismiss()
    timeUpPromptControl.open()
  }, [
    ax,
    getSessionMetric,
    isTimeUp,
    isPending,
    closeAllDialogs,
    timeUpPromptControl,
  ])

  const onPressSave = () => {
    if (!canSave) return
    // Saving waits for the AppView, so take the timings from when Save was
    // pressed
    const sessionMetric = getSessionMetric()
    editPost(
      {
        post,
        richtext: textChanged ? richtext : undefined,
        bluemoji,
        bridgedText: bridgedTextChanged ? bridgedText ?? null : undefined,
        langs,
        alts,
        labels,
      },
      {
        onSuccess: () => {
          ax.metric('post:edit:save', sessionMetric)
          Toast.show(l`Your post was edited`, {type: 'success'})
          close()
        },
        onError: err => {
          ax.metric('post:edit:error', {
            ...sessionMetric,
            reason:
              err instanceof PostChangedError
                ? 'PostChanged'
                : err instanceof EditNotConfirmedError
                  ? 'NotConfirmed'
                  : 'Unknown',
          })
          if (err instanceof PostChangedError) {
            Toast.show(
              l`This post changed since you started editing it. Close the editor and try again.`,
              {type: 'error'},
            )
          } else if (err instanceof EditNotConfirmedError) {
            Toast.show(
              l`We couldn’t confirm your edit went through. Refresh in a moment to check whether it saved.`,
              {type: 'warning'},
            )
            close()
          } else {
            Toast.show(l`Something went wrong. Please try again.`, {
              type: 'error',
            })
          }
        },
      },
    )
  }

  const hasImages = initialImages.length > 0
  /*
   * With images, only the images can change, so they're shown as editable
   * thumbnails and the rest of the embed (a quoted post) as it is.
   */
  const readOnlyEmbed = hasImagesEmbed(post.embed)
    ? getQuoteEmbed(post.embed)
    : post.embed

  return (
    <BottomSheetPortalProvider>
      <KeyboardAvoidingView
        testID="editPostView"
        behavior={IS_IOS ? 'padding' : 'height'}
        keyboardVerticalOffset={useKeyboardVerticalOffset()}
        automaticOffset={IS_IPAD}
        style={[a.flex_1, userStyle('wsky-composer')]}>
        <View
          style={[
            a.flex_1,
            {
              paddingTop: IS_ANDROID || IS_IPAD ? insets.top : 0,
              paddingBottom: insets.bottom,
            },
          ]}
          aria-modal
          accessibilityViewIsModal>
          <View
            style={[
              a.flex_row,
              a.align_center,
              a.gap_sm,
              IS_LIQUID_GLASS ? [a.px_lg, a.pt_lg, a.pb_md] : [a.p_sm],
              userStyle('wsky-composer__topbar'),
            ]}>
            <Button
              label={l`Cancel`}
              variant="ghost"
              color="primary"
              shape="default"
              size="small"
              style={[{paddingLeft: 7, paddingRight: 7}]}
              hoverStyle={[a.bg_transparent, {opacity: 0.5}]}
              onPress={onPressCancel}
              disabled={isPending}
              accessibilityHint={l`Closes the editor and discards your changes`}>
              <ButtonText style={[a.text_md]} maxFontSizeMultiplier={2}>
                <Trans>Cancel</Trans>
              </ButtonText>
            </Button>
            <View style={a.flex_1} />
            <View style={[a.flex_row, a.align_center, a.gap_md]}>
              <Text
                testID="editPostTimeRemaining"
                style={[
                  a.text_sm,
                  a.font_medium,
                  a.leading_snug,
                  isTimeRunningOut
                    ? {color: t.palette.negative_500}
                    : t.atoms.text_contrast_medium,
                  {fontVariant: ['tabular-nums']},
                ]}
                accessibilityLabel={l`Time left to edit: ${formatTimeRemaining(
                  timeRemaining,
                )}`}
                accessibilityHint="">
                {formatTimeRemaining(timeRemaining)}
              </Text>
              {isPending ? (
                <View style={styles.saveBtn}>
                  <ActivityIndicator color={t.palette.primary_500} />
                </View>
              ) : (
                <Button
                  testID="editPostSaveBtn"
                  label={l`Save edited post`}
                  color="primary"
                  size="small"
                  onPress={onPressSave}
                  disabled={!canSave}>
                  <ButtonText style={[a.text_md]} maxFontSizeMultiplier={2}>
                    <Trans context="action">Edit post</Trans>
                  </ButtonText>
                </Button>
              )}
            </View>
          </View>

          <ScrollView
            style={a.flex_1}
            contentContainerStyle={a.flex_grow}
            keyboardShouldPersistTaps="always">
            <View
              style={[
                a.mx_lg,
                a.mb_lg,
                !post.embed && IS_NATIVE && a.flex_grow,
              ]}>
              <View style={[a.flex_row, IS_NATIVE && a.flex_1]}>
                <UserAvatar
                  avatar={profile?.avatar}
                  size={42}
                  type={profile?.associated?.labeler ? 'labeler' : 'user'}
                  style={[a.mt_xs]}
                />
                <TextInput
                  ref={textInputRef}
                  style={[a.pt_xs]}
                  richtext={richtext}
                  bluemoji={bluemoji}
                  bluemojiRepo={currentAccount?.did}
                  onSelectBluemoji={registerBluemoji}
                  placeholder={l`What's up?`}
                  autoFocus
                  webForceMinHeight={false}
                  hasRightPadding={false}
                  isActive
                  canAddPost={false}
                  canMovePostUp={false}
                  canMovePostDown={false}
                  onBackspaceEmpty={() => false}
                  onAddPost={() => {}}
                  onFocusPost={() => {}}
                  onMovePost={() => {}}
                  setRichText={setRichText}
                  onFocus={() => {}}
                  onPhotoPasted={() => {}}
                  onNewLink={() => {}}
                  onError={err => Toast.show(err, {type: 'error'})}
                  onPressPublish={onPressSave}
                  accessible={true}
                  accessibilityLabel={l`Edit post text`}
                  accessibilityHint=""
                />
              </View>

              {hasImages && (
                <EditableImages
                  images={initialImages}
                  alts={alts}
                  onChangeAlt={(index, alt) =>
                    setAlts(prev => prev.map((a, i) => (i === index ? alt : a)))
                  }
                />
              )}

              {readOnlyEmbed && (
                <View
                  style={[hasImages ? a.pt_lg : a.pt_md]}
                  pointerEvents="none">
                  <Embed embed={readOnlyEmbed} />
                </View>
              )}
            </View>
          </ScrollView>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
            style={[a.flex_grow_0, t.atoms.bg]}
            contentContainerStyle={[a.flex_row, a.gap_sm, a.p_sm]}>
            <EditInteractionSettingsBtn post={post} record={record} />
            <SpoofFediverseBtn
              value={bridgedText}
              onChange={setBridgedText}
              editing={!!initialBridgedText}
            />
            {canAddSelfLabels(record) && (
              <LabelsBtn
                labels={labels}
                lockedLabels={initialLabels}
                onChange={setLabels}
              />
            )}
          </ScrollView>

          <View
            style={[
              a.flex_row,
              a.py_xs,
              {paddingLeft: 7, paddingRight: 16},
              a.align_center,
              a.justify_between,
              a.border_t,
              t.atoms.bg,
              t.atoms.border_contrast_medium,
            ]}>
            <View style={[a.flex_row, a.align_center, a.gap_xs]}>
              <SelectMediaButton
                disabled
                allowedAssetTypes={undefined}
                selectedAssetsCount={0}
                onSelectAssets={() => {}}
              />
              <OpenCameraBtn disabled onAdd={() => {}} />
              <SelectGifBtn disabled onSelectGif={() => {}} />
              <BluemojiPickerButton
                onInsert={item => {
                  const name = registerBluemoji(item)
                  textInputRef.current?.insertText(`${name} `)
                }}
              />
            </View>
            <View style={[a.flex_row, a.align_center]}>
              <PostLanguageSelect
                currentLanguages={langs}
                onSelectLanguage={language =>
                  setLangs(toPostLanguages(language))
                }
              />
              <CharProgress count={graphemeLength} style={{width: 65}} />
            </View>
          </View>
        </View>

        <Prompt.Basic
          control={discardPromptControl}
          title={l`Discard changes?`}
          description={l`Your post will stay as it was.`}
          confirmButtonCta={l`Discard`}
          confirmButtonColor="negative"
          onConfirm={cancel}
        />

        <Prompt.Outer control={timeUpPromptControl} onClose={closeComposer}>
          <View style={[a.align_center, a.pt_lg, a.pb_lg]}>
            <Hourglass />
          </View>
          <Prompt.Content>
            <Prompt.TitleText
              style={[
                a.self_center,
                a.text_center,
                a.pb_lg,
                // Narrow enough to break into two even lines, without an orphan
                {maxWidth: 240},
              ]}>
              <Trans>The time for making edits has ended.</Trans>
            </Prompt.TitleText>
          </Prompt.Content>
          <Prompt.Actions>
            <Prompt.Action cta={l`Okay`} onPress={() => {}} color="primary" />
          </Prompt.Actions>
        </Prompt.Outer>
      </KeyboardAvoidingView>
    </BottomSheetPortalProvider>
  )
}

function useTimeRemaining(post: app.bsky.feed.defs.PostView) {
  const [remaining, setRemaining] = useState(() => getEditTimeRemaining(post))
  useEffect(() => {
    const interval = setInterval(() => {
      setRemaining(getEditTimeRemaining(post))
    }, 1e3)
    return () => clearInterval(interval)
  }, [post])
  return remaining
}

function hasImagesEmbed(embed: app.bsky.feed.defs.PostView['embed']) {
  const media = bsky.isType(app.bsky.embed.recordWithMedia.view, embed)
    ? embed.media
    : embed
  return (
    bsky.isType(app.bsky.embed.images.view, media) ||
    bsky.isType(app.bsky.embed.gallery.view, media)
  )
}

function getQuoteEmbed(
  embed: app.bsky.feed.defs.PostView['embed'],
): app.bsky.feed.defs.PostView['embed'] {
  if (!bsky.isType(app.bsky.embed.recordWithMedia.view, embed)) return
  return {...embed.record, $type: 'app.bsky.embed.record#view'}
}

function EditableImages({
  images,
  alts,
  onChangeAlt,
}: {
  images: EditableImage[]
  alts: string[]
  onChangeAlt: (index: number, alt: string) => void
}) {
  const [width, setWidth] = useState<number>()
  const columns = Math.min(images.length, 4)
  const side =
    width === undefined
      ? 0
      : images.length === 1
        ? 250
        : (width - IMAGE_GAP * (columns - 1)) / columns

  return (
    <View
      testID="editPostImages"
      onLayout={evt => setWidth(evt.nativeEvent.layout.width)}
      style={[a.flex_row, a.flex_wrap, a.mt_lg, {gap: IMAGE_GAP}]}>
      {width !== undefined &&
        images.map((image, i) => (
          <EditableImageItem
            key={i}
            image={image}
            alt={alts[i] ?? ''}
            side={side}
            onChangeAlt={alt => onChangeAlt(i, alt)}
          />
        ))}
    </View>
  )
}

function EditableImageItem({
  image,
  alt,
  side,
  onChangeAlt,
}: {
  image: EditableImage
  alt: string
  side: number
  onChangeAlt: (alt: string) => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const shape = useEnableSquareButtons()
  const control = Dialog.useDialogControl()

  const onPress = () => {
    Keyboard.dismiss()
    control.open()
  }

  return (
    <View style={{width: side, height: side}}>
      <TouchableOpacity
        testID="editPostAltTextButton"
        accessibilityRole="button"
        accessibilityLabel={alt ? l`Edit alt text` : l`Add alt text`}
        accessibilityHint=""
        onPress={onPress}
        style={[styles.altTextControl, shape === 'sharp' && SHARP_CORNERS]}>
        {alt ? (
          <CheckIcon width={10} style={{color: t.palette.white}} />
        ) : (
          <PlusIcon width={10} style={{color: t.palette.white}} />
        )}
        <Text style={styles.altTextControlLabel} accessible={false}>
          <Trans>ALT</Trans>
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        accessible={false}
        onPress={onPress}
        style={[a.absolute, a.inset_0]}>
        <Image
          style={[
            styles.image,
            shape === 'sharp' && SHARP_CORNERS,
            {width: side, height: side},
          ]}
          source={{uri: image.thumb}}
          accessibilityIgnoresInvertColors
          contentFit="cover"
        />
        <MediaInsetBorder />
      </TouchableOpacity>
      <ImageAltTextDialog
        control={control}
        image={{
          alt,
          source: {
            id: image.thumb,
            path: image.thumb,
            width: image.width,
            height: image.height,
            mime: 'image/jpeg',
          },
        }}
        onChange={next => onChangeAlt(next.alt)}
      />
    </View>
  )
}

function useKeyboardVerticalOffset() {
  const insets = useSafeAreaInsets()
  let offset = insets.bottom * -1
  if (IS_IPAD) return offset
  if (IS_IOS) {
    if (IS_LIQUID_GLASS) {
      offset += insets.top
    } else if (insets.top === 20) {
      offset += 40
    } else {
      offset += insets.top + 10
    }
  }
  return offset
}

const styles = StyleSheet.create({
  saveBtn: {
    paddingHorizontal: 20,
    paddingVertical: 6,
  },
  image: {
    borderRadius: tokens.borderRadius.md,
  },
  altTextControl: {
    position: 'absolute',
    zIndex: 2,
    left: 4,
    top: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  altTextControlLabel: {
    color: 'white',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 1,
  },
})
