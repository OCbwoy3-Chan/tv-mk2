import {useQuery} from '@tanstack/react-query'

import {createServiceClient} from '#/lib/lexClient'
import {createQueryKey} from '#/state/queries/util'
import {com} from '#/lexicons'

const RQKEY_ROOT = 'service-describe'
export const RQKEY = (serviceUrl: string) => [RQKEY_ROOT, serviceUrl]

export function useServiceQuery(
  serviceUrl: string,
  opts?: {enabled?: boolean},
) {
  return useQuery({
    queryKey: RQKEY(serviceUrl),
    queryFn: async () => {
      /*
       * The host is whatever the user typed or picked, so this describes it
       * through a one-off service client rather than a session-scoped one.
       */
      const client = createServiceClient(serviceUrl)
      return await client.call(com.atproto.server.describeServer)
    },
    enabled: isValidUrl(serviceUrl) && (opts?.enabled ?? true),
  })
}

export function usePdsVersionQuery(serviceUrl: string, enabled: boolean) {
  return useQuery({
    queryKey: createQueryKey('pds-version', {serviceUrl}),
    queryFn: async ({signal}) => {
      const response = await fetch(new URL('/xrpc/_health', serviceUrl), {
        signal,
      })
      if (!response.ok) return null
      const data: unknown = await response.json()
      if (
        data &&
        typeof data === 'object' &&
        'version' in data &&
        typeof data.version === 'string'
      ) {
        return data.version.trim()
      }
      return null
    },
    enabled: enabled && isValidUrl(serviceUrl),
  })
}

function isValidUrl(url: string) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const urlp = new URL(url)
    return true
  } catch {
    return false
  }
}
