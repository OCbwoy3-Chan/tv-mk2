import {useQuery} from '@tanstack/react-query'

import {aggregateUserInterests} from '#/lib/api/feed/utils'
import {STALE} from '#/state/queries'
import {
  exploreHeaders,
  useExploreAppView,
} from '#/state/queries/explore-appview'
import {usePreferencesQuery} from '#/state/queries/preferences'
import {app} from '#/lexicons'

export const DEFAULT_LIMIT = 15

export const createGetSuggestedFeedsQueryKey = () => ['suggested-feeds']

export function useGetSuggestedFeedsQuery({enabled}: {enabled?: boolean}) {
  const {request, appViewKey} = useExploreAppView()
  const {data: preferences} = usePreferencesQuery()
  const savedFeeds = preferences?.savedFeeds

  return useQuery({
    enabled: !!preferences && enabled !== false,
    staleTime: STALE.MINUTES.THREE,
    queryKey: [...createGetSuggestedFeedsQueryKey(), ...appViewKey],
    queryFn: async () => {
      const data = await request((client, fallback) =>
        client.call(
          app.bsky.unspecced.getSuggestedFeeds,
          {limit: DEFAULT_LIMIT},
          {
            headers: exploreHeaders(
              fallback,
              aggregateUserInterests(preferences),
            ),
          },
        ),
      )

      return {
        /*
         * Preserve the response position when filtering saved feeds so
         * feedback refers to the rank from the recommendation batch.
         */
        feeds: data.feeds.flatMap((feed, position) => {
          const isSaved = !!savedFeeds?.find(s => s.value === feed.uri)
          return isSaved ? [] : [{feed, position}]
        }),
        recId: data.recIdStr,
      }
    },
  })
}
