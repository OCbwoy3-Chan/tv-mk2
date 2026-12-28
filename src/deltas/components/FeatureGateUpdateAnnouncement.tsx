import {View} from 'react-native'
import {Image} from 'expo-image'
import {Trans, useLingui} from '@lingui/react/macro'

import {SHARP_CORNERS} from '#/lib/shapes'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {atoms as a, useTheme, web} from '#/alf'
import {themes} from '#/alf/themes'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {Text} from '#/components/Typography'
import {useSetDeltasPreference} from '#/deltas/preferences'
import {navigate} from '#/Navigation'
import { DeltasSettingsUpdateNote } from '../defaultFeatureGates'

export function FeatureGateUpdateAnnouncement({onClose}: {onClose: () => void}) {
  const {t: l} = useLingui()
  const t = useTheme();
  const shape = useEnableSquareButtons()
  const control = Dialog.useDialogControl()
  const setPreference = useSetDeltasPreference()

  Dialog.useAutoOpen(control, 1000)

  return (
    <Dialog.Outer
      control={control}
      onClose={onClose}
      nativeOptions={{preventExpansion: true}}>
      <Dialog.Handle fill={themes.lightPalette.contrast_200} />
      <Dialog.ScrollableInner
        label={l`Update feature gates`}
        style={[web({maxWidth: 440})]}
        contentContainerStyle={[a.pt_0, a.px_0]}>
        <View
          style={[
            a.overflow_hidden,
            web({
              borderTopLeftRadius: a.rounded_md.borderRadius,
              borderTopRightRadius: a.rounded_md.borderRadius,
            }),
            shape === 'sharp' && SHARP_CORNERS,
          ]}>
          <Image
            accessibilityIgnoresInvertColors
            source={require('../../../assets/images/gambling.jpg')}
            style={[a.w_full, {aspectRatio: 16 / 9}]}
            alt={l`I nuked Daugavpils!`}
          />
        </View>
        <View style={[a.px_2xl, a.pt_2xl, a.pb_lg, a.gap_sm]}>
          <Text
            style={[a.text_4xl, a.leading_tight, a.font_bold, a.text_center]}>
            <Trans>tenna.party updated</Trans>
          </Text>
          <Text style={[a.text_md, a.leading_snug, a.text_center]}>
            <Trans>You have pending settings changes. You can disable this in settings.</Trans>
          </Text>
          <Text style={[a.text_sm, t.atoms.text_contrast_low, a.leading_snug, a.text_center]}>
            <DeltasSettingsUpdateNote />
          </Text>
          
        </View>
        <View style={[a.px_xl, a.pt_sm, a.gap_sm, a.flex_row, a.flex_1]}>
          <View style={[a.flex_1, a.pr_xs]}>
            <Button
              label={l`Open feature gate settings`}
              size="large"
              color="primary_subtle"
              onPress={() =>
                control.close(() => {
                  void navigate({
                    name: 'DeltasFeatureGatesSettings',
                    params: undefined,
                  })
                })
              }>
              <ButtonText>
                <Trans>Open settings</Trans>
              </ButtonText>
            </Button>
          </View>
          <View style={[a.flex_1, a.pr_xs]}>
            <Button
              label={l`Don't ask again`}
              size="large"
              color="secondary"
              onPress={() =>
                control.close(() => {
                  setPreference('featureGateUpdatesEnabled', false)
                })
              }>
              <ButtonText>
                <Trans>Don't ask again</Trans>
              </ButtonText>
            </Button>
          </View>
        </View>
        <Dialog.Close />
      </Dialog.ScrollableInner>
    </Dialog.Outer>
  )
}
