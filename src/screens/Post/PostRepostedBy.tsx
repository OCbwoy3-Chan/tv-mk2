import {Plural, Trans} from '@lingui/react/macro'

import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
} from '#/lib/routes/types'
import {makeRecordUri} from '#/lib/strings/url-helpers'
import {PostRepostedBy as PostRepostedByComponent} from '#/view/com/post-thread/PostRepostedBy'
import * as Layout from '#/components/Layout'
import {ProfileGridToggle} from '#/components/ProfileGrid'
import {usePostEngagement} from './usePostEngagement'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'PostRepostedBy'>
export const PostRepostedByScreen = ({route}: Props) => {
  const {name, rkey} = route.params
  const uri = makeRecordUri(name, 'app.bsky.feed.post', rkey)
  const {headerPost} = usePostEngagement(uri, 'repostCount')

  return (
    <Layout.Screen>
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            <Trans>Reposted By</Trans>
          </Layout.Header.TitleText>
          <Layout.Header.SubtitleText>
            {headerPost?.repostCount == null ? (
              '\u00a0'
            ) : (
              <Plural
                value={headerPost.repostCount}
                one="# repost"
                other="# reposts"
              />
            )}
          </Layout.Header.SubtitleText>
        </Layout.Header.Content>
        <Layout.Header.Slot>
          <ProfileGridToggle />
        </Layout.Header.Slot>
      </Layout.Header.Outer>
      <PostRepostedByComponent uri={uri} />
    </Layout.Screen>
  )
}
