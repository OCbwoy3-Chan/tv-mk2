import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import * as SettingsList from '#/screens/Settings/components/SettingsList'
import {RunesScreenLayout} from '#/screens/Settings/RunesSettings/components/RunesScreenLayout'
import {atoms as a, useTheme} from '#/alf'
import * as Toggle from '#/components/forms/Toggle'
import {Lab_Stroke2_Corner0_Rounded as BeakerIcon} from '#/components/icons/Lab'
import {Text} from '#/components/Typography'
import {FeatureGateChanges} from '#/deltas/components/FeatureGateChanges'
import {
  applyDefaultFeatureGates,
  applyDefaultSettings,
  defaultSettings,
  FEATURE_GATES_REVISION,
  LAST_UPDATE_NOTE,
} from '#/deltas/defaultFeatureGates'
import {
  useDeltasPreferences,
  useSetDeltasPreference,
} from '#/deltas/preferences'
import { Admonition } from '#/components/Admonition'

export function DeltasFeatureGatesSettingsScreen() {
  const {t: l} = useLingui()
  const t = useTheme()
  const {defaultFeatureGatesUpdateRevision, featureGateUpdatesEnabled} =
    useDeltasPreferences()
  const setPreference = useSetDeltasPreference()
  const updateAvailable =
    defaultFeatureGatesUpdateRevision !== FEATURE_GATES_REVISION

  return (
    <RunesScreenLayout titleText={l`Settings updater`}>
      <View style={[a.px_lg, a.py_sm]}>
        <Admonition>
          This is a helper for enabling new features like post edits which Bluesky locks behind Growthbook feature gates.
        </Admonition>
      </View>
      <Toggle.Item
        name="featureGateUpdatesEnabled"
        label={l`Feature gate update prompts`}
        value={featureGateUpdatesEnabled}
        onChange={value => setPreference('featureGateUpdatesEnabled', value)}>
        <SettingsList.Item>
          <SettingsList.ItemText>
            <Trans>Feature gate update prompts</Trans>
          </SettingsList.ItemText>
          <Toggle.Platform />
        </SettingsList.Item>
      </Toggle.Item>
      <SettingsList.Item>
        <View style={[a.flex_1, a.gap_sm]}>
          <Text style={[a.font_bold]}>
            {updateAvailable
              ? l`Settings update available`
              : l`Settings are up to date`}
          </Text>
          <Text style={t.atoms.text_contrast_medium}>
            {updateAvailable
              ? `${defaultFeatureGatesUpdateRevision || l`None`} → ${FEATURE_GATES_REVISION}`
              : FEATURE_GATES_REVISION}
          </Text>
          {updateAvailable && <Text>{LAST_UPDATE_NOTE}</Text>}
        </View>
      </SettingsList.Item>
      {updateAvailable && (
        <FeatureGateChanges
          onApply={(changes, enableEuroskyVerifiers) => {
            applyDefaultFeatureGates(changes)
            void applyDefaultSettings(
              enableEuroskyVerifiers ? defaultSettings : {},
            )
          }}
        />
      )}
      <SettingsList.LinkItem
        to="/settings/runes/extra/feature-gates"
        label={l`Open Runes feature gate settings`}>
        <SettingsList.ItemIcon icon={BeakerIcon} />
        <SettingsList.ItemText>
          <Trans>Feature gates</Trans>
        </SettingsList.ItemText>
      </SettingsList.LinkItem>
    </RunesScreenLayout>
  )
}
