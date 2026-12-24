import {useEffect, useRef} from 'react'
import {
  findNodeHandle,
  processColor,
  RefreshControl as NativeRefreshControl,
  type RefreshControlProps,
} from 'react-native'
import {useReducedMotion} from 'react-native-reanimated'
import {requireOptionalNativeModule} from 'expo-modules-core'

import {useTheme} from '#/alf'

const indicator = requireOptionalNativeModule<{
  setRefreshIndicator?: (
    tag: number,
    color: number,
    animate: boolean,
  ) => Promise<void>
}>('WitchskyLoadingIndicator')

export function RefreshControl(props: RefreshControlProps) {
  const t = useTheme()
  const ref = useRef<NativeRefreshControl>(null)
  const color = processColor(t.palette.primary_500)
  const reduceMotion = useReducedMotion()
  const animate = props.refreshing && !reduceMotion

  useEffect(() => {
    const tag = findNodeHandle(ref.current)
    if (tag != null && typeof color === 'number') {
      // The list can unmount before Expo resolves its native view tag.
      indicator?.setRefreshIndicator?.(tag, color, animate).catch(() => {})
    }
  }, [color, animate])

  return (
    <NativeRefreshControl
      {...props}
      ref={ref}
      progressBackgroundColor={t.atoms.bg_contrast_25.backgroundColor}
    />
  )
}
