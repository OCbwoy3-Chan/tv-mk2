import {useMemo} from 'react'
import {useQueryClient} from '@tanstack/react-query'

import {useSetPostTitle} from '#/lib/hooks/useSetPostTitle'
import {usePostQuery} from '#/state/queries/post'
import {getPostEngagementPlaceholder} from '#/state/queries/usePostThread/queryCache'

export function usePostEngagement(
  uri: string,
  metric: 'likeCount' | 'repostCount' | 'quoteCount',
) {
  const queryClient = useQueryClient()
  const {data: post} = usePostQuery(uri)
  // Only borrow header data. A cached embed can be missing parts of the post.
  const headerPost = useMemo(
    () => post ?? getPostEngagementPlaceholder(queryClient, uri, metric),
    [post, queryClient, uri, metric],
  )
  useSetPostTitle(headerPost?.author)
  return {post, headerPost}
}
