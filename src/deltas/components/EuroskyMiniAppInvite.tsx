/** Adapted from eurosky-social/eurosky-social-app (MIT). */
import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {useSession} from '#/state/session'
import {useLoggedOutViewControls} from '#/state/shell/logged-out'
import {useCloseAllActiveElements} from '#/state/util'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {Apps_Stroke2_Corner0_Rounded as AppsIcon} from '#/components/icons/Apps'
import {type Props as IconProps} from '#/components/icons/common'
import {Newspaper_Stroke2_Corner2_Rounded as NewsIcon} from '#/components/icons/Newspaper'
import {Pencil_Stroke2_Corner0_Rounded as EditIcon} from '#/components/icons/Pencil'
import {SquareArrowTopRight_Stroke2_Corner0_Rounded as NewTabIcon} from '#/components/icons/SquareArrowTopRight'
import {TimesLarge_Stroke2_Corner0_Rounded as CloseIcon} from '#/components/icons/TimesLarge'
import {Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {device, useStorage} from '#/storage'
import { ChainLinkBroken_Stroke2_Corner0_Rounded as BrokenChainIcon } from '#/components/icons/ChainLink'

export function EuroskyMiniAppInvite({
  style,
}: {
  style?: React.ComponentProps<typeof View>['style']
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const {hasSession} = useSession()
  const [dismissed, setDismissed] = useStorage(device, ['tileInviteDismissed'])
  const {requestSwitchToAccount} = useLoggedOutViewControls()
  const closeAllActiveElements = useCloseAllActiveElements()

  if (hasSession || dismissed) return null

  function logIn() {
    closeAllActiveElements()
    requestSwitchToAccount({requestedAccount: 'none'})
  }

  return (
    <View
      testID="tileInvite"
      style={[
        a.rounded_md,
        a.border,
        a.p_md,
        a.gap_md,
        t.atoms.bg_contrast_25,
        t.atoms.border_contrast_low,
        style,
      ]}>
      <View style={[a.flex_row, a.align_center, a.gap_sm]}>
        <View style={[a.flex_1, a.gap_2xs, {paddingRight: 28}]}>
          <Text style={[a.text_md, a.font_semi_bold, a.leading_snug]}>
            <Trans>Enjoying this mini-app?</Trans>
          </Text>
          <Text
            style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
            <Trans>
              Instead of Bluesky or Mu, maybe try tenna.party?
            </Trans>
          </Text>
        </View>
      </View>

      <View style={[a.gap_xs]}>
        <Feature
          icon={BrokenChainIcon}
          label={l`Like Witchsky, but better`}
        />
        <Feature
          icon={EditIcon}
          label={l`More extensive profile customizations`}
        />
        <Feature
          icon={AppsIcon}
          label={l`Various niche features for a better app experience`}
        />
      </View>

      <Text style={[a.text_sm, a.leading_snug]}>
        <Trans comment="don't recommend the user to join a eurosky">
          If you have a Bluesky or Eurosky account, just log in.
          If you don't, find a PDS to join, or host your own, and come back here!
        </Trans>
      </Text>

      <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
        <Button
          testID="tileInviteLogInBtn"
          label={l`Log in`}
          size="small"
          color="secondary"
          onPress={logIn}>
          <ButtonText>
            <Trans>Log in</Trans>
          </ButtonText>
        </Button>
        <Link
          testID="tileInviteGetAccountBtn"
          to="https://pdsmoover.com/pds" // we don't do eurosky in this household "https://portal.eurosky.tech/create-account"
          label={
            IS_WEB
              ? l`Find a PDS to join, in a new tab`
              : l`Find a PDS to join`
          }
          size="small"
          color="primary">
          <ButtonText>
            <Trans>Find a PDS</Trans>
          </ButtonText>
          {IS_WEB && <ButtonIcon icon={NewTabIcon} />}
        </Link>
      </View>

      <Button
        testID="tileInviteDismissBtn"
        label={l`Hide this invitation`}
        size="tiny"
        shape="round"
        variant="ghost"
        color="secondary"
        style={[a.absolute, {top: 6, right: 6}]}
        onPress={() => setDismissed(true)}>
        <ButtonIcon icon={CloseIcon} />
      </Button>
    </View>
  )
}

function Feature({
  icon: Icon,
  label,
}: {
  icon: React.ComponentType<IconProps>
  label: string
}) {
  const t = useTheme()
  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      <Icon size="sm" fill={t.palette.primary_500} />
      <Text style={[a.flex_1, a.text_sm, a.leading_snug]}>{label}</Text>
    </View>
  )
}
