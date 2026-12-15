import {useCallback} from 'react'
import {useLingui} from '@lingui/react'

import {
  type CountsMetricsDisplay,
  formatCountsMetricNumber,
} from '#/lib/metrics-display'
import {getQuotedRecord} from '#/features/postImage/useCanSharePostImage'
import {type app} from '#/lexicons'

/**
 * Whether the post is only for logged-in people: its author asked for that,
 * or it quotes someone who did.
 */
export function isPostLoggedInOnly(post: app.bsky.feed.defs.PostView) {
  return [post.author, getQuotedRecord(post)?.author].some(
    author => !!author?.labels?.some(l => l.val === '!no-unauthenticated'),
  )
}

/**
 * Formats post stat counts using the user's impressions display preference.
 */
export function useFormatPostStatCount(
  display: CountsMetricsDisplay = 'visible',
) {
  const {i18n} = useLingui()

  return useCallback(
    (postStatCount: number) =>
      formatCountsMetricNumber(i18n, display, postStatCount),
    [display, i18n],
  )
}
