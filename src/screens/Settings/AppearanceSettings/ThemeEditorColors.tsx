import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {getShapeStyle} from '#/lib/shapes'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {atoms as a, useTheme} from '#/alf'
import * as TextField from '#/components/forms/TextField'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {type SemanticColors} from '#/features/themes/types'

export function isHexColor(value: string) {
  return /^#[0-9a-f]{6}$/i.test(value)
}

export function ThemeEditorColors({
  base,
  overrides,
  onChange,
}: {
  base: SemanticColors
  overrides?: Partial<SemanticColors>
  onChange: (key: keyof SemanticColors, value: string) => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const shape = useEnableSquareButtons()
  const groups = [
    {
      title: l`Backgrounds and borders`,
      roles: [
        ['canvas', l`Canvas`, l`App background`],
        ['surface', l`Surface`, l`Cards and controls`],
        ['surfaceRaised', l`Raised surface`, l`Menus and overlays`],
        ['border', l`Border`, l`Dividers and outlines`],
      ],
    },
    {
      title: l`Text and accents`,
      roles: [
        ['text', l`Text`, l`Primary content`],
        ['textMuted', l`Muted text`, l`Metadata and hints`],
        ['accent', l`Accent`, l`Links and primary actions`],
        ['accentSoft', l`Soft accent`, l`Selected backgrounds`],
        ['onAccent', l`On accent`, l`Text on primary buttons`],
      ],
    },
    {
      title: l`Feedback`,
      roles: [
        ['positive', l`Positive`, l`Success states`],
        ['warning', l`Warning`, l`Caution states`],
        ['critical', l`Critical`, l`Errors and destructive actions`],
        ['favorite', l`Favorite`, l`Likes and favorites`],
      ],
    },
  ] as const

  return (
    <>
      {groups.map(({title, roles}) => (
        <View key={title} style={[a.gap_md]}>
          <Text style={[a.text_lg, a.font_bold]}>{title}</Text>
          <View
            style={[
              a.border,
              a.px_md,
              t.atoms.border_contrast_low,
              getShapeStyle(shape, a.rounded_lg, a.rounded_lg),
            ]}>
            {roles.map(([key, label, help], index) => {
              const value = (overrides ?? base)[key] ?? ''
              const color = value || base[key]
              const valid = isHexColor(color)
              return (
                <View
                  key={key}
                  style={[
                    a.flex_row,
                    a.align_center,
                    a.gap_sm,
                    a.py_sm,
                    index > 0 && a.border_t,
                    t.atoms.border_contrast_low,
                  ]}>
                  <View style={[a.flex_1, a.gap_2xs]}>
                    <Text style={[a.text_md, a.font_semi_bold]}>{label}</Text>
                    <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                      {help}
                    </Text>
                  </View>
                  <View style={{width: 136}}>
                    <TextField.Root
                      isInvalid={!valid}
                      style={[a.px_sm, a.gap_xs]}>
                      <View
                        style={[
                          a.z_20,
                          a.border,
                          t.atoms.border_contrast_low,
                          getShapeStyle(shape, a.rounded_xs, a.rounded_sm),
                          {
                            width: 26,
                            height: 26,
                            backgroundColor: valid ? color : 'transparent',
                          },
                        ]}>
                        {IS_WEB && (
                          <input
                            type="color"
                            aria-label={l`Pick a color for ${label}`}
                            value={valid ? color : '#000000'}
                            onClick={event => event.stopPropagation()}
                            onChange={event =>
                              onChange(key, event.target.value)
                            }
                            style={{
                              cursor: 'pointer',
                              width: '100%',
                              height: '100%',
                              opacity: 0,
                            }}
                          />
                        )}
                      </View>
                      <TextField.Input
                        testID={`themeColor-${key}`}
                        label={label}
                        value={value}
                        placeholder={overrides ? base[key] : '#RRGGBB'}
                        selectTextOnFocus
                        autoCapitalize="none"
                        autoCorrect={false}
                        onChangeText={text => onChange(key, text.trim())}
                      />
                    </TextField.Root>
                  </View>
                </View>
              )
            })}
          </View>
        </View>
      ))}
    </>
  )
}
