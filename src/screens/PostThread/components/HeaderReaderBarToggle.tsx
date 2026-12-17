import {useLingui} from '@lingui/react/macro'

import {HITSLOP_10} from '#/lib/constants'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {Button, ButtonIcon} from '#/components/Button'
import {DotGrid3x1_Stroke2_Corner0_Rounded as DotsIcon} from '#/components/icons/DotGrid'

/**
 * Shows or hides the reader view's floating bar of post actions. Takes the
 * place of the thread options while reading.
 */
export function HeaderReaderBarToggle({
  visible,
  onPress,
}: {
  visible: boolean
  onPress: () => void
}) {
  const {t: l} = useLingui()
  const enableSquareButtons = useEnableSquareButtons()

  return (
    <Button
      label={visible ? l`Hide post actions` : l`Show post actions`}
      size="small"
      variant="ghost"
      color={visible ? 'primary' : 'secondary'}
      shape={enableSquareButtons ? 'square' : 'round'}
      hitSlop={HITSLOP_10}
      onPress={onPress}>
      <ButtonIcon icon={DotsIcon} size="md" />
    </Button>
  )
}
