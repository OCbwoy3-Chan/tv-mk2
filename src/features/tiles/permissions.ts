import {type Client} from '@atproto/lex'
import {type AtIdentifierString} from '@atproto/syntax'
import {type QueryClient} from '@tanstack/react-query'

import {STALE} from '#/state/queries'
import {RQKEY} from '#/state/queries/profile'
import {app} from '#/lexicons'

/**
 * Whether a tile's author (the account whose repo holds the `ing.dasl.masl`
 * record) is verified, or is a trusted verifier, by the viewer's own
 * verification settings: the appview's verification and, when the viewer has
 * turned it on, deer verification with their chosen verifiers
 * (`#/state/queries/deer-verification`).
 *
 * Any tile plays when it is clicked. This is what lets one play by itself,
 * with no click.
 */
export function isVerifiedTileAuthor(
  verification:
    | Pick<
        app.bsky.actor.defs.VerificationState,
        'verifiedStatus' | 'trustedVerifierStatus'
      >
    | undefined,
): boolean {
  return (
    verification?.verifiedStatus === 'valid' ||
    verification?.trustedVerifierStatus === 'valid'
  )
}

/** The AppView verification used to select minis for the catalogue. */
export async function fetchTileAuthorVerdict(
  queryClient: QueryClient,
  client: Client,
  actor: string,
): Promise<boolean> {
  const profile = await queryClient.fetchQuery({
    queryKey: RQKEY(actor),
    queryFn: () =>
      client.call(app.bsky.actor.getProfile, {actor: actor as AtIdentifierString}),
    staleTime: STALE.MINUTES.FIVE,
  })
  return isVerifiedTileAuthor(profile.verification)
}

export async function fetchIsTrustedTileAuthor(
  queryClient: QueryClient,
  client: Client,
  actor: string,
): Promise<boolean> {
  try {
    return await fetchTileAuthorVerdict(queryClient, client, actor)
  } catch {
    return false
  }
}
