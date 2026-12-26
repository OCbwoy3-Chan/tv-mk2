import {useCallback, useMemo} from 'react'
import {XrpcResponseError} from '@atproto/lex'
import {hasMutedWord} from '@bsky/sdk/moderation'
import {useQuery} from '@tanstack/react-query'

import {aggregateUserInterests} from '#/lib/api/feed/utils'
import {logger} from '#/logger'
import {APPVIEW_PRESETS} from '#/state/preferences/custom-appview-did'
import {useTrendingSettings} from '#/state/preferences/trending'
import {STALE} from '#/state/queries'
import {
  exploreHeaders,
  useExploreAppView,
} from '#/state/queries/explore-appview'
import {usePreferencesQuery} from '#/state/queries/preferences'
import {app} from '#/lexicons'

export const DEFAULT_LIMIT = 10
export const DEFAULT_FETCH_LIMIT = 25

type QueryProps = {
  fetchLimit?: number
  limit?: number
  refetchOnWindowFocus?: boolean
}

function dedupe<T extends {link: string}>(trends: T[]): T[] {
  const seen = new Set<string>()
  return trends.filter(trend => {
    if (seen.has(trend.link)) return false
    seen.add(trend.link)
    return true
  })
}

export function filterTrends(
  trends: app.bsky.unspecced.getTrends.$OutputBody['trends'],
  mutedWords: Parameters<typeof hasMutedWord>[0]['mutedWords'],
  limit: number,
) {
  return dedupe(
    trends.filter(trend => {
      return !hasMutedWord({
        mutedWords,
        text: `${trend.topic} ${trend.displayName} ${trend.category}`,
      })
    }),
  ).slice(0, limit)
}

export const createGetTrendsQueryKey = (fetchLimit?: number) =>
  fetchLimit === undefined ? ['trends'] : ['trends', {limit: fetchLimit}]

export function useGetTrendsQuery(props: QueryProps = {}) {
  const {request, appViewKey, preset} = useExploreAppView()
  const {trendingTopicCount} = useTrendingSettings()
  const {data: preferences} = usePreferencesQuery()
  const fetchLimit = props.fetchLimit ?? DEFAULT_FETCH_LIMIT
  const limit = props.limit ?? trendingTopicCount
  const mutedWords = useMemo(() => {
    return preferences?.moderationPrefs?.mutedWords || []
  }, [preferences?.moderationPrefs])

  return useQuery({
    enabled: !!preferences,
    refetchOnWindowFocus: props.refetchOnWindowFocus,
    staleTime: STALE.MINUTES.THREE,
    queryKey: [...createGetTrendsQueryKey(fetchLimit), ...appViewKey],
    queryFn: async () => {
      const data = await request(async (client, fallback) => {
        const headers = exploreHeaders(
          fallback,
          aggregateUserInterests(preferences),
        )
        if (preset === 'blacksky' && !fallback) {
          const response = await fetch(
            `${APPVIEW_PRESETS.blacksky.url}/xrpc/app.bsky.unspecced.getTrends?limit=${fetchLimit}`,
            {headers},
          )
          if (!response.ok) {
            throw new XrpcResponseError(
              app.bsky.unspecced.getTrends.main,
              response,
              {
                encoding: 'application/json',
                body: await response.json().catch(() => ({})),
              },
            )
          }
          return (await response.json()) as app.bsky.unspecced.getTrends.$OutputBody
        }
        return client.call(
          app.bsky.unspecced.getTrends,
          {limit: fetchLimit},
          {headers},
        )
      })
      if (!data.recIdStr) {
        logger.debug('useGetTrendsQuery response missing recIdStr')
      }
      return data
    },
    select: useCallback(
      (data: app.bsky.unspecced.getTrends.$OutputBody) => {
        return {
          recId: data.recIdStr,
          trends: filterTrends(data.trends ?? [], mutedWords, limit),
        }
      },
      [limit, mutedWords],
    ),
  })
}
