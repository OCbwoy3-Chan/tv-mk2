import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {useProfileQuery} from '#/state/queries/profile'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonIcon} from '#/components/Button'
import {Trash_Stroke2_Corner0_Rounded as Trash} from '#/components/icons/Trash'
import * as ProfileCard from '#/components/ProfileCard'
import {Text} from '#/components/Typography'

export function VerifierAccount({did, onRemove}: {did: string; onRemove?: () => void}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {data: profile} = useProfileQuery({did, batch: true})
  const moderationOpts = useModerationOpts()
  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      {profile && moderationOpts ? (
        <>
          <ProfileCard.Avatar profile={profile} moderationOpts={moderationOpts} disabledPreview />
          <View style={a.flex_1}>
            <ProfileCard.NameAndHandle profile={profile} moderationOpts={moderationOpts} />
          </View>
        </>
      ) : (
        <>
          <ProfileCard.AvatarPlaceholder />
          <Text style={[a.flex_1, t.atoms.text_contrast_medium]}>{did}</Text>
        </>
      )}
      {onRemove && (
        <Button label={l`Remove selected verifier`} size="small" variant="ghost" color="secondary" shape="round" onPress={onRemove}>
          <ButtonIcon icon={Trash} />
        </Button>
      )}
    </View>
  )
}
