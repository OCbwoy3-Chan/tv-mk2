import {isInvalidHandle} from '#/lib/strings/handles'
import {isBskyAppUrl} from '#/lib/strings/url-helpers'
import {MU_TILE_POSTS_DOMAIN, TILE_COLLECTION} from './constants'
import {isTileUri} from './detect'

/** Mu redirects the post's path to its playable web page. */
export function tileCardLink(postUrl: string): string {
  return `https://${MU_TILE_POSTS_DOMAIN}${new URL(postUrl).pathname}`
}

/**
 * How a tile's author is named in the address of the tile's page: by handle
 * when there is a good one, and by DID otherwise (`handle.invalid` names
 * nobody).
 */
export function tileAppAuthorName(author: {
  did: string
  handle?: string
}): string {
  return author.handle && !isInvalidHandle(author.handle)
    ? author.handle
    : author.did
}

/**
 * The path of the page a tile runs on by itself, outside any post:
 * `/<author>/app/<rkey>`, the author as `tileAppAuthorName` has it. The
 * route is `TileApp` (`routes.ts`).
 */
export function makeTileAppLink(
  author: {did: string; handle?: string},
  rkey: string,
): string {
  const name = tileAppAuthorName(author)
  return `/${encodeURIComponent(name).replace(/%3A/gi, ':')}/app/${encodeURIComponent(rkey)}`
}

/** The tile a `TileApp` route names: its author (handle or DID) and record key. */
export function tileUriFromAppRoute(name: string, rkey: string): string {
  return `at://${name}/${TILE_COLLECTION}/${rkey}`
}

/**
 * The tile a link to a tile's own page names (`makeTileAppLink` on one of
 * our web hosts, the link "Copy link" hands out), as an at-URI by whatever
 * the link names the author by. Undefined for any other link.
 */
export function tileUriFromAppLink(url: string): string | undefined {
  if (!isBskyAppUrl(url)) return undefined
  try {
    const match = /^\/([^/]+)\/app\/([^/]+)\/?$/.exec(new URL(url).pathname)
    if (!match) return undefined
    const uri = tileUriFromAppRoute(
      decodeURIComponent(match[1]),
      decodeURIComponent(match[2]),
    )
    return isTileUri(uri) ? uri : undefined
  } catch {
    return undefined
  }
}
