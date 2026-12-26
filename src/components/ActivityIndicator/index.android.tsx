import {
  ActivityIndicator as SystemIndicator,
  type ActivityIndicatorProps,
  processColor,
  View,
  type ViewProps,
} from 'react-native'
import {useReducedMotion} from 'react-native-reanimated'
import {
  requireNativeViewManager,
  requireOptionalNativeModule,
} from 'expo-modules-core'

import {atoms as a, useTheme} from '#/alf'

const name = 'WitchskyLoadingIndicator'
const ExpressiveIndicator = requireOptionalNativeModule(name)
  ? requireNativeViewManager<ViewProps & {color: number; animating: boolean}>(
      name,
    )
  : null

export function ActivityIndicator(props: ActivityIndicatorProps) {
  const t = useTheme()
  const reduceMotion = useReducedMotion()
  const {
    size = 'small',
    color,
    animating = true,
    hidesWhenStopped = true,
    style,
    ...rest
  } = props
  const tint = processColor(color ?? t.palette.primary_500)
  if (!ExpressiveIndicator || typeof tint !== 'number') {
    return <SystemIndicator {...props} />
  }
  const dimension = size === 'small' ? 20 : size === 'large' ? 36 : size
  return (
    <View
      accessibilityRole="progressbar"
      {...rest}
      style={[a.align_center, a.justify_center, style]}>
      <ExpressiveIndicator
        color={tint}
        animating={animating && !reduceMotion}
        style={{
          width: dimension,
          height: dimension,
          opacity: !animating && hidesWhenStopped ? 0 : 1,
        }}
      />
    </View>
  )
}
