import {useState} from 'react'
import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {
  setLongPressDelay,
  useLongPressDelay,
} from '#/state/preferences/long-press-delay'
import * as SettingsList from '#/screens/Settings/components/SettingsList'
import {atoms as a, useTheme} from '#/alf'
import {Slider} from '#/components/forms/Slider'
import * as TextField from '#/components/forms/TextField'
import {Clock_Stroke2_Corner0_Rounded as ClockIcon} from '#/components/icons/Clock'

const sliderMax = 1500
const marks = [100, 500, 1000, sliderMax]

export function LongPressDelay() {
  const {t: l} = useLingui()
  const t = useTheme()
  const delay = useLongPressDelay()
  const [draft, setDraft] = useState<string>()

  function commit(ms: number) {
    setDraft(undefined)
    if (ms !== delay) setLongPressDelay(ms)
  }

  return (
    <SettingsList.Group iconInset={false}>
      <SettingsList.ItemIcon icon={ClockIcon} />
      <SettingsList.ItemText>
        <Trans>Long press delay (ms)</Trans>
      </SettingsList.ItemText>
      <View style={[a.flex_row, a.align_center, a.gap_md, a.w_full]}>
        <TextField.Root style={{width: 80}}>
          <TextField.Input
            testID="longPressDelayInput"
            label={l`Long press delay in milliseconds`}
            accessibilityHint={l`Enter a value from 1 to 5000. The default is 500.`}
            inputMode="numeric"
            selectTextOnFocus
            returnKeyType="done"
            placeholder={null}
            value={draft ?? String(delay)}
            onChangeText={text => {
              if (/^\d*$/.test(text)) setDraft(text)
            }}
            onBlur={() => commit(draft ? Number(draft) : delay)}
          />
        </TextField.Root>
        <View style={a.flex_1} testID="longPressDelaySlider">
          <Slider
            value={Math.max(100, Math.min(sliderMax, delay))}
            minimumValue={100}
            maximumValue={sliderMax}
            step={100}
            trackMarks={marks}
            renderTrackMarkComponent={() => (
              <View
                style={[
                  a.rounded_full,
                  t.atoms.bg_contrast_200,
                  {width: 4, height: 4, left: 10, top: 8},
                ]}
              />
            )}
            minimumTrackStyle={{backgroundColor: t.palette.primary_500}}
            onValueChange={ms => setDraft(String(ms))}
            onSlidingComplete={commit}
          />
        </View>
      </View>
    </SettingsList.Group>
  )
}
