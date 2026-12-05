import {type app} from '#/lexicons'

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
