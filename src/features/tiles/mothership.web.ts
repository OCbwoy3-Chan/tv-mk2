import {
  type MaslHeaders,
  maslHTTPHeaders,
  type MaslResponse,
} from '@dasl/tile-lexicon'
import {
  Tile,
  type TileLoader,
  TileMothership,
  type TilePathLoader,
} from '@dasl/tile-loader'

import {TILE_CDN_TAKEDOWN_EVENT, TILES_BLOB_URL, TILES_LOAD_DOMAIN} from './constants'
import {isTileUri} from './detect'
import {
  tileBlobUrl,
  type TileManifest,
  tileResource,
  tileResourceCid,
} from './manifest'
import {fetchTileRecord} from './resolve'

const NOT_FOUND: MaslResponse = {
  ok: false,
  status: 404,
  statusText: 'Not found',
}

const HEADER_NAMES = Object.keys(maslHTTPHeaders) as (keyof MaslHeaders)[]

/**
 * Answers a tile's resource requests from the blobs of its record: through
 * the blob CDN when one is configured, otherwise from the author's PDS. This
 * is what `ATPathLoader` in `@dasl/tile-loader/at` does, except that the PDS
 * is already known and the CDN exists.
 */
class MuTilePathLoader implements TilePathLoader {
  #pds: string
  #did: string
  #manifest: TileManifest
  #onTakedown: () => void

  constructor(
    pds: string,
    did: string,
    manifest: TileManifest,
    onTakedown: () => void,
  ) {
    this.#pds = pds
    this.#did = did
    this.#manifest = manifest
    this.#onTakedown = onTakedown
  }

  async resolvePath(path: string): Promise<MaslResponse> {
    const entry = tileResource(this.#manifest, path)
    const cid = tileResourceCid(this.#manifest, path)
    if (!entry || !cid) return NOT_FOUND
    const res = await fetch(
      tileBlobUrl(this.#pds, this.#did, cid),
      {credentials: 'omit'},
    )
    if (TILES_BLOB_URL && res.status === 451) {
      this.#onTakedown()
      return {ok: false, status: 451, statusText: 'Unavailable'}
    }
    if (!res.ok) return NOT_FOUND
    let body = await res.arrayBuffer()
    // The CDN can return an empty HTTP 200 for a non-empty blob.
    if (
      TILES_BLOB_URL &&
      body.byteLength === 0 &&
      'size' in entry.src &&
      entry.src.size > 0
    ) {
      const direct = await fetch(tileBlobUrl(this.#pds, this.#did, cid, ''), {
        credentials: 'omit',
      })
      if (!direct.ok) return NOT_FOUND
      body = await direct.arrayBuffer()
      if (body.byteLength !== entry.src.size) return NOT_FOUND
    }
    const headers: MaslHeaders = {}
    for (const name of HEADER_NAMES) {
      const value = entry[name]
      if (typeof value === 'string') headers[name] = value
    }
    return {
      ok: true,
      status: 200,
      statusText: 'Ok',
      headers,
      body,
    }
  }
}

/** Loads `at://…/ing.dasl.masl/…` tiles, resolving handles and any DID method. */
class MuTileLoader implements TileLoader {
  async load(url: string, mothership: TileMothership) {
    if (!isTileUri(url)) return false
    const {ref, pds, did, manifest} = await fetchTileRecord(url)
    const tile = new Tile(
      mothership,
      ref.uri,
      manifest,
      new MuTilePathLoader(pds, did, manifest, () => {
        tile.dispatchEvent(new Event(TILE_CDN_TAKEDOWN_EVENT))
      }),
    )
    return tile
  }
}

let mothership: TileMothership | undefined

/**
 * The page's one tile mothership. It frames every tile from a fresh origin on
 * `TILES_LOAD_DOMAIN` and stamps every response a tile receives with the tile
 * policy from `@dasl/tile-lexicon`.
 */
export function getTileMothership(): TileMothership {
  if (!mothership) {
    mothership = new TileMothership({loadDomain: TILES_LOAD_DOMAIN})
    mothership.init()
    mothership.addLoader(new MuTileLoader())
  }
  return mothership
}
