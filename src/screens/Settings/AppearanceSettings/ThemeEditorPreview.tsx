import {useState} from 'react'
import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {getShapeStyle} from '#/lib/shapes'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {Slider} from '#/components/forms/Slider'
import * as Toggle from '#/components/forms/Toggle'
import {Bubble_Stroke2_Corner2_Rounded as Reply} from '#/components/icons/Bubble'
import {Heart2_Filled_Stroke2_Corner0_Rounded as Heart} from '#/components/icons/Heart2'
import {Repost_Stroke2_Corner2_Rounded as Repost} from '#/components/icons/Repost'
import {Sparkle_Stroke2_Corner0_Rounded_Filled as Sparkle} from '#/components/icons/Sparkle'
import {Text} from '#/components/Typography'
import {DEFAULT_ACTIVE_THEME} from '#/features/themes/catalog'
import {resolveHueRecord} from '#/features/themes/hue'
import {
  isHueTheme,
  isMaterialYouTheme,
  type ThemeColorSet,
  type ThemeRecord,
} from '#/features/themes/types'
import {isHexColor} from './ThemeEditorColors'

export function ThemeEditorPreview({
  record,
  selected,
  onToggleHue,
}: {
  record: ThemeRecord
  selected: ThemeColorSet
  onToggleHue: (enabled: boolean) => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const shape = useEnableSquareButtons()
  const [hue, setHue] = useState(0)
  const enabled = isHueTheme(record)
  // Only rotate the preview. The authored palette is always the slider's zero point.
  const palette = {...selected.colors}
  for (const key of Object.keys(palette) as (keyof typeof palette)[]) {
    // A partially typed hex value cannot be passed to the hue converter.
    if (!isHexColor(palette[key]))
      palette[key] = DEFAULT_ACTIVE_THEME[record.mode].record.base.colors[key]
  }
  const {colors} = resolveHueRecord(
    {...record, base: {...selected, colors: palette}, variants: undefined},
    hue,
  ).base

  return (
    <View
      style={[
        a.border,
        a.overflow_hidden,
        getShapeStyle(shape, a.rounded_lg, a.rounded_lg),
        t.atoms.border_contrast_low,
      ]}>
      <View
        testID="themeEditorPreview"
        accessibilityLabel={l`Theme preview`}
        accessibilityHint=""
        style={[
          a.flex_row,
          a.p_lg,
          a.gap_md,
          {backgroundColor: colors.canvas},
        ]}>
        <View
          style={[
            a.align_center,
            a.justify_center,
            getShapeStyle(shape, a.rounded_md, a.rounded_full),
            {width: 42, height: 42, backgroundColor: colors.accentSoft},
          ]}>
          <Sparkle size="lg" fill={colors.accent} />
        </View>
        <View style={[a.flex_1, a.gap_md]}>
          <View style={[a.flex_row, a.align_center, a.gap_sm]}>
            <View style={[a.flex_1, a.gap_2xs]}>
              <Text
                emoji
                numberOfLines={1}
                style={[a.text_lg, a.font_bold, {color: colors.text}]}>
                {record.name.trim() || l`Theme preview`}
              </Text>
              <Text emoji numberOfLines={1} style={[{color: colors.textMuted}]}>
                {selected.name || l`Untitled variant`}
              </Text>
            </View>
            <View
              style={[
                a.px_md,
                a.py_sm,
                getShapeStyle(shape, a.rounded_sm, a.rounded_full),
                {backgroundColor: colors.accent},
              ]}>
              <Text style={[a.font_bold, {color: colors.onAccent}]}>
                <Trans>Follow</Trans>
              </Text>
            </View>
          </View>
          <Text
            emoji
            numberOfLines={3}
            style={[a.text_md, a.leading_snug, {color: colors.text}]}>
            {record.description?.trim() ||
              l`Here’s how a post will look in your theme.`}{' '}
            <Text style={[a.text_md, {color: colors.accent}]}>#Witchsky</Text>
          </Text>
          <View style={[a.flex_row, a.align_center, a.gap_3xl]}>
            <Reply size="md" fill={colors.textMuted} />
            <Repost size="md" fill={colors.positive} />
            <Heart size="md" fill={colors.favorite} />
          </View>
        </View>
      </View>
      {!isMaterialYouTheme(record) && (
        <View
          style={[
            a.border_t,
            a.p_md,
            t.atoms.border_contrast_low,
            t.atoms.bg_contrast_25,
          ]}>
          <Toggle.Item
            testID="themeHueToggle"
            name="hue"
            label={l`Enable hue slider`}
            value={enabled}
            onChange={value => {
              setHue(0)
              onToggleHue(value)
            }}>
            <View style={[a.flex_1, a.gap_xs]}>
              <Toggle.LabelText style={[a.text_md]}>
                <Trans>Hue slider</Trans>
              </Toggle.LabelText>
              <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                <Trans>Let people adjust the hue of this theme.</Trans>
              </Text>
            </View>
            <Toggle.Switch />
          </Toggle.Item>
          {enabled && (
            <View style={[a.mt_md]} testID="themeHuePreview">
              <View style={[a.flex_row, a.align_center, a.justify_between]}>
                <Text style={[a.font_medium]}>
                  <Trans>Preview only: {hue}°</Trans>
                </Text>
                <Button
                  label={l`Reset hue preview`}
                  size="tiny"
                  color="secondary"
                  disabled={hue === 0}
                  onPress={() => setHue(0)}>
                  <ButtonText>
                    <Trans>Reset</Trans>
                  </ButtonText>
                </Button>
              </View>
              <Slider
                minimumValue={-180}
                maximumValue={180}
                value={hue}
                onValueChange={setHue}
                minimumTrackStyle={{backgroundColor: colors.accent}}
              />
            </View>
          )}
        </View>
      )}
    </View>
  )
}
