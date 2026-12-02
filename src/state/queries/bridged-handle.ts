import {useQuery} from '@tanstack/react-query'

import {getFediverseAddress, isBridgyApHandle} from '#/lib/strings/handles'
import {useSlingshotInstance} from '#/state/preferences/slingshot-instance'
import {STALE} from '#/state/queries'
import {createQueryKey} from '#/state/queries/util'

const bridgedOriginalUrlQueryRoot = 'bridgedOriginalUrl'

/**
 * Bridgy Fed stores the original fediverse profile URL on the bridged profile
 * record as an extra `bridgyOriginalUrl` field, which the AppView does not
 * expose, so read the record through Slingshot.
 */
async function getBridgedOriginalUrl(
  did: string,
  slingshotService: string,
): Promise<string | null> {
  const url = new URL('/xrpc/com.atproto.repo.getRecord', slingshotService)
  url.searchParams.set('repo', did)
  url.searchParams.set('collection', 'app.bsky.actor.profile')
  url.searchParams.set('rkey', 'self')

  const res = await fetch(url.toString(), {
    headers: {accept: 'application/json'},
  })
  if (res.status === 400 || res.status === 404) {
    const body = (await res.json().catch(() => ({}))) as {error?: unknown}
    if (body.error === 'RecordNotFound') return null
  }
  if (!res.ok) {
    throw new Error(`Slingshot getRecord failed: ${res.status}`)
  }
  const json = (await res.json()) as {
    value?: {bridgyOriginalUrl?: unknown}
  }
  const original = json.value?.bridgyOriginalUrl
  return typeof original === 'string' ? original : null
}

/**
 * The handle to display for a profile. For Bridgy Fed ActivityPub accounts this
 * is the real fediverse address (`user@example.com`), exact once the profile
 * record has loaded and a best guess from the handle until then. Everyone else
 * gets their handle back untouched and nothing is fetched.
 *
 * Feed the result to `sanitizeHandle`.
 */
export function useDisplayHandle(profile: {did: string; handle: string}) {
  const slingshot = useSlingshotInstance()
  const {did, handle} = profile
  const bridged = isBridgyApHandle(handle)
  const {data: originalUrl} = useQuery({
    queryKey: createQueryKey(bridgedOriginalUrlQueryRoot, {did, slingshot}),
    enabled: bridged,
    staleTime: STALE.HOURS.ONE,
    queryFn: () => getBridgedOriginalUrl(did, slingshot),
  })
  if (!bridged) return handle
  return getFediverseAddress(handle, originalUrl ?? undefined) ?? handle
}
