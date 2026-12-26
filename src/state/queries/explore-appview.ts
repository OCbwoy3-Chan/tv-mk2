import {type Client} from '@atproto/lex'

import {createBskyTopicsHeader} from '#/lib/api/feed/utils'
import {PUBLIC_BSKY_SERVICE} from '#/lib/constants'
import {createLexClient} from '#/lib/lexClient'
import {
  getActiveAppViewPreset,
  useCustomAppViewDid,
  useCustomAppViewUrl,
} from '#/state/preferences/custom-appview-did'
import {getContentLanguages} from '#/state/preferences/languages'
import {isAppViewMethodUnsupported} from '#/state/queries/search-fallback'
import {useAppviewClient} from '#/state/session'

let publicClient: Client | undefined

/** Retry only missing Explore methods. Never send the account or its topics to the fallback. */
export function useExploreAppView() {
  const active = useAppviewClient()
  const [did] = useCustomAppViewDid()
  const [url] = useCustomAppViewUrl()
  const preset = getActiveAppViewPreset(did, url)

  async function request<T>(
    read: (client: Client, fallback: boolean) => Promise<T>,
    cursorSource?: 'active' | 'default',
  ): Promise<T> {
    // A pagination cursor belongs only to the service that returned it.
    if (cursorSource !== 'default') {
      try {
        return await read(active, false)
      } catch (error) {
        if (
          cursorSource ||
          preset === 'bluesky' ||
          !isAppViewMethodUnsupported(error)
        ) {
          throw error
        }
      }
    }
    publicClient ??= createLexClient({service: PUBLIC_BSKY_SERVICE})
    return read(publicClient, true)
  }

  return {active, preset, appViewKey: [did, url], request}
}

export function exploreHeaders(fallback: boolean, topics?: string) {
  return {
    ...(!fallback && createBskyTopicsHeader(topics)),
    'Accept-Language': getContentLanguages().join(','),
  }
}
