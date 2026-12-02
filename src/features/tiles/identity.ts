import {
  getPdsServiceUrlFromIdentityInfo,
  resolveIdentityUsingAppView,
} from '#/state/session/identity-resolver'

/** Upper bound on the whole handle -> PDS resolution, fallbacks included. */
const RESOLVE_TIMEOUT_MS = 8e3

/**
 * Resolves an actor (handle or DID) to both its DID and its PDS endpoint, for
 * reading a record straight from the repo that owns it: a PDS only serves
 * `com.atproto.repo.getRecord` for repos it hosts, not the viewer's or the
 * appview's.
 */
export async function resolveDidAndPds(
  actor: string,
): Promise<{did: string; pds: string}> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), RESOLVE_TIMEOUT_MS)
  try {
    const identity = await resolveIdentityUsingAppView(
      actor.trim().replace(/^@/, ''),
      controller.signal,
    )
    const pds = getPdsServiceUrlFromIdentityInfo(identity)
    if (!pds) {
      throw new Error(
        `No atproto PDS endpoint in DID document for ${identity.did}`,
      )
    }
    return {did: identity.did, pds}
  } finally {
    clearTimeout(timer)
  }
}
