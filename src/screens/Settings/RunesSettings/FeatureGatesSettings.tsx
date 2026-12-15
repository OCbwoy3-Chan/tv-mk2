import {setStringAsync} from 'expo-clipboard'
import {Trans, useLingui} from '@lingui/react/macro'

import * as SettingsList from '#/screens/Settings/components/SettingsList'
import {atoms as a} from '#/alf'
import {Admonition} from '#/components/Admonition'
import * as Toggle from '#/components/forms/Toggle'
import * as Toast from '#/components/Toast'
import {Features, features} from '#/analytics/features'
import {defaultFeatureGates} from '#/deltas/defaultFeatureGates'
import {device, useStorage} from '#/storage'
import {RunesScreenLayout} from './components/RunesScreenLayout'

export function RunesExtraFeatureGatesSettingsScreen() {
  const {t: l} = useLingui()
  const [featureGateOverrides, setFeatureGateOverrides] = useStorage(device, [
    'featureGateOverrides',
  ])

  const featureGates = Object.values(Features).map(gate => {
    const hasOverride = Object.prototype.hasOwnProperty.call(
      featureGateOverrides ?? {},
      gate,
    )
    const value = hasOverride
      ? (featureGateOverrides?.[gate] ?? false)
      : features.isOn(gate)
    return [gate, value] as const
  })

  async function copyFeatureGates() {
    try {
      const copied = await setStringAsync(
        JSON.stringify(Object.fromEntries(featureGates), null, 2),
      )
      if (copied) {
        Toast.show(l`Copied to clipboard`, {type: 'success'})
        return
      }
    } catch {
      // Web clipboard access can be denied.
    }
    Toast.show(l`Couldn’t copy to clipboard`, {type: 'error'})
  }

  return (
    <RunesScreenLayout titleText={l`Feature gates`}>
      <SettingsList.Item>
        <Admonition type="info" style={[a.flex_1]}>
          <Trans>
            These switches force local overrides for GrowthBook feature gates on
            this device.
          </Trans>
        </Admonition>
      </SettingsList.Item>
      <SettingsList.PressableItem
        label={l`Copy feature gates as JSON`}
        onPress={copyFeatureGates}>
        <SettingsList.ItemText>
          <Trans>Copy feature gates as JSON</Trans>
        </SettingsList.ItemText>
      </SettingsList.PressableItem>
      {featureGates.map(([gate, value]) => {
        return (
          <Toggle.Item
            key={gate}
            name={gate}
            label={gate}
            value={value}
            onChange={next =>
              setFeatureGateOverrides({
                ...(featureGateOverrides ?? {}),
                [gate]: next,
              })
            }>
            <SettingsList.Item>
              <SettingsList.ItemText>{gate}</SettingsList.ItemText>
              <Toggle.Platform />
            </SettingsList.Item>
          </Toggle.Item>
        )
      })}
      <SettingsList.PressableItem
        label={l`Reset all feature gate overrides`}
        onPress={() => setFeatureGateOverrides(defaultFeatureGates)}>
        <SettingsList.ItemText>
          Reset all feature gate overrides
        </SettingsList.ItemText>
      </SettingsList.PressableItem>
    </RunesScreenLayout>
  )
}
