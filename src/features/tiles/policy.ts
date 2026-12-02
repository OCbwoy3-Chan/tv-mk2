import {type AtIdentifierString} from '@atproto/syntax'
import {type QueryClient, queryOptions, useQuery} from '@tanstack/react-query'

import {createServiceClient} from '#/lib/lexClient'
import {isRecordNotFoundError} from '#/lib/xrpc-error'
import {STALE} from '#/state/queries'
import {createQueryKey} from '#/state/queries/util'
import {com} from '#/lexicons'
import {TILES_AVAILABLE} from './availability'
import {resolveDidAndPds} from './identity'

/**
 * The switch that pauses every tile at once: a `social.mu.tiles.policy`
 * record (lexicons/social/mu/tiles/policy.json) under rkey `self` in the
 * repo named by `EXPO_PUBLIC_TILES_POLICY_REPO`, so whoever runs a build can
 * stop tiles without a release. Every client reads it when a tile is about
 * to play and keeps rereading it while one runs, so flipping it reaches open
 * apps within a minute. No repo configured, no record, or one that cannot be
 * read, means tiles play: the switch can stop tiles, the admin PDS being
 * down cannot.
 */
export const TILES_POLICY_COLLECTION = 'social.mu.tiles.policy'

/** The DID of the repo the policy lives in; unset means there is no switch. */
export const TILES_POLICY_REPO: string | undefined =
  process.env.EXPO_PUBLIC_TILES_POLICY_REPO || undefined

export type TilesPolicy = {
  enabled: boolean
  /** Shown on the cards while paused. */
  message?: string
}

export const TILES_ON: TilesPolicy = {enabled: true}

/** The policy of a build without tiles (`availability.ts`): never read. */
const TILES_UNAVAILABLE: TilesPolicy = {enabled: false}

/** The policy a record holds; anything malformed reads as "tiles play". */
export function parseTilesPolicy(value: unknown): TilesPolicy {
  if (!value || typeof value !== 'object') return TILES_ON
  const {enabled, message} = value as {enabled?: unknown; message?: unknown}
  if (typeof enabled !== 'boolean') return TILES_ON
  const text = typeof message === 'string' ? message.trim() : ''
  return text ? {enabled, message: text} : {enabled}
}

async function fetchTilesPolicy(): Promise<TilesPolicy> {
  if (!TILES_POLICY_REPO) return TILES_ON
  const {did, pds} = await resolveDidAndPds(TILES_POLICY_REPO)
  const client = createServiceClient(pds)
  try {
    const record = await client.call(com.atproto.repo.getRecord, {
      repo: did as AtIdentifierString,
      collection: TILES_POLICY_COLLECTION,
      rkey: 'self',
    })
    return parseTilesPolicy(record.value)
  } catch (e) {
    if (isRecordNotFoundError(e)) return TILES_ON
    throw e
  }
}

export function tilesPolicyQueryOptions() {
  return queryOptions<TilesPolicy>({
    queryKey: createQueryKey('tiles-policy', {repo: TILES_POLICY_REPO ?? ''}),
    queryFn: fetchTilesPolicy,
    staleTime: STALE.SECONDS.THIRTY,
    refetchInterval: STALE.MINUTES.ONE,
    refetchOnWindowFocus: true,
    enabled: TILES_AVAILABLE,
  })
}

/** The current policy for a render; "tiles play" until known. */
export function useTilesPolicy(): TilesPolicy {
  const {data} = useQuery(tilesPolicyQueryOptions())
  if (!TILES_AVAILABLE) return TILES_UNAVAILABLE
  return data ?? TILES_ON
}

/**
 * Whether tiles are paused, for code outside a render: the gate the embeds
 * apply before loading anything and the composer before attaching. The
 * policy when paused, false otherwise, including when it cannot be read.
 * A build without tiles (`availability.ts`) is always paused, and the record
 * is not read.
 */
export async function fetchTilesPaused(
  queryClient: QueryClient,
): Promise<TilesPolicy | false> {
  if (!TILES_AVAILABLE) return TILES_UNAVAILABLE
  try {
    const policy = await queryClient.fetchQuery(tilesPolicyQueryOptions())
    return policy.enabled ? false : policy
  } catch {
    return false
  }
}

/** Thrown by the post pipeline when a tile is attached while tiles are paused. */
export class TilesPausedError extends Error {
  constructor() {
    super('Tiles are paused')
  }
}
