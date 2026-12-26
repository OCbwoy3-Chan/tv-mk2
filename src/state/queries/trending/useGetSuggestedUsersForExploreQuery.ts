import {type QueryClient, useQuery} from '@tanstack/react-query'

import {aggregateUserInterests} from '#/lib/api/feed/utils'
import {logger} from '#/logger'
import {getContentLanguages} from '#/state/preferences/languages'
import {STALE} from '#/state/queries'
import {
  exploreHeaders,
  useExploreAppView,
} from '#/state/queries/explore-appview'
import {usePreferencesQuery} from '#/state/queries/preferences'
import {app} from '#/lexicons'
import {canFallbackToGeneralSuggestions} from './suggested-users-fallback'

export type QueryProps = {
  category?: string | null
  limit?: number
}

export const getSuggestedUsersForExploreQueryKeyRoot =
  'unspecced-suggested-users-for-explore'
export const createGetSuggestedUsersForExploreQueryKey = (
  props: QueryProps,
) => [getSuggestedUsersForExploreQueryKeyRoot, props.category, props.limit]

export function useGetSuggestedUsersForExploreQuery(props: QueryProps = {}) {
  const {request, appViewKey, active} = useExploreAppView()
  const {data: preferences} = usePreferencesQuery()

  return useQuery({
    staleTime: STALE.MINUTES.THREE,
    queryKey: [
      ...createGetSuggestedUsersForExploreQueryKey(props),
      ...appViewKey,
    ],
    queryFn: async () => {
      const data = await request((client, fallback) =>
        client.call(
          app.bsky.unspecced.getSuggestedUsersForExplore,
          {
            category: props.category ?? undefined,
            limit: props.limit || 10,
          },
          {
            headers: exploreHeaders(
              fallback,
              aggregateUserInterests(preferences),
            ),
          },
        ),
      ).catch(async error => {
        if (!canFallbackToGeneralSuggestions(error)) throw error
        const suggestions = await active.call(
          app.bsky.actor.getSuggestions,
          {limit: props.limit || 10},
          {headers: {'Accept-Language': getContentLanguages().join(',')}},
        )
        return {actors: suggestions.actors, recIdStr: undefined}
      })

      if (!data.recIdStr) {
        logger.debug('getSuggestedUsersForExplore response missing recIdStr')
      }
      return {...data, recId: data.recIdStr}
    },
  })
}

export function* findAllProfilesInQueryData(
  queryClient: QueryClient,
  did: string,
): Generator<app.bsky.actor.defs.ProfileView, void> {
  const responses =
    queryClient.getQueriesData<app.bsky.unspecced.getSuggestedUsersForExplore.$OutputBody>(
      {
        queryKey: [getSuggestedUsersForExploreQueryKeyRoot],
      },
    )
  for (const [_key, response] of responses) {
    if (!response) {
      continue
    }

    for (const actor of response.actors) {
      if (actor.did === did) {
        yield actor
      }
    }
  }
}
