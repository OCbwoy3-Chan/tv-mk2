import {View} from 'react-native'
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler'
import {scheduleOnRN} from 'react-native-worklets'
import {useLingui} from '@lingui/react/macro'

import {useHaptics} from '#/lib/haptics'
import {atoms as a} from '#/alf'
import {dragPosition, dropSlot, HOLD_MS, type ImageDragProps} from './shared'

export function ImageDrag({
  drag,
  slots,
  index,
  count,
  step,
  onMove,
  onPress,
}: ImageDragProps) {
  const {t: l} = useLingui()
  const {dragStart, selection} = useHaptics()
  const pan = usePanGesture({
    enabled: count > 1,
    activateAfterLongPress: HOLD_MS,
    onActivate: () => {
      'worklet'
      drag.set(dragPosition(index, count, step, 0, 0))
      scheduleOnRN(dragStart)
    },
    onUpdate: e => {
      'worklet'
      const next = dragPosition(
        index,
        count,
        step,
        e.translationX,
        e.translationY,
      )
      if (drag.get()?.to !== next.to) scheduleOnRN(selection)
      drag.set(next)
    },
    onFinalize: e => {
      'worklet'
      const current = drag.get()
      if (current?.from !== index) return
      if (!e.canceled && current.to !== index) {
        // Commit the preview before clearing the drag, without waiting for React.
        slots.set(slots.get().map(slot => dropSlot(slot, current)))
        scheduleOnRN(onMove, current.to)
      }
      drag.set(null)
    },
  })
  const tap = useTapGesture({
    onActivate: () => {
      'worklet'
      scheduleOnRN(onPress)
    },
  })
  const gesture = useCompetingGestures(pan, tap)

  const actions = [
    {name: 'activate'},
    ...(index > 0 ? [{name: 'earlier', label: l`Move image earlier`}] : []),
    ...(index < count - 1 ? [{name: 'later', label: l`Move image later`}] : []),
  ]
  return (
    <GestureDetector gesture={gesture}>
      <View
        testID="composerImageDrag"
        style={[a.absolute, a.inset_0]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={l`Add alt text`}
        accessibilityHint={
          count > 1 ? l`Hold and drag to reorder images` : undefined
        }
        accessibilityActions={actions}
        onAccessibilityAction={({nativeEvent: {actionName}}) => {
          if (actionName === 'activate') onPress()
          if (actionName === 'earlier') onMove(index - 1)
          if (actionName === 'later') onMove(index + 1)
        }}
      />
    </GestureDetector>
  )
}
