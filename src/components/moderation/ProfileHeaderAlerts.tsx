import {type StyleProp, type ViewStyle} from 'react-native'
import {type ModerationDecision} from '@bsky/sdk/moderation'

import {unique} from '#/lib/moderation'
import {ModerationLabels} from '#/components/moderation/ModerationLabels'
import * as Pills from '#/components/Pills'
import type * as bsky from '#/types/bsky'

export function ProfileHeaderAlerts({
  moderation,
  profile,
  style,
}: {
  moderation: ModerationDecision
  profile: bsky.profile.AnyProfileView
  style?: StyleProp<ViewStyle>
}) {
  const modui = moderation.ui('profileView')
  const mutedOnlyReposts = profile.viewer?.mutedOnlyReposts

  if (!mutedOnlyReposts && !modui.alert && !modui.inform) {
    return null
  }

  return (
    <Pills.Row size="lg" style={style}>
      {(modui.alert || modui.inform) && (
        <ModerationLabels
          causes={[...modui.alerts, ...modui.informs].filter(unique)}
          size="lg"
        />
      )}
      {mutedOnlyReposts && <Pills.MutedOnlyReposts size="lg" />}
    </Pills.Row>
  )
}
