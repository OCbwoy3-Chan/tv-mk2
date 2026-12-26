import {useCallback, useEffect, useRef, useState} from 'react'
import {View} from 'react-native'
import {Plural, Trans, useLingui} from '@lingui/react/macro'

import {MAX_DESCRIPTION, MAX_DISPLAY_NAME, urls} from '#/lib/constants'
import {useCallOnce} from '#/lib/once'
import {getShapeStyle} from '#/lib/shapes'
import {cleanError} from '#/lib/strings/errors'
import {isOverMaxGraphemeCount} from '#/lib/strings/helpers'
import {logger} from '#/logger'
import {type ImageMeta} from '#/state/gallery'
import {useEnableSquareAvatars} from '#/state/preferences/enable-square-avatars'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {useProfileUpdateMutation} from '#/state/queries/profile'
import {ErrorMessage} from '#/view/com/util/error/ErrorMessage'
import {
  EditableUserAvatar,
  getSquareAvatarRadius,
} from '#/view/com/util/UserAvatar'
import {UserBanner} from '#/view/com/util/UserBanner'
import {Logo} from '#/view/icons/Logo'
import {WitchHatEditor} from '#/screens/Profile/Header/WitchHatEditor'
import {isOctober} from '#/screens/Profile/Header/WitchHatEditor/utils'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import * as TextField from '#/components/forms/TextField'
import {Pencil_Stroke2_Corner2_Rounded as PencilIcon} from '#/components/icons/Pencil'
import {PlusSmall_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {InlineLinkText} from '#/components/Link'
import {Loader} from '#/components/Loader'
import * as Prompt from '#/components/Prompt'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {useSimpleVerificationStateWithDeer} from '#/components/verification'
import {useAnalytics} from '#/analytics'
import {useAvatarShape} from '#/deltas/feat/avatarDecorations'
import {IS_WEB} from '#/env'
import {
  logProfileLinkChanges,
  type ProfileLink,
  ProfileLinksEditor,
  sameProfileLinks,
  useCanEditProfileLinks,
  useOwnProfileLinksQuery,
  useSetOwnProfileLinksCache,
  useWriteProfileLinks,
} from '#/features/profileLinks'
import {
  PILL_DASHED_BORDER,
  PILL_LEFT,
  PILL_RIGHT_GRIP,
  PILL_RIGHT_TEXT,
  PILL_VERTICAL,
} from '#/features/profileLinks/pillSize'
import {type app} from '#/lexicons'
import {PRONOUN_SUGGESTIONS, PronounsDialog} from './PronounsDialog'
import {describePronounsChange} from './pronounSuggestions'

export function EditProfileDialog({
  profile,
  control,
  onUpdate,
}: {
  profile: app.bsky.actor.defs.ProfileViewDetailed
  control: Dialog.DialogControlProps
  onUpdate?: () => void
}) {
  const {t: l} = useLingui()
  const cancelControl = Dialog.useDialogControl()
  const [dirty, setDirty] = useState(false)
  const [isPresented, setIsPresented] = useState(false)

  const onPressCancel = useCallback(() => {
    if (dirty) {
      cancelControl.open()
    } else {
      control.close()
    }
  }, [dirty, control, cancelControl])

  return (
    <Dialog.Outer
      control={control}
      onOpen={() => setIsPresented(IS_WEB)}
      onClose={() => setIsPresented(false)}
      nativeOptions={{
        preventDismiss: dirty,
        fullHeight: true,
        onStateChange: event => {
          setIsPresented(event.nativeEvent.state === 'open')
        },
      }}
      webOptions={{
        onBackgroundPress: () => {
          if (dirty) {
            cancelControl.open()
          } else {
            control.close()
          }
        },
      }}
      testID="editProfileModal">
      <DialogInner
        profile={profile}
        onUpdate={onUpdate}
        setDirty={setDirty}
        onPressCancel={onPressCancel}
        isPresented={isPresented}
      />

      <Prompt.Basic
        control={cancelControl}
        title={l`Discard changes?`}
        description={l`Are you sure you want to discard your changes?`}
        onConfirm={() => control.close()}
        confirmButtonCta={l`Discard`}
        confirmButtonColor="negative"
      />
    </Dialog.Outer>
  )
}

function DialogInner({
  profile,
  onUpdate,
  setDirty,
  onPressCancel,
  isPresented,
}: {
  profile: app.bsky.actor.defs.ProfileViewDetailed
  onUpdate?: () => void
  setDirty: (dirty: boolean) => void
  onPressCancel: () => void
  isPresented: boolean
}) {
  const {t: l, i18n} = useLingui()
  const t = useTheme()
  const ax = useAnalytics()
  const control = Dialog.useDialogContext()
  const enableSquareButtons = useEnableSquareButtons()
  const profileShape = useAvatarShape(profile.did)
  // the dialog's contents mount on every open, so this fires once per open
  useCallOnce(() => {
    ax.metric('profile:edit:open', {})
  })()
  const verification = useSimpleVerificationStateWithDeer({
    profile,
  })
  const {
    mutateAsync: updateProfileMutation,
    error: updateProfileError,
    isError: isUpdateProfileError,
  } = useProfileUpdateMutation()
  /*
   * Covers the whole save, not just the profile mutation: links are written
   * first, and a second save started meanwhile would create every new link's
   * record again. The ref catches a second press before the re-render.
   */
  const [isSaving, setIsSaving] = useState(false)
  const isSavingRef = useRef(false)
  const [imageError, setImageError] = useState('')
  const witchHatControl = Dialog.useDialogControl()
  const initialDisplayName = profile.displayName || ''
  const [displayName, setDisplayName] = useState(initialDisplayName)
  const initialDescription = profile.description || ''
  const [description, setDescription] = useState(initialDescription)
  const initialPronouns = profile.pronouns || ''
  const [pronouns, setPronouns] = useState(initialPronouns)
  const pronounsControl = Dialog.useDialogControl()
  const [websiteTransferred, setWebsiteTransferred] = useState(false)
  const [userBanner, setUserBanner] = useState<string | undefined | null>(
    profile.banner,
  )
  const [userAvatar, setUserAvatar] = useState<string | undefined | null>(
    profile.avatar,
  )
  const [newUserBanner, setNewUserBanner] = useState<
    ImageMeta | undefined | null
  >()
  const [newUserAvatar, setNewUserAvatar] = useState<
    ImageMeta | undefined | null
  >()

  const linksEnabled = useCanEditProfileLinks()
  const {data: storedLinks} = useOwnProfileLinksQuery(profile.did, {
    enabled: linksEnabled,
  })
  const writeProfileLinks = useWriteProfileLinks()
  const setOwnProfileLinksCache = useSetOwnProfileLinksCache()
  /*
   * Unset until the owner edits their links, so edits always start from the
   * loaded records and a save can't overwrite links that hadn't loaded yet.
   */
  const [editedLinks, setEditedLinks] = useState<ProfileLink[]>()
  const links = editedLinks ?? storedLinks
  const linksLoaded = !!storedLinks

  useEffect(() => {
    if (!linksEnabled || !storedLinks) return
    ax.metric('profile:links:editorOpen', {
      linkCount: storedLinks.length,
    })
    // Once, when the links first load.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [linksEnabled, linksLoaded])
  const [isDraggingLinks, setIsDraggingLinks] = useState(false)
  // on Android the sheet turns its own drag off while scrolled, so put that back after
  const sheetDragWasDisabled = useRef(false)

  const profileDirty =
    displayName !== initialDisplayName ||
    description !== initialDescription ||
    pronouns !== initialPronouns ||
    userAvatar !== profile.avatar ||
    userBanner !== profile.banner ||
    websiteTransferred
  const linksDirty =
    !!editedLinks &&
    !!storedLinks &&
    !sameProfileLinks(editedLinks, storedLinks)
  const dirty = profileDirty || linksDirty

  const enableSquareAvatars = useEnableSquareAvatars()

  useEffect(() => {
    setDirty(dirty)
  }, [dirty, setDirty])

  const onSelectNewAvatar = useCallback(
    (img: ImageMeta | null) => {
      setImageError('')
      if (img === null) {
        setNewUserAvatar(null)
        setUserAvatar(null)
        return
      }
      try {
        setNewUserAvatar(img)
        setUserAvatar(img.path)
      } catch (e: any) {
        setImageError(cleanError(e))
      }
    },
    [setNewUserAvatar, setUserAvatar, setImageError],
  )

  const onSelectNewBanner = useCallback(
    (img: ImageMeta | null) => {
      setImageError('')
      if (!img) {
        setNewUserBanner(null)
        setUserBanner(null)
        return
      }
      try {
        setNewUserBanner(img)
        setUserBanner(img.path)
      } catch (e: any) {
        setImageError(cleanError(e))
      }
    },
    [setNewUserBanner, setUserBanner, setImageError],
  )

  const onPressSave = useCallback(async () => {
    if (isSavingRef.current) return
    isSavingRef.current = true
    setIsSaving(true)
    setImageError('')
    try {
      const nextLinks = linksDirty ? editedLinks : undefined
      // the profile can only point at link records that already exist
      const written = nextLinks
        ? await writeProfileLinks(profile.did, nextLinks, storedLinks ?? [])
        : undefined
      await updateProfileMutation({
        profile,
        updates: {
          displayName: displayName.trimEnd(),
          description: description.trimEnd(),
          ...(pronouns !== initialPronouns && {pronouns: pronouns.trim()}),
          ...(websiteTransferred && {website: undefined}),
          ...(written && {
            links: written.refs.length ? written.refs : undefined,
          }),
        },
        newUserAvatar,
        newUserBanner,
      })
      const pronounsChange = describePronounsChange(
        initialPronouns,
        pronouns,
        PRONOUN_SUGGESTIONS.map(s => i18n._(s)),
      )
      if (pronounsChange) {
        ax.metric('profile:pronouns:save', pronounsChange)
      }
      if (nextLinks && written) {
        logProfileLinkChanges(
          ax,
          storedLinks ?? [],
          nextLinks.map((link, i) => ({...link, uri: written.refs[i].uri})),
        )
        setOwnProfileLinksCache(profile.did, nextLinks, written.refs)
        await written.deleteRemoved()
      }
      control.close(() => onUpdate?.())
      Toast.show(l({message: 'Profile updated', context: 'toast'}))
    } catch (e: any) {
      logger.error('Failed to update user profile', {message: String(e)})
      // left set on success, so Save stays off while the dialog closes
      isSavingRef.current = false
      setIsSaving(false)
    }
  }, [
    updateProfileMutation,
    profile,
    onUpdate,
    control,
    displayName,
    description,
    pronouns,
    initialPronouns,
    websiteTransferred,
    newUserAvatar,
    newUserBanner,
    setImageError,
    l,
    i18n,
    editedLinks,
    linksDirty,
    storedLinks,
    ax,
    writeProfileLinks,
    setOwnProfileLinksCache,
  ])

  const displayNameTooLong = isOverMaxGraphemeCount({
    text: displayName,
    maxCount: MAX_DISPLAY_NAME,
  })
  const descriptionTooLong = isOverMaxGraphemeCount({
    text: description,
    maxCount: MAX_DESCRIPTION,
  })

  const cancelButton = () => (
    <View style={[a.flex_row, a.align_center, a.gap_2xs]}>
      <Button
        label={l`Cancel`}
        onPress={onPressCancel}
        size="small"
        color="primary"
        variant="ghost"
        style={[
          getShapeStyle(enableSquareButtons, a.rounded_sm, a.rounded_full),
        ]}
        testID="editProfileCancelBtn">
        <ButtonText style={[a.text_md]}>
          <Trans>Cancel</Trans>
        </ButtonText>
      </Button>
      {isOctober() && (
        <Button
          label={l`Add a witch hat to your avatar`}
          accessibilityHint={l`Choose an avatar photo first, then position the witch hat`}
          onPress={() => witchHatControl.open()}
          disabled={!userAvatar || isSaving}
          size="tiny"
          color="secondary"
          style={[
            getShapeStyle(enableSquareButtons, a.rounded_sm, a.rounded_full),
          ]}
          testID="editProfileWitchHatBtn">
          <ButtonText>+</ButtonText>
          <Logo allowVariants={false} width={18} height={18} />
        </Button>
      )}
    </View>
  )

  const saveButton = useCallback(
    () => (
      <Button
        label={l`Save`}
        onPress={onPressSave}
        disabled={
          !dirty || isSaving || displayNameTooLong || descriptionTooLong
        }
        size="small"
        color="primary"
        variant="ghost"
        style={[
          getShapeStyle(enableSquareButtons, a.rounded_sm, a.rounded_full),
        ]}
        testID="editProfileSaveBtn">
        <ButtonText style={[a.text_md, !dirty && t.atoms.text_contrast_low]}>
          <Trans>Save</Trans>
        </ButtonText>
        {isSaving && <ButtonIcon icon={Loader} />}
      </Button>
    ),
    [
      l,
      t,
      dirty,
      onPressSave,
      isSaving,
      displayNameTooLong,
      descriptionTooLong,
      enableSquareButtons,
    ],
  )

  return (
    <Dialog.ScrollableInner
      label={l`Edit profile`}
      scrollEnabled={!isDraggingLinks}
      style={[a.overflow_hidden]}
      contentContainerStyle={[a.px_0, a.pt_0]}
      header={
        <Dialog.Header style={a.px_sm}>
          {cancelButton()}
          <Dialog.HeaderText style={[a.flex_1, a.px_sm]}>
            <Trans>Edit profile</Trans>
          </Dialog.HeaderText>
          {saveButton()}
        </Dialog.Header>
      }>
      <View style={[a.relative]}>
        <UserBanner banner={userBanner} onSelectNewBanner={onSelectNewBanner} />
        <View
          style={[
            a.absolute,
            {
              top: 80,
              left: 20,
              width: 84,
              height: 84,
              // A chosen shape draws its own outline, so the frame would clash.
              borderWidth: profileShape ? 0 : 2,
              borderRadius: profileShape
                ? 0
                : enableSquareAvatars
                  ? getSquareAvatarRadius(80, enableSquareAvatars) +
                    (enableSquareAvatars === 'sharp' ? 0 : 2)
                  : 42,
              borderColor: t.atoms.bg.backgroundColor,
            },
          ]}>
          <EditableUserAvatar
            size={80}
            avatar={userAvatar}
            profileShape={profileShape}
            onSelectNewAvatar={onSelectNewAvatar}
          />
        </View>
      </View>
      {isUpdateProfileError && (
        <View style={[a.mt_xl]}>
          <ErrorMessage message={cleanError(updateProfileError)} />
        </View>
      )}
      {imageError !== '' && (
        <View style={[a.mt_xl]}>
          <ErrorMessage message={imageError} />
        </View>
      )}
      <View style={[a.mt_4xl, a.px_xl, a.gap_xl]}>
        <View>
          <TextField.LabelText>
            <Trans>Name</Trans>
          </TextField.LabelText>
          <TextField.Root isInvalid={displayNameTooLong}>
            <Dialog.Input
              value={displayName}
              onChangeText={setDisplayName}
              label={l`Name`}
              placeholder={l`e.g. Alice Lastname`}
              testID="editProfileDisplayNameInput"
            />
          </TextField.Root>
          {displayNameTooLong && (
            <Text
              style={[
                a.text_sm,
                a.mt_xs,
                a.font_semi_bold,
                {color: t.palette.negative_400},
              ]}>
              <Plural
                value={MAX_DISPLAY_NAME}
                other="Name is too long. The maximum number of characters is #."
              />
            </Text>
          )}
        </View>

        {verification.isVerified &&
          verification.role === 'default' &&
          displayName !== initialDisplayName && (
            <Admonition type="error">
              <Trans>
                You are verified. You will lose your verification status if you
                change your display name.{' '}
                <InlineLinkText
                  label={l({
                    message: `Learn more`,
                    context: `english-only-resource`,
                  })}
                  to={urls.website.blog.initialVerificationAnnouncement}>
                  <Trans context="english-only-resource">Learn more.</Trans>
                </InlineLinkText>
              </Trans>
            </Admonition>
          )}

        <View>
          <TextField.LabelText>
            <Trans>Bio</Trans>
          </TextField.LabelText>
          <TextField.Root isInvalid={descriptionTooLong}>
            <Dialog.Input
              value={description}
              onChangeText={setDescription}
              multiline
              label={l`Bio`}
              placeholder={l`Tell us a bit about yourself`}
              testID="editProfileDescriptionInput"
            />
          </TextField.Root>
          {descriptionTooLong && (
            <Text
              style={[
                a.text_sm,
                a.mt_xs,
                a.font_semi_bold,
                {color: t.palette.negative_400},
              ]}>
              <Plural
                value={MAX_DESCRIPTION}
                other="Bio is too long. The maximum number of characters is #."
              />
            </Text>
          )}
        </View>

        <View>
          <TextField.LabelText>
            <Trans>Pronouns</Trans>
          </TextField.LabelText>
          {/*
           * A pill that opens a sheet, rather than a full field, so pronouns
           * stay optional and out of the way. It matches the link pills.
           */}
          <View style={[a.flex_row]}>
            <Button
              testID="editProfilePronounsBtn"
              label={pronouns ? l`Edit pronouns: ${pronouns}` : l`Add pronouns`}
              size="small"
              color="secondary"
              // unset, it matches the dashed "Add link" pill
              variant={pronouns ? 'solid' : 'outline'}
              onPress={() => pronounsControl.open()}
              style={
                pronouns
                  ? {
                      paddingVertical: PILL_VERTICAL,
                      // starts with text, ends in a pencil sized like the drag grip
                      paddingLeft: PILL_RIGHT_TEXT,
                      paddingRight: PILL_RIGHT_GRIP,
                    }
                  : {
                      // the outline variant draws a hairline on native; this wants a full point
                      borderStyle: 'dashed',
                      borderWidth: PILL_DASHED_BORDER,
                      borderColor: t.palette.contrast_600,
                      // less the border, so it's the same size as the solid pills
                      paddingVertical: PILL_VERTICAL - PILL_DASHED_BORDER,
                      paddingLeft: PILL_LEFT - PILL_DASHED_BORDER,
                      paddingRight: PILL_RIGHT_TEXT - PILL_DASHED_BORDER,
                    }
              }>
              {pronouns ? (
                <>
                  <ButtonText numberOfLines={1} style={t.atoms.text}>
                    {pronouns}
                  </ButtonText>
                  {/* sized and colored like the drag grip on the link pills */}
                  <PencilIcon
                    width={14}
                    style={[{marginLeft: -2}, t.atoms.text_contrast_low]}
                  />
                </>
              ) : (
                <>
                  <ButtonIcon icon={PlusIcon} />
                  <ButtonText style={{marginLeft: -2}}>
                    <Trans>Add pronouns</Trans>
                  </ButtonText>
                </>
              )}
            </Button>
          </View>
          <PronounsDialog
            control={pronounsControl}
            pronouns={pronouns}
            onSave={setPronouns}
          />
        </View>

        {linksEnabled && links && (
          <ProfileLinksEditor
            did={profile.did}
            links={links}
            onChange={setEditedLinks}
            legacyWebsite={websiteTransferred ? undefined : profile.website}
            websiteTransferReady={isPresented}
            onWebsiteTransferred={() => setWebsiteTransferred(true)}
            onDragStateChange={dragging => {
              setIsDraggingLinks(dragging)
              if (dragging) {
                sheetDragWasDisabled.current = control.disableDrag
                control.setDisableDrag(true)
              } else {
                control.setDisableDrag(sheetDragWasDisabled.current)
              }
            }}
          />
        )}
      </View>
      {isOctober() && userAvatar && (
        <WitchHatEditor
          avatar={userAvatar}
          control={witchHatControl}
          onSave={onSelectNewAvatar}
        />
      )}
    </Dialog.ScrollableInner>
  )
}
