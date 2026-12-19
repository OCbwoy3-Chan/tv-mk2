import {useDeerVerificationEnabled} from '#/state/preferences/deer-verification'
import {STALE} from '#/state/queries'
import {useDeerVerificationLookup} from '#/state/queries/deer-verification'
import {useProfileQuery} from '#/state/queries/profile'
import {type app} from '#/lexicons'
import {parseTileUri} from './detect'
import {isVerifiedTileAuthor} from './permissions'
import {type TileRef} from './record'

/**
 * The account a tile belongs to: the repo in its at-URI. A DID when the
 * pointer was written by this app (the record is read back from the author's
 * PDS by DID), but a handle is possible in a post from another client.
 */
export function tileAuthorActor(tile: TileRef | string): string | undefined {
  return parseTileUri(typeof tile === 'string' ? tile : tile.uri)?.repo
}

export type TileAuthor = {
  profile: app.bsky.actor.defs.ProfileViewDetailed
  verification?: app.bsky.actor.defs.VerificationState
  /**
   * Verified, or a trusted verifier, by the viewer's verification settings.
   * Undefined while that is still being looked up, so the card never claims
   * more than it knows either way.
   */
  trusted: boolean | undefined
}

/**
 * The tile's author for the card footer, with whether they are verified.
 * Undefined until the profile has loaded. Only autoplay acts on `trusted`: a
 * tile by anyone plays when it is clicked.
 */
export function useTileAuthor(tile: TileRef | string): TileAuthor | undefined {
  const actor = tileAuthorActor(tile)
  const {data: profile} = useProfileQuery({
    did: actor,
    staleTime: STALE.MINUTES.FIVE,
  })
  const deerEnabled = useDeerVerificationEnabled()
  const {state, isPending} = useDeerVerificationLookup({
    profile,
    enabled: deerEnabled,
  })
  if (!profile) return undefined
  const trusted = isVerifiedTileAuthor(state)
  return {profile, verification: state, trusted: trusted || !isPending ? trusted : undefined}
}
