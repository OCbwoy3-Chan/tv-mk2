import {type app} from '#/lexicons'

/**
 * Whether a stream is live. The appview sets `active` when Streamplace's
 * `lastSeenAt` heartbeat is within 2 minutes of serving the view, but an
 * `endedAt` always means the stream is over.
 *
 * Kept out of LivestreamCard so data hooks (and everything importing them,
 * like the profile shadow cache) don't pull in the card's UI graph.
 */
export function isLive(view: app.bsky.embed.external.ViewLivestream) {
  return view.active && !view.endedAt
}
