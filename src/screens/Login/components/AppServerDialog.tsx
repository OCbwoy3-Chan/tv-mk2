import {useCallback, useImperativeHandle, useRef, useState} from 'react'
import {Keyboard, View} from 'react-native'
import {reloadAppAsync} from 'expo'
import {isDid} from '@atproto/api'
import {Trans, useLingui} from '@lingui/react/macro'
import {useQueryClient} from '@tanstack/react-query'

import {useNavigationDeduped} from '#/lib/hooks/useNavigationDeduped'
import {getShapeRadius} from '#/lib/shapes'
import {cleanError, isNetworkError} from '#/lib/strings/errors'
import {logger} from '#/logger'
import {
  APPVIEW_PRESETS,
  type AppViewPresetId,
  didWebFromAppViewUrl,
  getActiveAppViewPreset,
  getActiveAppViewTitle,
  normalizeAppViewUrl,
  useCustomAppViewDid,
  useCustomAppViewUrl,
  useSetAppViewSelection,
} from '#/state/preferences/custom-appview-did'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {findService, useDidDocument} from '#/state/queries/resolve-identity'
import {useServiceQuery} from '#/state/queries/service'
import {useSession, useSessionApi} from '#/state/session'
import {startAppViewSwitch} from '#/state/session/oauth-appview-switch'
import {buildOAuthScope} from '#/state/session/oauth-config'
import {signInNative} from '#/state/session/oauth-native-sign-in'
import {getOAuthAudiences} from '#/state/session/oauth-scopes'
import {useLoggedOutViewControls} from '#/state/shell/logged-out'
import {atoms as a, useBreakpoints, useTheme, web} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import * as TextField from '#/components/forms/TextField'
import * as Toggle from '#/components/forms/Toggle'
import {
  ChevronBottom_Stroke2_Corner0_Rounded as ChevronIcon,
  TinyChevronBottom_Stroke2_Corner0_Rounded as TinyChevronIcon,
} from '#/components/icons/Chevron'
import {Globe_Stroke2_Corner0_Rounded as Globe} from '#/components/icons/Globe'
import {BlackskyIcon} from '#/components/icons/services/Blacksky'
import {BlueskyIcon} from '#/components/icons/services/Bluesky'
import {EuroskyIcon} from '#/components/icons/services/Eurosky'
import {createStaticClick, InlineLinkText} from '#/components/Link'
import {Loader} from '#/components/Loader'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {ClearCachesButton} from '#/deltas/feat/ClearCachesButton'
import {IS_WEB} from '#/env'
import {usePrepareSettingsSyncForRestart} from '#/features/settingsSync'

const serverIcons = {
  bluesky: BlueskyIcon,
  blacksky: BlackskyIcon,
  eurosky: EuroskyIcon,
  custom: Globe,
}

function ServerLogo({preset}: {preset: AppViewPresetId}) {
  const t = useTheme()
  const Icon = serverIcons[preset]
  return <Icon width={18} style={t.atoms.text_contrast_medium} />
}

type AppViewSelection = {did: string | undefined; url: string | undefined}

type DialogInnerRef = {
  getFormState: () => AppViewSelection | 'invalid' | null
}

/**
 * How confirming a change takes effect.
 * - `login`: save only; applied when the next agent is created at sign-in
 * - `reauth`: OAuth account must sign in again
 * - `restart`: legacy account needs an app restart
 */
export type AppServerApplyMode = 'login' | 'reauth' | 'restart'

/**
 * Quiet App server control for the login form. Matches the Hosting provider
 * ghost button style.
 */
export function AppServerButton({
  onOpenDialog,
  inline = false,
}: {
  onOpenDialog?: () => void
  /**
   * Sit inline in a button row (skip the mobile self-centered layout).
   */
  inline?: boolean
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const {gtMobile} = useBreakpoints()
  const [did] = useCustomAppViewDid()
  const [url] = useCustomAppViewUrl()
  const control = Dialog.useDialogControl()
  const title = getActiveAppViewTitle(did, url)

  return (
    <>
      <Button
        testID="selectAppServerButton"
        label={l`App server: ${title}`}
        accessibilityHint={l`Opens a dialog to change the AppView used for feeds and profiles`}
        style={[!inline && !gtMobile && [a.mt_auto, a.mb_sm, a.self_center]]}
        size="small"
        color="secondary"
        variant="ghost"
        onPress={() => {
          Keyboard.dismiss()
          onOpenDialog?.()
          control.open()
        }}>
        <ServerLogo preset={getActiveAppViewPreset(did, url)} />
        <ButtonText
          style={[t.atoms.text_contrast_medium, a.font_normal]}
          numberOfLines={1}>
          <Trans>App server</Trans>
        </ButtonText>
        <TinyChevronIcon width={8} style={[t.atoms.text_contrast_medium]} />
      </Button>
      <AppServerDialog control={control} applyMode="login" />
    </>
  )
}

/**
 * Compact header control showing the active App server name. Opens the switcher
 * dialog; applying a change reauthenticates (OAuth) or restarts (legacy).
 */
export function AppServerHeaderControl({
  inInfrastructure = false,
}: {
  inInfrastructure?: boolean
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const {currentAccount} = useSession()
  const queryClient = useQueryClient()
  const {login} = useSessionApi()
  const prepareSettingsSyncForRestart = usePrepareSettingsSyncForRestart()
  const [did] = useCustomAppViewDid()
  const [url] = useCustomAppViewUrl()
  const control = Dialog.useDialogControl()
  const title = getActiveAppViewTitle(did, url)
  const ServerIcon = serverIcons[getActiveAppViewPreset(did, url)]
  const [isSwitching, setIsSwitching] = useState(false)
  /** The pending web switch, which a newer attempt cancels. */
  const pendingSwitchRef = useRef<AbortController | null>(null)
  const isOauth = !!currentAccount?.isOauthSession
  const applyMode: AppServerApplyMode = !currentAccount
    ? 'login'
    : isOauth
      ? 'reauth'
      : 'restart'

  const setAppViewSelection = useSetAppViewSelection()
  const onApply = useCallback(
    async (selection: AppViewSelection) => {
      const previousSelection = {did, url}
      if (!currentAccount) return

      if (applyMode === 'restart') {
        setAppViewSelection(selection)
        await prepareSettingsSyncForRestart()
        if (IS_WEB) {
          window.location.reload()
        } else {
          await reloadAppAsync()
        }
        return
      }

      /*
       * Changing the AppView retains this account's authentication method.
       * Commit routing only after authorization succeeds. Everything before
       * the popup opens must stay synchronous to keep the press's activation.
       */
      pendingSwitchRef.current?.abort()
      const pendingSwitch = new AbortController()
      pendingSwitchRef.current = pendingSwitch
      setIsSwitching(true)
      let applied = false
      try {
        if (IS_WEB) {
          await startAppViewSwitch(
            currentAccount.did,
            selection,
            session =>
              login(
                {
                  service: '',
                  identifier: '',
                  password: '',
                  oauthSession: session,
                },
                'Settings',
              ),
            pendingSwitch.signal,
          )
          await queryClient.resetQueries()
          return
        }
        const audiences = {
          ...getOAuthAudiences(),
          appview: `${selection.did || 'did:web:api.bsky.app'}#bsky_appview`,
        }
        const session = await signInNative(currentAccount.did, {
          audiences,
          scope: buildOAuthScope(audiences.appview, audiences.chat),
        })
        if (session.did !== currentAccount.did) {
          throw new Error('Unexpected OAuth account')
        }
        setAppViewSelection(selection)
        applied = true
        await login(
          {service: '', identifier: '', password: '', oauthSession: session},
          'Settings',
        )
        void queryClient.resetQueries().catch(error => {
          logger.warn('App server query refresh failed', {error: String(error)})
        })
      } catch (e: unknown) {
        if (applied) setAppViewSelection(previousSelection)
        // Superseded by a newer attempt, which reports its own outcome.
        if (pendingSwitch.signal.aborted) return
        const errMsg = String(e)
        if (errMsg.includes('cancelled') || errMsg.includes('dismiss')) return
        Toast.show(l`Unable to change app server: ${cleanError(errMsg)}`, {
          type: 'error',
        })
        logger.warn('App server reauth failed', {
          error: isNetworkError(e) ? errMsg : cleanError(errMsg),
        })
      } finally {
        if (pendingSwitchRef.current === pendingSwitch) {
          pendingSwitchRef.current = null
          setIsSwitching(false)
        }
      }
    },
    [
      applyMode,
      did,
      url,
      l,
      currentAccount,
      login,
      prepareSettingsSyncForRestart,
      setAppViewSelection,
      queryClient,
    ],
  )

  return (
    <>
      <View
        style={[
          a.z_50,
          a.align_end,
          a.flex_shrink,
          inInfrastructure ? a.max_w_full : {maxWidth: 140},
        ]}>
        <Button
          testID="settingsAppServerHeaderBtn"
          label={l`App server: ${title}`}
          accessibilityHint={
            !currentAccount
              ? l`Opens a dialog to change the AppView used for feeds and profiles`
              : isOauth
                ? l`Change App server. You’ll need to sign in again.`
                : l`Change App server. The app will restart.`
          }
          /*
           * A web popup closed without finishing never reports back, so the
           * control stays usable there and a new switch replaces the old one.
           */
          disabled={isSwitching && !IS_WEB}
          size="small"
          variant={inInfrastructure ? 'outline' : 'ghost'}
          color="secondary"
          style={[
            a.max_w_full,
            a.py_sm,
            inInfrastructure ? [a.gap_sm, a.px_md] : a.gap_xs,
          ]}
          onPress={() => control.open()}>
          <ServerIcon
            width={18}
            style={[
              a.flex_shrink_0,
              inInfrastructure
                ? {color: t.palette.primary_600}
                : t.atoms.text_contrast_medium,
            ]}
          />
          <ButtonText
            style={[
              a.flex_shrink,
              a.text_sm,
              inInfrastructure
                ? a.font_semi_bold
                : [a.font_normal, t.atoms.text_contrast_medium],
            ]}
            numberOfLines={1}>
            {title}
          </ButtonText>
          {inInfrastructure ? (
            <ChevronIcon
              width={14}
              style={[a.flex_shrink_0, t.atoms.text_contrast_medium]}
            />
          ) : (
            <TinyChevronIcon
              width={8}
              style={[a.flex_shrink_0, t.atoms.text_contrast_medium]}
            />
          )}
        </Button>
      </View>
      <AppServerDialog
        control={control}
        applyMode={applyMode}
        hideInfrastructureLink={inInfrastructure}
        onApply={selection => void onApply(selection)}
      />
    </>
  )
}

export function AppServerDialog({
  control,
  applyMode = 'login',
  hideInfrastructureLink = false,
  onApply,
}: {
  control: Dialog.DialogOuterProps['control']
  applyMode?: AppServerApplyMode
  hideInfrastructureLink?: boolean
  /**
   * Authorize or restart with a proposed selection before saving it.
   */
  onApply?: (selection: AppViewSelection) => void
}) {
  const formRef = useRef<DialogInnerRef>(null)
  const confirmedRef = useRef(false)
  const navigation = useNavigationDeduped()
  const {setShowLoggedOut} = useLoggedOutViewControls()
  const [did] = useCustomAppViewDid()
  const [url] = useCustomAppViewUrl()
  const setAppViewSelection = useSetAppViewSelection()
  const [preset, setPreset] = useState<AppViewPresetId>(() =>
    getActiveAppViewPreset(did, url),
  )
  const [customUrl, setCustomUrl] = useState(() =>
    getActiveAppViewPreset(did, url) === 'custom' ? (url ?? '') : '',
  )

  const resetLocalState = useCallback(() => {
    setPreset(getActiveAppViewPreset(did, url))
    setCustomUrl(
      getActiveAppViewPreset(did, url) === 'custom' ? (url ?? '') : '',
    )
  }, [did, url])

  const onClose = useCallback(() => {
    const result = formRef.current?.getFormState()
    const shouldApply = applyMode === 'login' || confirmedRef.current === true
    confirmedRef.current = false

    if (!shouldApply || !result || result === 'invalid') {
      resetLocalState()
      return
    }

    const nextDid = result.did
    const nextUrl = result.url
    const changed = nextDid !== did || nextUrl !== (url ?? undefined)
    if (!changed) return

    if (applyMode === 'login') {
      setAppViewSelection({did: nextDid, url: nextUrl})
    } else {
      onApply?.({did: nextDid, url: nextUrl})
    }
  }, [applyMode, did, url, setAppViewSelection, onApply, resetLocalState])

  return (
    <Dialog.Outer
      control={control}
      onOpen={resetLocalState}
      onClose={onClose}
      nativeOptions={{preventExpansion: true}}>
      <Dialog.Handle />
      <AppServerDialogInner
        formRef={formRef}
        preset={preset}
        setPreset={setPreset}
        customUrl={customUrl}
        setCustomUrl={setCustomUrl}
        applyMode={applyMode}
        onConfirm={() => {
          if (IS_WEB && applyMode === 'reauth') {
            const selection = formRef.current?.getFormState()
            if (!selection || selection === 'invalid') return
            // Open the popup during the press, before the close animation.
            onApply?.(selection)
            control.close()
            return
          }
          confirmedRef.current = true
          control.close()
        }}
        onOpenInfrastructureSettings={
          hideInfrastructureLink
            ? undefined
            : () => {
                control.close(() => {
                  setShowLoggedOut(false)
                  navigation.navigate('RunesInfrastructureSettings')
                })
              }
        }
      />
    </Dialog.Outer>
  )
}

function AppServerDialogInner({
  formRef,
  preset,
  setPreset,
  customUrl,
  setCustomUrl,
  applyMode,
  onConfirm,
  onOpenInfrastructureSettings,
}: {
  formRef: React.Ref<DialogInnerRef>
  preset: AppViewPresetId
  setPreset: (preset: AppViewPresetId) => void
  customUrl: string
  setCustomUrl: (url: string) => void
  applyMode: AppServerApplyMode
  onConfirm: () => void
  onOpenInfrastructureSettings?: () => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const enableSquareButtons = useEnableSquareButtons()

  const normalizedCustomUrl = normalizeAppViewUrl(customUrl)
  const derivedDid =
    preset === 'custom' ? didWebFromAppViewUrl(normalizedCustomUrl) : undefined
  const doc = useDidDocument({did: derivedDid ?? ''})
  const bskyAppViewService =
    doc.data && findService(doc.data, '#bsky_appview', 'BskyAppView')
  const atprotoPdsService =
    doc.data &&
    findService(doc.data, '#atproto_pds', 'AtprotoPersonalDataServer')

  /*
   * When the DID doc has no AppView, probe describeServer so we can tell PDS
   * hosts (e.g. bsky.social) apart from typos / unrelated sites.
   */
  const hasPdsInDidDoc =
    !!atprotoPdsService?.serviceEndpoint && !bskyAppViewService?.serviceEndpoint
  const shouldProbePds =
    preset === 'custom' &&
    !!normalizedCustomUrl &&
    !doc.isLoading &&
    !bskyAppViewService?.serviceEndpoint &&
    !hasPdsInDidDoc
  const pdsProbe = useServiceQuery(shouldProbePds ? normalizedCustomUrl : '')
  const looksLikePds = hasPdsInDidDoc || (shouldProbePds && pdsProbe.isSuccess)

  const customIsValid =
    preset !== 'custom' ||
    (!!normalizedCustomUrl &&
      !!derivedDid &&
      isDid(derivedDid) &&
      !!bskyAppViewService?.serviceEndpoint)

  useImperativeHandle(
    formRef,
    () => ({
      getFormState: () => {
        if (preset === 'bluesky') {
          return {did: undefined, url: undefined}
        }
        if (preset !== 'custom') {
          const {did, url} = APPVIEW_PRESETS[preset]
          return {did, url}
        }
        if (!customIsValid || !derivedDid) {
          return 'invalid'
        }
        return {
          did: derivedDid,
          url: bskyAppViewService?.serviceEndpoint || normalizedCustomUrl,
        }
      },
    }),
    [
      preset,
      customIsValid,
      derivedDid,
      bskyAppViewService?.serviceEndpoint,
      normalizedCustomUrl,
    ],
  )

  const [activeDid] = useCustomAppViewDid()
  const [activeUrl] = useCustomAppViewUrl()
  const activePreset = getActiveAppViewPreset(activeDid, activeUrl)
  const selectionUnchanged =
    preset === activePreset &&
    (preset !== 'custom' ||
      (derivedDid === activeDid &&
        normalizeAppViewUrl(
          bskyAppViewService?.serviceEndpoint || normalizedCustomUrl,
        ) === normalizeAppViewUrl(activeUrl)))

  const selectedStyle = {
    backgroundColor: t.palette.primary_25,
    borderColor: t.palette.primary_500,
  }
  const confirmLabel =
    applyMode === 'reauth'
      ? l`Reauthenticate`
      : applyMode === 'restart'
        ? l`Restart`
        : l`Done`

  return (
    <Dialog.ScrollableInner
      accessibilityDescribedBy="dialog-description"
      accessibilityLabelledBy="dialog-title"
      style={web([
        {
          maxWidth: 400,
          borderRadius: getShapeRadius(enableSquareButtons, 18, 36),
        },
      ])}>
      <View style={[a.relative, a.gap_md, a.w_full]}>
        <Text
          nativeID="dialog-title"
          style={[a.text_2xl, a.font_bold, a.pr_5xl]}>
          <Trans>Choose your app server</Trans>
        </Text>

        <Toggle.Group
          type="radio"
          label={l`App server`}
          values={[preset]}
          onChange={([id]) => setPreset(id as AppViewPresetId)}
          style={a.gap_sm}>
          <View style={[a.flex_row, a.gap_sm]}>
            {Object.values(APPVIEW_PRESETS).map(({id, title, url}) => {
              const Icon = serverIcons[id]
              return (
                <Toggle.Item
                  key={id}
                  testID={`appServer${id[0].toUpperCase()}${id.slice(1)}Btn`}
                  name={id}
                  label={`${title}, ${new URL(url).host}`}
                  hitSlop={0}
                  style={[
                    a.flex_1,
                    a.flex_col,
                    a.justify_center,
                    a.py_md,
                    a.border,
                    t.atoms.border_contrast_low,
                    {borderRadius: getShapeRadius(enableSquareButtons, 14, 36)},
                    preset === id && selectedStyle,
                  ]}>
                  {({selected, hovered, pressed}) => {
                    const tint =
                      selected || hovered || pressed
                        ? {color: t.palette.primary_600}
                        : t.atoms.text
                    return (
                      <>
                        <Icon width={36} style={tint} />
                        <Text
                          style={[
                            a.text_sm,
                            a.font_semi_bold,
                            a.text_center,
                            tint,
                          ]}>
                          {title}
                        </Text>
                      </>
                    )
                  }}
                </Toggle.Item>
              )
            })}
          </View>
          <Toggle.Item
            testID="appServerCustomBtn"
            name="custom"
            label={l`Custom server`}
            hitSlop={0}
            style={[
              a.justify_center,
              a.px_md,
              a.py_md,
              a.border,
              t.atoms.bg_contrast_25,
              {
                borderColor: 'transparent',
                borderRadius: getShapeRadius(enableSquareButtons, 14, 24),
              },
              preset === 'custom' && selectedStyle,
            ]}>
            {({selected, hovered, pressed}) => {
              const tint =
                selected || hovered || pressed
                  ? {color: t.palette.primary_600}
                  : t.atoms.text_contrast_medium
              return (
                <>
                  <Globe width={18} style={tint} />
                  <Text
                    style={[a.flex_shrink, a.text_sm, a.font_semi_bold, tint]}>
                    <Trans>Custom server</Trans>
                  </Text>
                </>
              )
            }}
          </Toggle.Item>
        </Toggle.Group>

        {preset === 'custom' && (
          <View>
            <TextField.LabelText nativeID="appview-url-label">
              <Trans>AppView URL</Trans>
            </TextField.LabelText>
            <TextField.Root>
              <TextField.Icon icon={Globe} />
              <Dialog.Input
                testID="customAppViewUrlInput"
                defaultValue={customUrl}
                onChangeText={setCustomUrl}
                label="https://api.example.com"
                accessibilityLabelledBy="appview-url-label"
                autoCapitalize="none"
                keyboardType="url"
                autoCorrect={false}
              />
            </TextField.Root>
            {!!normalizedCustomUrl &&
              !!derivedDid &&
              (doc.isLoading || (shouldProbePds && pdsProbe.isLoading)) && (
                <View style={[a.flex_row, a.align_center, a.gap_sm, a.mt_sm]}>
                  <Loader size="sm" />
                  <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                    <Trans>Looking up AppView…</Trans>
                  </Text>
                </View>
              )}
            {!!normalizedCustomUrl &&
              !!derivedDid &&
              !doc.isLoading &&
              !(shouldProbePds && pdsProbe.isLoading) &&
              !bskyAppViewService?.serviceEndpoint && (
                <View style={[a.mt_sm]}>
                  <Admonition type="error">
                    {looksLikePds ? (
                      <Trans>
                        This looks like a hosting provider (PDS) address, not an
                        AppView. Your PDS is detected from your handle, or set
                        separately under Hosting provider; don’t enter it here!
                      </Trans>
                    ) : (
                      <Trans>
                        Couldn’t find a #bsky_appview service at this URL. Check
                        the address and try again.
                      </Trans>
                    )}
                  </Admonition>
                </View>
              )}
          </View>
        )}

        <Text
          nativeID="dialog-description"
          style={[t.atoms.text_contrast_medium, a.text_sm, a.leading_snug]}>
          <Trans>
            The app server (AppView) provides posts, feeds, profiles, search,
            notifications, and mutes. Your account still lives with your hosting
            provider.
          </Trans>
        </Text>

        <Button
          testID="appServerDoneBtn"
          color="primary"
          size="large"
          onPress={onConfirm}
          label={confirmLabel}
          disabled={
            (preset === 'custom' && !customIsValid) ||
            (applyMode !== 'login' && selectionUnchanged)
          }>
          <ButtonText>{confirmLabel}</ButtonText>
        </Button>

        <ClearCachesButton />

        {onOpenInfrastructureSettings && (
          <Text
            style={[t.atoms.text_contrast_medium, a.text_sm, a.leading_snug]}>
            <Trans>See also:</Trans>{' '}
            <InlineLinkText
              label={l`Infrastructure settings`}
              {...createStaticClick(() => onOpenInfrastructureSettings())}>
              <Trans>Infrastructure settings</Trans>
            </InlineLinkText>
          </Text>
        )}
      </View>
      <Dialog.Close />
    </Dialog.ScrollableInner>
  )
}
