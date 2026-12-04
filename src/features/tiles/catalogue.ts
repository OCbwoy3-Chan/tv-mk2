import {type Client} from '@atproto/lex'
import {useQuery} from '@tanstack/react-query'

import {createServiceClient} from '#/lib/lexClient'
import {useCustomAppViewDid} from '#/state/preferences/custom-appview-did'
import {STALE} from '#/state/queries'
import {createQueryKey} from '#/state/queries/util'
import {useAppviewClient, useSession} from '#/state/session'
import {app} from '#/lexicons'
import {TILES_AVAILABLE} from './availability'
import {MU_TILE_POSTS_DOMAIN} from './constants'
import {getTileRef, type TileRef} from './record'

const TRENDING_WINDOW_MS = 7 * 24 * 60 * 60 * 1000
const TRENDING_LIMIT = 12 // 1024
const publicSearchClient = createServiceClient('https://api.bsky.app')

async function fetchTrendingTiles(client: Client): Promise<TileRef[]> {
  const search = (sort: 'top' | 'latest') =>
    client.call(app.bsky.feed.searchPosts, {
      q: '*',
      domain: MU_TILE_POSTS_DOMAIN,
      sort,
      limit: 100,
    })

  const [top, latest] = await Promise.allSettled([
    search('top'),
    search('latest'),
  ])
  if (top.status === 'rejected' && latest.status === 'rejected') throw top.reason
  const posts = [
    ...(top.status === 'fulfilled' ? top.value.posts : []),
    ...(latest.status === 'fulfilled' ? latest.value.posts : []),
  ]
  const since = new Date(Date.now() - TRENDING_WINDOW_MS).toISOString()
  const seenPosts = new Set<string>()
  const tiles = new Map<string, {tile: TileRef; score: number; latest: string}>()
  for (const post of posts) {
    if (post.indexedAt < since || seenPosts.has(post.uri)) continue
    seenPosts.add(post.uri)
    const tile = getTileRef(post)
    if (!tile) continue

    const score =
      (post.likeCount ?? 0) +
      (post.repostCount ?? 0) +
      (post.quoteCount ?? 0) +
      (post.replyCount ?? 0)
    const entry = tiles.get(tile.uri)
    if (entry) {
      entry.score += score
      if (post.indexedAt > entry.latest) entry.latest = post.indexedAt
    } else {
      tiles.set(tile.uri, {tile, score, latest: post.indexedAt})
    }
  }

  return [...tiles.values()]
    .sort((a, b) => b.score - a.score || b.latest.localeCompare(a.latest))
    .slice(0, TRENDING_LIMIT)
    .map(({tile}) => tile)
}

export function useTrendingTilesQuery() {
  const client = useAppviewClient()
  const {currentAccount} = useSession()
  const [appview] = useCustomAppViewDid()
  return useQuery({
    queryKey: createQueryKey('trending-tiles', {
      did: currentAccount?.did,
      appview,
    }),
    queryFn: async () => {
      const tiles = await fetchTrendingTiles(client).catch(() => [])
      return tiles.length ? tiles : fetchTrendingTiles(publicSearchClient)
    },
    enabled: TILES_AVAILABLE && !!currentAccount,
    staleTime: STALE.MINUTES.FIVE,
  })
}
