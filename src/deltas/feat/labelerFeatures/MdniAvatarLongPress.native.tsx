import {
  GestureDetector,
  useLongPressGesture,
} from 'react-native-gesture-handler'

import {useHaptics} from '#/lib/haptics'

export function MdniAvatarLongPress({
  children,
  onLongPress,
}: {
  children: React.ReactElement
  onLongPress: () => void
}) {
  const haptics = useHaptics()
  const gesture = useLongPressGesture({
    cancelsJSResponder: true,
    runOnJS: true,
    onActivate: () => {
      haptics.longPress()
      onLongPress()
    },
  })

  return <GestureDetector gesture={gesture}>{children}</GestureDetector>
}
