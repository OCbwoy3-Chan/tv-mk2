import {Trans, useLingui} from '@lingui/react/macro'

import {DeltasSettingItem} from '#/screens/Settings/Deltas/components/DeltasSettingItem'
import {RunesScreenLayout} from '#/screens/Settings/RunesSettings/components/RunesScreenLayout'
import {EuroskyIcon} from '#/components/icons/services/Eurosky'
import {ShieldCheck_Stroke2_Corner0_Rounded as ShieldCheckIcon} from '#/components/icons/Shield'
import {Star_Stroke2_Corner0_Rounded as StarIcon} from '#/components/icons/Star'
import {TILES_AVAILABLE} from '#/features/tiles/availability'
import { Text } from '#/components/Typography'
import { View } from 'react-native'
import { atoms as a, useTheme } from '#/alf'

export function EuroskySettingsScreen() {
  const {t: l} = useLingui()
  const t = useTheme();

  return (
    <RunesScreenLayout titleText={l`Eurosky`}>
      <DeltasSettingItem
        setting={{
          type: 'toggle',
          label: l`Eurosky mode`,
          value: 'euroskyMigrationMode',
          icon: EuroskyIcon,
          info: l`Eurosky-exclusive features you want here. Don't worry, we ported them.`,
        }}
      />
      <DeltasSettingItem
        setting={{
          type: 'toggle',
          value: 'euroskyDefaultVerifiers',
          label: l`Trust default Eurosky verifiers`,
          icon: ShieldCheckIcon,
        }}
      />
      {TILES_AVAILABLE && (
        <>
          <DeltasSettingItem
            setting={{
              type: 'toggle',
              value: 'tileRecommendations',
              label: l`Show mini recommendations`,
              icon: StarIcon,
            }}
          />
          <DeltasSettingItem
            setting={{
              type: 'toggle',
              value: 'tileHiddenWordCheck',
              label: l`Filter recommendations by hidden words`,
              icon: ShieldCheckIcon,
            }}
          />
        </>
      )}
      <View style={[a.py_lg]}>
        <Text style={[a.text_xs, a.px_3xl, t.atoms.text_contrast_low, a.text_center]}>
          <Trans>
            The tenna.party application and its developers are not affiliated with Eurosky.
          </Trans>
        </Text>
      </View>
    </RunesScreenLayout>
  )
}
