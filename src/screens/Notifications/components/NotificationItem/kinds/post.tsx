import {View} from 'react-native'
import {moderatePost} from '@bsky/sdk/moderation'

import {POST_TOMBSTONE, usePostShadow} from '#/state/cache/post-shadow'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {atoms as a} from '#/alf'
import {usePostLabels} from '#/components/moderation/PostAlerts'
import * as Item from '../Item'
import {makePostLink} from '../links'
import {type NotificationOf} from '../types'

/** Single-post notifications share the author, post, and actions. */
export function PostNotification({
  notification,
  followsSameAuthor,
}: {
  notification: NotificationOf<'reply' | 'quote' | 'mention'>
  followsSameAuthor: boolean
}) {
  const {post, parent} = notification
  const shadow = usePostShadow(post)
  const opts = useModerationOpts()
  const moderation = opts ? moderatePost(post, opts) : undefined
  const labels = usePostLabels(moderation?.ui('contentView'), followsSameAuthor)

  if (shadow === POST_TOMBSTONE) return null

  return (
    <Item.Root
      href={makePostLink(post)}
      postUri={post.uri}
      isRead={notification.isRead}
      // Actions in the row need to be individually reachable
      accessible={false}
      testID={`notification-${notification.type}-${notification.id}`}>
      <Item.Avatar profile={post.author} date={notification.indexedAt} />
      <Item.Content style={[a.gap_sm]}>
        <View style={[a.gap_xs]}>
          {notification.type === 'reply' ? (
            <Item.ReplyAction parent={notification.parent} />
          ) : notification.type === 'quote' ? (
            <Item.QuoteAction />
          ) : (
            <Item.MentionAction />
          )}
          <View style={[a.flex_row, a.align_center]}>
            <View style={[a.flex_shrink]}>
              <Item.Author profile={post.author} />
            </View>
            {labels?.header}
          </View>
          {notification.type !== 'reply' && parent && (
            <Item.ReplyContext parent={parent} variant="inReply" />
          )}
          <Item.PostBody
            post={post}
            moderation={moderation}
            labelUI={labels?.row}
          />
        </View>
        <Item.PostActions post={post} />
      </Item.Content>
    </Item.Root>
  )
}
