import {useQuery} from '@tanstack/react-query'

import {aggregateUserInterests} from '#/lib/api/feed/utils'
import {STALE} from '#/state/queries'
import {
  exploreHeaders,
  useExploreAppView,
} from '#/state/queries/explore-appview'
import {usePreferencesQuery} from '#/state/queries/preferences'
import {app} from '#/lexicons'

export const createSuggestedStarterPacksQueryKey = (interests?: string[]) => [
  'suggested-starter-packs',
  interests?.join(','),
]

export function useSuggestedStarterPacksQuery({
  enabled,
  overrideInterests,
}: {
  enabled?: boolean
  overrideInterests?: string[]
}) {
  const {request, appViewKey} = useExploreAppView()
  const {data: preferences} = usePreferencesQuery()

  return useQuery({
    enabled: !!preferences && enabled !== false,
    staleTime: STALE.MINUTES.THREE,
    queryKey: [
      ...createSuggestedStarterPacksQueryKey(overrideInterests),
      ...appViewKey,
    ],
    queryFn: async () => {
      const topics =
        overrideInterests?.join(',') ?? aggregateUserInterests(preferences)
      const data = await request((client, fallback) =>
        client.call(
          app.bsky.unspecced.getSuggestedStarterPacks,
          {},
          {headers: exploreHeaders(fallback, topics)},
        ),
      )

      return {...data, recId: data.recIdStr}
    },
  })
}
