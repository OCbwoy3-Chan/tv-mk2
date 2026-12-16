import {Trans, useLingui} from '@lingui/react/macro'

import {HITSLOP_10} from '#/lib/constants'
import {atoms as a} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {PageText_Stroke2_Corner0_Rounded as PageText} from '#/components/icons/PageText'

/**
 * Quick toggle for the thread reader view, shown when the thread contains an
 * OP self-thread chain. It stays highlighted while reader view is on.
 */
export function HeaderReaderToggle({
  active,
  onPress,
}: {
  active: boolean
  onPress: () => void
}) {
  const {t: l} = useLingui()

  return (
    <Button
      // Matches the visible text, so voice control can find it by name
      label={active ? l`Exit reader view` : l`Read thread`}
      size="small"
      variant="ghost"
      color={active ? 'primary' : 'secondary'}
      hitSlop={HITSLOP_10}
      style={[a.z_50]}
      onPress={onPress}>
      <ButtonIcon icon={PageText} size="md" />
      <ButtonText>
        <Trans comment="Header button that opens a thread in reader view, as one post">
          Read thread
        </Trans>
      </ButtonText>
    </Button>
  )
}
