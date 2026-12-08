import {IS_NATIVE} from '#/env'

/** Native builds enable tiles by default and can opt out at build time. */
export const TILES_NATIVE_ENABLED: boolean =
  (process.env.EXPO_PUBLIC_ENABLE_TILES_NATIVE ?? 'true') === 'true'

/**
 * Whether this build has tiles at all. Every tiles gate asks this before
 * anything else, the remote policy included: when false nothing about a tile
 * is fetched or played. App cards and routes explain that playback is
 * web-only.
 */
export const TILES_AVAILABLE: boolean = !IS_NATIVE || TILES_NATIVE_ENABLED

/** Thrown where something of a tile would be fetched in a build without tiles. */
export class TilesUnavailableError extends Error {
  constructor() {
    super('Tiles are not available in this build')
  }
}
