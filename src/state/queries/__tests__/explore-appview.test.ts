import {getMain, XrpcResponseError} from '@atproto/lex'
import {renderHook} from '@testing-library/react-native'

import {PUBLIC_BSKY_SERVICE} from '#/lib/constants'
import {createLexClient} from '#/lib/lexClient'
import {useCustomAppViewDid} from '#/state/preferences/custom-appview-did'
import {
  exploreHeaders,
  useExploreAppView,
} from '#/state/queries/explore-appview'
import {useAppviewClient} from '#/state/session'
import {app} from '#/lexicons'

jest.mock('#/state/session', () => ({useAppviewClient: jest.fn()}))
jest.mock('#/lib/lexClient', () => ({createLexClient: jest.fn()}))
jest.mock('#/state/preferences/languages', () => ({
  getContentLanguages: () => ['fr'],
}))
jest.mock('#/state/preferences/custom-appview-did', () => ({
  ...jest.requireActual('#/state/preferences/custom-appview-did'),
  useCustomAppViewDid: jest.fn(),
  useCustomAppViewUrl: () => [undefined],
}))

const unavailable = new XrpcResponseError(
  getMain(app.bsky.unspecced.getSuggestedFeeds),
  new Response(null, {status: 501}),
  {encoding: 'application/json', body: {error: 'MethodNotImplemented'}},
)
const active = {call: jest.fn()}
const fallback = {call: jest.fn()}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(useAppviewClient).mockReturnValue(active as never)
  jest.mocked(createLexClient).mockReturnValue(fallback as never)
  jest
    .mocked(useCustomAppViewDid)
    .mockReturnValue(['did:web:example.org', jest.fn()])
})

it('retries unsupported Explore methods without account or topics', async () => {
  const {result} = renderHook(useExploreAppView)
  active.call.mockRejectedValueOnce(unavailable)
  fallback.call.mockResolvedValueOnce({feeds: []})
  await expect(
    result.current.request((client, isFallback) =>
      client.call(
        app.bsky.unspecced.getSuggestedFeeds,
        {},
        {
          headers: exploreHeaders(isFallback, 'private'),
        },
      ),
    ),
  ).resolves.toEqual({feeds: []})
  expect(createLexClient).toHaveBeenCalledWith({service: PUBLIC_BSKY_SERVICE})
  expect(fallback.call).toHaveBeenCalledWith(
    app.bsky.unspecced.getSuggestedFeeds,
    {},
    {headers: {'Accept-Language': 'fr'}},
  )
})

it('keeps empty results, unrelated failures, and active cursors on the selected service', async () => {
  const {result} = renderHook(useExploreAppView)
  const read = jest
    .fn()
    .mockResolvedValueOnce([])
    .mockRejectedValueOnce(new Error('offline'))
    .mockRejectedValueOnce(unavailable)
  await expect(result.current.request(read)).resolves.toEqual([])
  await expect(result.current.request(read)).rejects.toThrow('offline')
  await expect(result.current.request(read, 'active')).rejects.toBe(unavailable)
  expect(read).toHaveBeenCalledTimes(3)
})

it('continues a fallback cursor without sending it to the active service', async () => {
  const {result} = renderHook(useExploreAppView)
  const read = jest.fn().mockResolvedValue([])
  await result.current.request(read, 'default')
  expect(read).toHaveBeenCalledTimes(1)
  expect(read).toHaveBeenCalledWith(expect.anything(), true)
})

it('does not retry on the default AppView', async () => {
  jest.mocked(useCustomAppViewDid).mockReturnValue([undefined, jest.fn()])
  const {result} = renderHook(useExploreAppView)
  const read = jest.fn().mockRejectedValue(unavailable)
  await expect(result.current.request(read)).rejects.toBe(unavailable)
  expect(read).toHaveBeenCalledTimes(1)
})
