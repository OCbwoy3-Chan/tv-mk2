import {ExpoOAuthClient} from '@atproto/oauth-client-expo'

import {IS_IOS} from '#/env'
import {createIdentityResolver} from './identity-resolver'
import {createOAuthMetadata, getNativeRedirectUri} from './oauth-config'
import {getOAuthAudiences} from './oauth-scopes'

const baseUrl = process.env.EXPO_PUBLIC_OAUTH_BASE_URL || 'https://tenna.party'
export const NATIVE_REDIRECT_URI = getNativeRedirectUri(
  new URL(baseUrl).hostname,
) as `${string}.${string}:/auth/callback`
const clients = new Map<string, ExpoOAuthClient>()

export function getNativeOAuthClient(
  audiences: {appview: string; chat: string} = getOAuthAudiences(),
) {
  const metadata = createOAuthMetadata({
    baseUrl,
    clientName: process.env.EXPO_PUBLIC_OAUTH_CLIENT_NAME || 'tenna.party',
    native: true,
    ios: IS_IOS,
    ...audiences,
  })
  let client = clients.get(metadata.client_id)
  if (!client) {
    client = new ExpoOAuthClient({
      clientMetadata: metadata,
      identityResolver: createIdentityResolver(),
    })
    clients.set(metadata.client_id, client)
  }
  return client
}
