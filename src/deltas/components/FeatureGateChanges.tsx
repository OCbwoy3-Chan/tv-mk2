import {useState} from 'react'
import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import * as SettingsList from '#/screens/Settings/components/SettingsList'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Toggle from '#/components/forms/Toggle'
import {Text} from '#/components/Typography'
import {getFeatureGateChanges} from '#/deltas/defaultFeatureGates'
import {useDeltasPreferences} from '#/deltas/preferences'
import {device, useStorage} from '#/storage'

export function FeatureGateChanges({
  onApply,
}: {
  onApply: (
    changes: Record<string, boolean>,
    enableEuroskyVerifiers: boolean,
  ) => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const [overrides] = useStorage(device, ['featureGateOverrides'])
  const [excluded, setExcluded] = useState<string[]>([])
  const changes = getFeatureGateChanges(overrides)
  const {trustEuroskyVerifiers} = useDeltasPreferences()
  const [enableEuroskyVerifiers, setEnableEuroskyVerifiers] = useState(true)

  function update() {
    onApply(
      Object.fromEntries(
        changes
          .filter(({gate}) => !excluded.includes(gate))
          .map(({gate, after}) => [gate, after]),
      ),
      !trustEuroskyVerifiers && enableEuroskyVerifiers,
    )
  }

  return (
    <>
      {(changes.length > 0 || !trustEuroskyVerifiers) && (
        <SettingsList.Item>
          <Text style={t.atoms.text_contrast_medium}>
            <Trans>The currently selected changes will be applied when you press "Update".</Trans>
          </Text>
        </SettingsList.Item>
      )}
      {changes.map(({gate, before, after}) => (
        <Toggle.Item
          key={gate}
          name={gate}
          label={l`Apply change to ${gate}`}
          value={!excluded.includes(gate)}
          onChange={selected =>
            setExcluded(previous =>
              selected
                ? previous.filter(value => value !== gate)
                : [...previous, gate],
            )
          }>
          <SettingsList.Item>
            <View style={[a.flex_1, a.gap_2xs]}>
              <Text>{gate}</Text>
              <View style={[a.flex_row, a.gap_xs, a.align_center]}>
                <Text style={t.atoms.text_contrast_medium}>
                  {before ? l`On` : l`Off`}
                </Text>
                <Text style={t.atoms.text_contrast_medium}>→</Text>
                <Text style={a.font_semi_bold}>
                  {after ? l`On` : l`Off`}
                </Text>
              </View>
            </View>
            <Toggle.Platform />
          </SettingsList.Item>
        </Toggle.Item>
      ))}
      {!trustEuroskyVerifiers && (
        <Toggle.Item
          name="trustEuroskyVerifiers"
          label={l`Enable trusted Eurosky verifiers`}
          value={enableEuroskyVerifiers}
          onChange={setEnableEuroskyVerifiers}>
          <SettingsList.Item>
            <View style={[a.flex_1, a.gap_2xs]}>
              <Text>
                <Trans>Trusted Eurosky verifiers</Trans>
              </Text>
              <Text style={t.atoms.text_contrast_medium}>
                <Trans>Off → On</Trans>
              </Text>
            </View>
            <Toggle.Platform />
          </SettingsList.Item>
        </Toggle.Item>
      )}
      {!changes.length && trustEuroskyVerifiers && (
        <SettingsList.Item>
          <Text>
            <Trans>There are no settings changes.</Trans>
          </Text>
        </SettingsList.Item>
      )}
      <SettingsList.Item>
        <Button
          style={a.flex_1}
          label={l`Apply selected changes`}
          size="large"
          color="primary"
          onPress={update}>
          <ButtonText>
            <Trans>Update</Trans>
          </ButtonText>
        </Button>
      </SettingsList.Item>
    </>
  )
}
