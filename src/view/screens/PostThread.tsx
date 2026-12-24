import {msg} from '@lingui/core/macro'
import {useLingui} from '@lingui/react'

import {useSetTitle} from '#/lib/hooks/useSetTitle'
import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
} from '#/lib/routes/types'
import {makeRecordUri} from '#/lib/strings/url-helpers'
import {userStyle} from '#/lib/userstyles'
import {useProfileQuery} from '#/state/queries/profile'
import {useResolveDidQuery} from '#/state/queries/resolve-uri'
import {PostThread} from '#/screens/PostThread'
import * as Layout from '#/components/Layout'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'PostThread'>
export function PostThreadScreen({route, navigation}: Props) {
  const {_} = useLingui()
  const {view, ...postParams} = route.params
  const {name, rkey} = postParams
  const uri = makeRecordUri(name, 'app.bsky.feed.post', rkey)

  const {data: resolvedDid} = useResolveDidQuery(name)
  const {data: profile} = useProfileQuery({did: resolvedDid})

  useSetTitle(profile ? _(msg`Post by @${profile.handle}`) : undefined)

  return (
    <Layout.Screen
      testID="postThreadScreen"
      style={userStyle('wsky-screen--post-thread')}>
      <PostThread
        /*
         * Navigating to another post can reuse this screen with new params,
         * e.g. "View post" after replying. Start that post's thread afresh,
         * rather than keep state such as reader view from the last one.
         */
        key={uri}
        uri={uri}
        // `view` can be a web query param, so validate it
        initialView={view === 'reader' ? 'reader' : undefined}
        onReaderChange={enabled => {
          navigation.replaceParams(
            enabled ? {...postParams, view: 'reader'} : postParams,
          )
        }}
      />
    </Layout.Screen>
  )
}
