import {Plural, Trans, useLingui} from '@lingui/react/macro'

import {useSetTitle} from '#/lib/hooks/useSetTitle'
import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
} from '#/lib/routes/types'
import {getAuthorPrimaryName} from '#/lib/strings/display-names'
import {useHideDisplayNames} from '#/state/preferences/hide-display-names'
import {useProfileQuery} from '#/state/queries/profile'
import {useResolveDidQuery} from '#/state/queries/resolve-uri'
import {ProfileFollowers as ProfileFollowersComponent} from '#/view/com/profile/ProfileFollowers'
import * as Layout from '#/components/Layout'
import {ProfileGridToggle} from '#/components/ProfileGrid'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'ProfileFollowers'>
export const ProfileFollowersScreen = ({route}: Props) => {
  const {name} = route.params
  const {t: l} = useLingui()
  const hideDisplayNames = useHideDisplayNames()

  const {data: resolvedDid} = useResolveDidQuery(name)
  const {data: profile} = useProfileQuery({
    did: resolvedDid ?? (name.startsWith('did:') ? name : undefined),
  })

  useSetTitle(profile ? l`People following @${profile.handle}` : undefined)

  return (
    <Layout.Screen testID="profileFollowersScreen">
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            {profile ? (
              getAuthorPrimaryName(profile, {hideDisplayNames})
            ) : (
              <Trans>Followers</Trans>
            )}
          </Layout.Header.TitleText>
          <Layout.Header.SubtitleText>
            {profile?.followersCount == null ? (
              '\u00a0'
            ) : (
              <Plural
                value={profile.followersCount}
                one="# follower"
                other="# followers"
              />
            )}
          </Layout.Header.SubtitleText>
        </Layout.Header.Content>
        <Layout.Header.Slot>
          <ProfileGridToggle />
        </Layout.Header.Slot>
      </Layout.Header.Outer>
      <ProfileFollowersComponent name={name} />
    </Layout.Screen>
  )
}
