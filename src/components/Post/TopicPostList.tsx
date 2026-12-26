import {useCallback, useMemo, useState} from 'react'
import {type ListRenderItemInfo} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {useInitialNumToRender} from '#/lib/hooks/useInitialNumToRender'
import {usePostViewTracking} from '#/lib/hooks/usePostViewTracking'
import {cleanError} from '#/lib/strings/errors'
import {type useSearchPostsV2Query} from '#/state/queries/search-posts-v2'
import {Post} from '#/view/com/post/Post'
import {List} from '#/view/com/util/List'
import {ListFooter, ListMaybePlaceholder} from '#/components/Lists'
import {usePaginatedList} from '#/components/Pagination'
import {type app} from '#/lexicons'

const keyExtractor = (item: app.bsky.feed.defs.PostView, index: number) => {
  return `${item.uri}-${index}`
}

export function TopicPostList({
  results,
  paginated,
  hideTopic = false,
}: {
  results: ReturnType<typeof useSearchPostsV2Query>
  paginated: boolean
  hideTopic?: boolean
}) {
  const {t: l} = useLingui()
  const initialNumToRender = useInitialNumToRender()
  const [isPTR, setIsPTR] = useState(false)
  const trackPostView = usePostViewTracking('Topic')
  const pagination = usePaginatedList(results, paginated)
  const refetch = pagination.refresh

  const {
    data,
    isFetched,
    isFetchingNextPage,
    isLoading,
    isError,
    error,
    fetchNextPage,
    hasNextPage,
  } = results

  const posts = useMemo(() => {
    return data?.pages.flatMap(page => page.posts) || []
  }, [data])

  const renderItem = ({
    item,
  }: ListRenderItemInfo<app.bsky.feed.defs.PostView>) => (
    <Post post={item} hideTopic={hideTopic} />
  )

  const onRefresh = useCallback(async () => {
    setIsPTR(true)
    await refetch()
    setIsPTR(false)
  }, [refetch])

  const onEndReached = useCallback(() => {
    if (isFetchingNextPage || !hasNextPage || error) return
    void fetchNextPage()
  }, [isFetchingNextPage, hasNextPage, error, fetchNextPage])

  const placeholder = (
    <ListMaybePlaceholder
      isLoading={isLoading || !isFetched}
      isError={isError}
      onRetry={refetch}
      emptyType="results"
      emptyMessage={l`We couldn’t find any results for that topic.`}
    />
  )

  if (posts.length < 1 && !paginated) return placeholder

  return (
    <List
      key={pagination.key}
      ref={pagination.ref}
      ListHeaderComponent={pagination.header}
      ListEmptyComponent={placeholder}
      data={posts}
      renderItem={renderItem}
      keyExtractor={keyExtractor}
      refreshing={isPTR}
      onRefresh={() => void onRefresh()}
      onEndReached={paginated ? undefined : onEndReached}
      onEndReachedThreshold={4}
      onItemSeen={trackPostView}
      desktopFixedHeight
      ListFooterComponent={
        pagination.footer ?? (
          <ListFooter
            isFetchingNextPage={isFetchingNextPage}
            error={cleanError(error)}
            onRetry={fetchNextPage}
          />
        )
      }
      initialNumToRender={initialNumToRender}
      windowSize={11}
    />
  )
}
