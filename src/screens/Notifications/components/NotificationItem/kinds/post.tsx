import {View} from 'react-native'

import {POST_TOMBSTONE, usePostShadow} from '#/state/cache/post-shadow'
import {atoms as a} from '#/alf'
import * as Item from '../Item'
import {makePostLink} from '../links'
import {type NotificationOf} from '../types'

/**
 * Someone replied to the viewer's post, or to a post in a thread they're in.
 * The line above the author says what it replied to.
 */
export function ReplyNotification({
  notification,
}: {
  notification: NotificationOf<'reply'>
}) {
  return (
    <PostNotification
      notification={notification}
      action={<Item.ReplyAction parent={notification.parent} />}
    />
  )
}

/**
 * Someone quoted one of the viewer's posts. The quoted post shows as a card
 * under the quoting post's text.
 */
export function QuoteNotification({
  notification,
}: {
  notification: NotificationOf<'quote'>
}) {
  return (
    <PostNotification
      notification={notification}
      action={<Item.QuoteAction />}
      replyContext
    />
  )
}

/**
 * Someone mentioned the viewer in a post.
 */
export function MentionNotification({
  notification,
}: {
  notification: NotificationOf<'mention'>
}) {
  return (
    <PostNotification
      notification={notification}
      action={<Item.MentionAction />}
      replyContext
    />
  )
}

/**
 * Shared layout for notifications about a single post by someone else: what
 * it is, the author, the post itself, and actions to respond.
 */
function PostNotification({
  notification,
  action,
  replyContext = false,
}: {
  notification: NotificationOf<'reply' | 'quote' | 'mention'>
  /** The `Item.ActionLine` above the author. */
  action: React.ReactNode
  /**
   * Whether to say what the post replies to, under the author, for posts
   * whose action line doesn't already.
   */
  replyContext?: boolean
}) {
  const {post, parent} = notification
  const shadow = usePostShadow(post)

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
          {action}
          <Item.Author profile={post.author} />
          {replyContext && parent && (
            <Item.ReplyContext parent={parent} variant="inReply" />
          )}
          <Item.PostBody post={post} />
        </View>
        <Item.PostActions post={post} />
      </Item.Content>
    </Item.Root>
  )
}
