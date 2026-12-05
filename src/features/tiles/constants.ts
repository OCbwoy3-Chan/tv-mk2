import {IS_WEB} from '#/env'

/**
 * The AT Protocol collection a tile's MASL manifest is published under. See
 * https://dasl.ing/ and `@dasl/tile-lexicon`.
 */
export const TILE_COLLECTION = 'ing.dasl.masl'

/** Redirect host used by mu.social for app post cards and catalogue searches. */
export const MU_TILE_POSTS_DOMAIN = 'tiles.mu.social'

/**
 * Host of the tile loading server (a `@dasl/tile-server`). The loader frames
 * tiles from a fresh random subdomain of it on every load, which is what keeps
 * a tile on an origin of its own, away from the app and from other tiles.
 *
 * The default is DASL's public reference server. Set
 * `EXPO_PUBLIC_TILES_LOAD_DOMAIN` to run tiles from a server of your own.
 */
export const TILES_LOAD_DOMAIN =
  process.env.EXPO_PUBLIC_TILES_LOAD_DOMAIN || 'load.webtil.es'

/**
 * The hosted page that runs one tile for a WebView (`@dasl/tile-host`),
 * which is how tiles play on iOS and Android: the loader needs iframes and a
 * service worker, so native embeds a web page that runs it. Its domain has to
 * be an app-bound domain on iOS (see app.config.js). Only used by native
 * builds that turn tiles on (`EXPO_PUBLIC_ENABLE_TILES_NATIVE`); the default
 * is the page Eurosky serves for this, so set `EXPO_PUBLIC_TILES_HOST_URL`
 * to host your own.
 */
export const TILES_HOST_URL =
  process.env.EXPO_PUBLIC_TILES_HOST_URL ||
  'https://mu.webtil.es/.well-known/web-tiles/host/'

/**
 * Base URL of a tile blob CDN that answers `GET /blob/<did>/<cid>` for the
 * resources of a tile, so that they are cached at the edge, keyed on their
 * CIDs, instead of each viewer fetching them from the author's PDS. Web defaults to the Eurosky CDN. An empty value selects the PDS.
 */
export const TILES_BLOB_URL =
  process.env.EXPO_PUBLIC_TILES_BLOB_URL ??
  (IS_WEB ? `https://${MU_TILE_POSTS_DOMAIN}` : '')

export const TILE_CDN_TAKEDOWN_EVENT = 'cdn-takedown'

/** Aspect ratio of a rendered tile whose manifest requests no size. */
export const DEFAULT_TILE_ASPECT_RATIO = 16 / 9
export const MIN_TILE_HEIGHT = 200
/** The tallest a tile gets when the viewport's height is not known. */
export const MAX_TILE_HEIGHT = 800
/**
 * The room a running tile leaves on screen, top and bottom together: above
 * it, the app's header and the post's author line; below it, the app's bottom
 * bar. A tile is never taller than the viewport less this (and the device's
 * safe areas, on native), so that all of it can be on screen at once.
 *
 * What is under the tile in its post is not counted: the card's footer
 * (title, description, tile author) and the post's reply/repost/like row. A
 * tile that needs the height pushes them off the bottom of the screen, where
 * a scroll finds them, rather than run in a strip so that they can stay.
 */
export const TILE_POST_CHROME = 220
/**
 * The same, for an installed tile running on a page of its own
 * (`screens/TileAppScreen.tsx`): the header that names it and its author's
 * row above, the row of buttons below, and the app's bars.
 */
export const TILE_APP_CHROME = 270
