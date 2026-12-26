import {useState} from 'react'
import {Alert, type GestureResponderEvent} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {useTheme, web} from '#/alf'
import * as Tooltip from '#/components/Tooltip'
import {Text, type TextProps} from '#/components/Typography'
import {TONE_INDICATORS} from '#/deltas/feat/toneIndicators'
import {IS_NATIVE, IS_WEB} from '#/env'

export function ToneIndicator({
  indicator,
  text = `/${indicator}`,
  style,
  selectable,
  getTouchPoint,
}: {
  indicator: keyof typeof TONE_INDICATORS
  text?: string
  style?: TextProps['style']
  selectable?: boolean
  getTouchPoint?: () => {x: number; y: number} | undefined
}) {
  const t = useTheme()
  const {t: l, i18n} = useLingui()
  const [tooltipVisible, setTooltipVisible] = useState(false)
  const [point, setPoint] = useState<{x: number; y: number}>()
  const meaning = i18n._(TONE_INDICATORS[indicator])

  function onPress(event: GestureResponderEvent) {
    event.preventDefault()
    event.stopPropagation()
    if (IS_WEB && window.getSelection()?.isCollapsed === false) return
    if (IS_NATIVE && !tooltipVisible) {
      const {pageX, pageY} = event.nativeEvent
      const anchor =
        Number.isFinite(pageX) && Number.isFinite(pageY)
          ? {x: pageX, y: pageY}
          : getTouchPoint?.()
      if (!anchor) {
        // Accessibility activation and UITextView's fragment events can lack coordinates.
        Alert.alert(text, meaning)
        return
      }
      setPoint(anchor)
    }
    setTooltipVisible(visible => !visible)
  }

  const label = (
    <Text
      testID={`toneIndicator-${indicator}`}
      accessibilityRole="button"
      accessibilityLabel={l`Tone indicator ${text}: ${meaning}`}
      accessibilityHint={l`Shows the meaning in a tooltip`}
      accessibilityState={{expanded: tooltipVisible}}
      selectable={selectable}
      style={[style, t.atoms.bg_contrast_50]}
      onPress={onPress}
      {...web({
        tabIndex: 0,
        onKeyDown: (event: React.KeyboardEvent) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          event.stopPropagation()
          if (!event.repeat) setTooltipVisible(visible => !visible)
        },
      })}>
      {text}
    </Text>
  )

  return (
    <Tooltip.Outer
      color="primary"
      visible={tooltipVisible}
      onVisibleChange={setTooltipVisible}>
      {IS_NATIVE ? (
        <>
          {label}
          {point && <Tooltip.Target point={point} />}
        </>
      ) : (
        <Tooltip.Target
          style={web({display: 'inline', verticalAlign: 'baseline'})}>
          {label}
        </Tooltip.Target>
      )}
      <Tooltip.BubbleText label={meaning}>{meaning}</Tooltip.BubbleText>
    </Tooltip.Outer>
  )
}
