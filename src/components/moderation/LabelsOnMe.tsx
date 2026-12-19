import {type StyleProp, View, type ViewStyle} from 'react-native'
import {msg} from '@lingui/core/macro'
import {useLingui} from '@lingui/react'
import {Plural} from '@lingui/react/macro'

import {filterUserFacingLabels} from '#/lib/moderation'
import {useSession} from '#/state/session'
import {atoms as a} from '#/alf'
import {
  Button,
  ButtonIcon,
  type ButtonSize,
  ButtonText,
} from '#/components/Button'
import {CircleInfo_Stroke2_Corner0_Rounded as CircleInfo} from '#/components/icons/CircleInfo'
import {
  LabelsDialog,
  useLabelsDialogControl,
} from '#/components/moderation/LabelsDialog'
import {useLabelPresentation, usePostLabelContext} from '#/deltas/feat/labelerFeatures/hooks'
import {type app, type com} from '#/lexicons'

export function LabelsOnMe({
  type = 'account',
  labelContext = 'account',
  labels,
  size,
  style,
}: {
  type?: 'account' | 'content'
  labelContext?: 'account' | 'feed' | 'thread'
  labels: com.atproto.label.defs.Label[] | undefined
  size?: ButtonSize
  style?: StyleProp<ViewStyle>
}) {
  const {visible} = useLabelPresentation(labelContext)
  const {_} = useLingui()
  const {currentAccount} = useSession()
  const control = useLabelsDialogControl()

  if (!labels || !currentAccount) {
    return null
  }
  labels = filterUserFacingLabels(labels, currentAccount.did).filter(visible)
  if (!labels.length) {
    return null
  }

  return (
    <View style={[a.flex_row, style]}>
      <LabelsDialog control={control} labels={labels} type={type} />

      <Button
        variant="solid"
        color="secondary"
        size={size || 'small'}
        label={_(msg`View information about these labels`)}
        onPress={() => {
          control.open()
        }}>
        <ButtonIcon position="left" icon={CircleInfo} />
        <ButtonText style={[a.leading_snug]}>
          {type === 'account' ? (
            <Plural
              value={labels.length}
              one="# account label"
              other="# account labels"
            />
          ) : (
            <Plural
              value={labels.length}
              one="# content label"
              other="# content labels"
            />
          )}
        </ButtonText>
      </Button>
    </View>
  )
}

export function LabelsOnMyPost({
  post,
  style,
  labelContext,
}: {
  labelContext?: 'feed' | 'thread'
  post: app.bsky.feed.defs.PostView
  style?: StyleProp<ViewStyle>
}) {
  const postContext = usePostLabelContext()
  const {currentAccount} = useSession()
  if (post.author.did !== currentAccount?.did) {
    return null
  }
  return (
    <LabelsOnMe labelContext={labelContext ?? postContext} type="content" labels={post.labels} size="tiny" style={style} />
  )
}
