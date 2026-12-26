import {useState} from 'react'
import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {HITSLOP_10} from '#/lib/constants'
import {makeTopicLink} from '#/lib/routes/links'
import {shareUrl} from '#/lib/sharing'
import {enforceLen} from '#/lib/strings/helpers'
import {useDisableInfiniteScroll} from '#/state/preferences/disable-infinite-scroll'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {useSearchPostsV2Query} from '#/state/queries/search-posts-v2'
import {Pager} from '#/view/com/pager/Pager'
import {TabBar} from '#/view/com/pager/TabBar'
import {atoms as a, web} from '#/alf'
import {Button, ButtonIcon} from '#/components/Button'
import {ArrowOutOfBoxModified_Stroke2_Corner2_Rounded as Share} from '#/components/icons/ArrowOutOfBox'
import * as Layout from '#/components/Layout'
import {TopicPostList} from '#/components/Post/TopicPostList'

/** Keep existing topic links usable when native topic feeds are disabled. */
export function SearchTopicScreen({topic}: {topic: string}) {
  const {t: l} = useLingui()
  const enableSquareButtons = useEnableSquareButtons()
  const headerTitle = enforceLen(topic, 24, true, 'middle')
  const onShare = () => {
    void shareUrl(
      new URL(makeTopicLink(topic), 'https://tenna.party').toString(),
    )
  }
  const [activeTab, setActiveTab] = useState(0)
  const sections = [l`Top`, l`Latest`]

  return (
    <Layout.Screen>
      <Pager
        onPageSelected={setActiveTab}
        renderTabBar={props => (
          <Layout.Center style={[a.z_10, web([a.sticky, {top: 0}])]}>
            <Layout.Header.Outer noBottomBorder>
              <Layout.Header.BackButton />
              <Layout.Header.Content>
                <Layout.Header.TitleText>{headerTitle}</Layout.Header.TitleText>
              </Layout.Header.Content>
              <Layout.Header.Slot>
                <Button
                  label={l`Share`}
                  size="small"
                  variant="ghost"
                  color="primary"
                  shape={enableSquareButtons ? 'square' : 'round'}
                  onPress={onShare}
                  hitSlop={HITSLOP_10}
                  style={[{right: -3}]}>
                  <ButtonIcon icon={Share} size="md" />
                </Button>
              </Layout.Header.Slot>
            </Layout.Header.Outer>
            <TabBar items={sections} {...props} />
          </Layout.Center>
        )}
        initialPage={0}>
        <View>
          <TopicScreenTab topic={topic} sort="top" active={activeTab === 0} />
        </View>
        <View>
          <TopicScreenTab
            topic={topic}
            sort="latest"
            active={activeTab === 1}
          />
        </View>
      </Pager>
    </Layout.Screen>
  )
}

function TopicScreenTab({
  topic,
  sort,
  active,
}: {
  topic: string
  sort: 'top' | 'latest'
  active: boolean
}) {
  const paginated = useDisableInfiniteScroll()
  const results = useSearchPostsV2Query({
    paginated,
    query: topic,
    sort,
    enabled: active,
  })
  return <TopicPostList results={results} paginated={paginated} />
}
