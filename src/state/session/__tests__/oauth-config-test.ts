import {
  buildOAuthScope,
  createOAuthMetadata,
  DEFAULT_APPVIEW_AUDIENCE,
  hasOAuthAppViewScope,
  hasOAuthPermission,
} from '../oauth-config'

const prodScope =
  'atproto transition:generic transition:email transition:chat.bsky'

it.each([false, true])(
  'preserves prod client identity and advertises optional handle access (native=%s)',
  native => {
    const metadata = createOAuthMetadata({
      baseUrl: 'https://witchsky.app',
      native,
    })
    expect(metadata.client_id).toBe(
      `https://witchsky.app/oauth-client-metadata${native ? '-native' : ''}.json`,
    )
    expect(metadata.scope).toBe(`${prodScope} identity:handle`)
    expect(metadata.redirect_uris).toEqual([
      native
        ? 'app.witchsky:/auth/callback'
        : 'https://witchsky.app/auth/web/callback',
    ])
  },
)

it('keeps the default grant stable and adds requested optional access', () => {
  const baseUrl = 'https://canary.witchsky.app'
  const appview = 'did:web:api.blacksky.community#bsky_appview'
  const chat = 'did:web:chat.example.com#bsky_chat'
  expect(createOAuthMetadata({baseUrl, appview, chat})).toEqual(
    createOAuthMetadata({baseUrl}),
  )
  expect(buildOAuthScope(appview, chat)).toBe(prodScope)
  expect(buildOAuthScope(appview, chat, ['handle', 'email'])).toBe(
    `${prodScope} identity:handle`,
  )
})

it('advertises the Android callback matching the client ID host', () => {
  const metadata = createOAuthMetadata({
    baseUrl: 'https://tenna.party',
    native: true,
  })
  expect(metadata.client_id).toBe(
    'https://tenna.party/oauth-client-metadata-native.json',
  )
  expect(metadata.redirect_uris).toContain('party.tenna:/auth/callback')
})

it('does not treat a transition grant as handle permission', () => {
  expect(hasOAuthPermission(prodScope, 'handle')).toBe(false)
  expect(hasOAuthPermission(`${prodScope} identity:handle`, 'handle')).toBe(
    true,
  )
  expect(hasOAuthPermission(prodScope, 'email')).toBe(true)
  expect(hasOAuthAppViewScope(prodScope, DEFAULT_APPVIEW_AUDIENCE)).toBe(true)
  expect(
    hasOAuthAppViewScope(prodScope, 'did:web:custom.example#bsky_appview'),
  ).toBe(true)
  expect(hasOAuthPermission('atproto', 'handle')).toBe(false)
  expect(hasOAuthPermission('atproto transition:generic', 'email')).toBe(false)
})

it('still recognizes existing granular grants', () => {
  expect(
    hasOAuthPermission('atproto account?attr=email&action=manage', 'email'),
  ).toBe(true)
  expect(hasOAuthPermission('atproto account:email', 'email')).toBe(false)
  expect(hasOAuthPermission('atproto identity?attr=handle', 'handle')).toBe(
    true,
  )
  const scope = `rpc:app.bsky.notification.listNotifications?aud=${encodeURIComponent(DEFAULT_APPVIEW_AUDIENCE)}`
  expect(hasOAuthAppViewScope(scope, DEFAULT_APPVIEW_AUDIENCE)).toBe(true)
  expect(
    hasOAuthAppViewScope(scope, 'did:web:custom.example#bsky_appview'),
  ).toBe(false)
})

it('rejects malformed service audiences', () => {
  for (const appview of [
    '*',
    'did:web:example.com',
    'did:web:example.com#bsky_appview identity:*',
  ]) {
    expect(() =>
      createOAuthMetadata({baseUrl: 'https://witchsky.app', appview}),
    ).toThrow()
  }
})
