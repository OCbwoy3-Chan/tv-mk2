import {toDatetimeString} from '@atproto/syntax'
import {RichText} from '@bsky/sdk/richtext'
import {act, render, waitFor} from '@testing-library/react-native'

import {
  type ComposerHandle,
  type ComposerOpts,
  Provider,
  useComposerControls,
  useComposerState,
  useOpenComposer,
  useRegisterComposerHandle,
} from '#/state/shell/composer'
import {type ComposerState} from '#/view/com/composer/state/composer'
import {type VideoState} from '#/view/com/composer/state/video'
import {encodeRecovery} from './codec'
import {clearRecovery, readRecovery, saveRecovery} from './index.web'

let mockCurrentDid: string | undefined = 'alice'
const mockRemoveQueries = jest.fn()
const mockSessionStorage = new Map<string, string>()
const mockMediaStorage = new Map<string, Record<string, Blob>>()
let mockReadRecovery: typeof readRecovery | undefined
const mockSwitchOpen = jest.fn()
let mockSwitchPrompt: {
  isRedraft?: boolean
  hasPoll: boolean
  onMove: () => void
  onSaveAndStartNew: () => void
  onClose: () => void
}

jest.mock('#/components/Prompt', () => ({
  usePromptControl: () => ({open: mockSwitchOpen}),
}))
jest.mock('#/components/MinimizedComposerPrompt', () => ({
  MinimizedComposerPrompt: (props: typeof mockSwitchPrompt) => {
    mockSwitchPrompt = props
    return null
  },
}))

jest.unmock('multiformats/cid')

/* Run scheduled cache purges immediately so tests can assert their effects. */
globalThis.requestIdleCallback = (callback: IdleRequestCallback) => {
  callback({didTimeout: false, timeRemaining: () => 0})
  return 0
}
globalThis.cancelIdleCallback = () => {}

jest.mock('idb-keyval', () => ({
  createStore: jest.fn(),
  get: jest.fn((key: string) => Promise.resolve(mockMediaStorage.get(key))),
  update: jest.fn(
    (
      key: string,
      updater: (
        previous: Record<string, Blob> | undefined,
      ) => Record<string, Blob>,
    ) => {
      mockMediaStorage.set(key, updater(mockMediaStorage.get(key)))
      return Promise.resolve()
    },
  ),
  del: jest.fn((key: string) => {
    mockMediaStorage.delete(key)
    return Promise.resolve()
  }),
}))
jest.mock('#/logger', () => ({logger: {error: jest.fn()}}))
jest.mock('#/lib/media/video/telemetry', () => ({
  createVideoTelemetry: jest.fn(),
}))

jest.mock('@lingui/react', () => ({
  useLingui: () => ({_: (message: {message: string}) => message.message}),
}))
jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({removeQueries: mockRemoveQueries}),
}))
jest.mock('#/state/session', () => ({
  useSession: () => ({
    currentAccount: mockCurrentDid ? {did: mockCurrentDid} : undefined,
    accounts: [{did: 'alice'}, {did: 'bob'}],
  }),
}))
jest.mock('#/state/gallery', () => ({
  purgeTemporaryImageFiles: jest.fn(),
}))
jest.mock('#/state/queries/resolve-link', () => ({
  precacheResolveLinkQuery: jest.fn(),
  RQKEY_GIF_ROOT: 'gif',
  RQKEY_LINK_ROOT: 'link',
}))
jest.mock('#/state/shell/composer/recovery', () => {
  const actual = jest.requireActual<typeof import('./index.web')>('./index.web')
  return {
    ...actual,
    readRecovery: (did: string) =>
      (mockReadRecovery ?? actual.readRecovery)(did),
  }
})
jest.mock('#/components/Toast', () => ({show: jest.fn()}))

function composition(text: string): ComposerState {
  return {
    activePostIndex: 0,
    mutableNeedsFocusActive: false,
    isDirty: true,
    loadedMediaMap: new Map(),
    originalLocalRefs: new Set(['photo']),
    thread: {
      postgate: {
        $type: 'app.bsky.feed.postgate',
        post: 'at://did:plc:alice/app.bsky.feed.post/test',
        createdAt: toDatetimeString(new Date()),
      },
      threadgate: [],
      posts: [
        {
          id: 'post',
          richtext: new RichText({text}),
          shortenedGraphemeLength: text.length,
          labels: [],
          tags: ['tag'],
          embed: {quote: undefined, media: undefined, link: undefined},
        },
      ],
    },
  }
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: jest.fn(() =>
      Promise.resolve({
        ok: true,
        blob: () => Promise.resolve(new Blob(['cached media'])),
      }),
    ),
  })
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: jest.fn(() => 'blob:restored-media'),
  })
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => mockSessionStorage.get(key) ?? null,
      setItem: (key: string, value: string) =>
        mockSessionStorage.set(key, value),
      removeItem: (key: string) => mockSessionStorage.delete(key),
    },
  })
})

afterEach(() => {
  clearRecovery('alice')
  mockSessionStorage.clear()
  mockMediaStorage.clear()
  mockCurrentDid = 'alice'
  mockReadRecovery = undefined
  jest.restoreAllMocks()
  jest.clearAllMocks()
})

it('retains the latest composition and its browser media references', async () => {
  saveRecovery('alice', {activeAccountDid: 'alice'}, composition('first'))
  const state = composition('latest')
  state.loadedMediaMap = new Map([['photo', 'blob:photo']])
  saveRecovery('alice', {activeAccountDid: 'bob', onPost: jest.fn()}, state)

  const recovery = (await readRecovery('alice'))!
  expect(recovery.opts).toEqual({activeAccountDid: 'bob'})
  expect(recovery.state.thread).toBe(state.thread)
  expect(recovery.state.thread.posts[0].richtext.text).toBe('latest')
  expect(recovery.state.thread.posts[0].richtext).toBeInstanceOf(RichText)
  expect(recovery.state.loadedMediaMap?.get('photo')).toBe('blob:photo')
  expect(recovery.state.originalLocalRefs?.has('photo')).toBe(true)
  expect(recovery.state.mutableNeedsFocusActive).toBe(true)
  expect(state.mutableNeedsFocusActive).toBe(false)
})

function reloadedTab() {
  let tab: typeof import('./index.web') | undefined
  jest.isolateModules(() => {
    tab = jest.requireActual<typeof import('./index.web')>('./index.web')
  })
  return tab!
}

it.each(['', ' \n\t '])(
  'does not reopen an empty composer (%j)',
  async text => {
    saveRecovery('alice', {activeAccountDid: 'alice'}, composition(text))
    expect(await readRecovery('alice')).toBeUndefined()
    expect(await reloadedTab().readRecovery('alice')).toBeUndefined()
    expect(mockSessionStorage.size).toBe(0)
    expect(observeComposer().state).toBeUndefined()
  },
)

it('clears the previous recovery when all contents are removed', async () => {
  saveRecovery('alice', {activeAccountDid: 'alice'}, composition('remove me'))
  expect(mockSessionStorage.size).toBe(1)
  saveRecovery('alice', {activeAccountDid: 'alice'}, composition(''))
  expect(await readRecovery('alice')).toBeUndefined()
  expect(await reloadedTab().readRecovery('alice')).toBeUndefined()
  expect(mockSessionStorage.size).toBe(0)
})

it.each([
  {
    kind: 'a poll with a choice',
    embed: {poll: {options: ['Yes', ''], duration: '1d'}},
  },
  {
    kind: 'an event with a name',
    embed: {
      event: {
        name: 'Picnic',
        date: '2026-12-01',
        time: '12:00',
        timezone: 'UTC',
        mode: 'inperson',
      },
    },
  },
] as const)('keeps a composition that only has $kind', async ({embed}) => {
  const state = composition('')
  Object.assign(state.thread.posts[0].embed, embed)
  saveRecovery('alice', {activeAccountDid: 'alice'}, state)
  expect(await readRecovery('alice')).toBeDefined()
  expect(await reloadedTab().readRecovery('alice')).toBeDefined()
})

it.each([
  {kind: 'poll', embed: {poll: {options: ['', ' '], duration: '1d'}}},
  {
    kind: 'event',
    embed: {
      event: {
        name: ' ',
        date: '2026-12-01',
        time: '12:00',
        timezone: 'UTC',
        mode: 'inperson',
      },
    },
  },
] as const)('does not keep an untouched $kind', async ({embed}) => {
  const state = composition('')
  Object.assign(state.thread.posts[0].embed, embed)
  saveRecovery('alice', {activeAccountDid: 'alice'}, state)
  expect(await readRecovery('alice')).toBeUndefined()
  expect(mockSessionStorage.size).toBe(0)
})

it('ignores and clears empty snapshots saved by previous versions', () => {
  mockSessionStorage.set(
    'composerRecovery',
    JSON.stringify({
      id: 'old-snapshot',
      raw: encodeRecovery({activeAccountDid: 'alice'}, composition('')),
    }),
  )
  mockReadRecovery = reloadedTab().readRecovery
  expect(observeComposer().state).toBeUndefined()
  expect(mockSessionStorage.size).toBe(0)
})

it('restores content in later posts even when the first post is empty', async () => {
  const state = composition('')
  state.thread.posts.push({
    ...composition('second post').thread.posts[0],
    id: 'second',
  })
  saveRecovery('alice', {activeAccountDid: 'alice'}, state)
  const restored = await reloadedTab().readRecovery('alice')
  expect(restored?.state.thread.posts[1].richtext.text).toBe('second post')
})

it.each(['link', 'quote'] as const)(
  'restores a %s without accompanying text',
  async embed => {
    const state = composition('')
    state.thread.posts[0].embed[embed] = {
      type: 'link',
      uri: 'https://example.com',
    }
    saveRecovery('alice', {activeAccountDid: 'alice'}, state)
    const restored = await reloadedTab().readRecovery('alice')
    expect(restored?.state.thread.posts[0].embed[embed]?.uri).toBe(
      'https://example.com',
    )
  },
)

it('reopens the latest thread after a page reload', async () => {
  const state = composition('unfinished post')
  state.loadedMediaMap = new Map()
  state.thread.posts.push({
    ...state.thread.posts[0],
    id: 'second',
    richtext: new RichText({text: 'second post'}),
  })
  saveRecovery('alice', {activeAccountDid: 'alice'}, state)

  const restored = await reloadedTab().readRecovery('alice')
  expect(restored?.state.thread.posts.map(post => post.richtext.text)).toEqual([
    'unfinished post',
    'second post',
  ])
  expect(restored?.state.mutableNeedsFocusActive).toBe(true)
  mockReadRecovery = reloadedTab().readRecovery
  const session = observeComposer()
  expect(session.state?.recoveredState?.thread.posts[0].richtext.text).toBe(
    'unfinished post',
  )
})

it('keeps recovery isolated to the browser tab', async () => {
  saveRecovery(
    'alice',
    {activeAccountDid: 'alice'},
    composition('only this tab'),
  )
  const saved = new Map(mockSessionStorage)
  mockSessionStorage.clear()
  expect(await reloadedTab().readRecovery('alice')).toBeUndefined()
  for (const [key, value] of saved) mockSessionStorage.set(key, value)
  expect(
    (await reloadedTab().readRecovery('alice'))?.state.thread.posts[0].richtext
      .text,
  ).toBe('only this tab')
})

it('does not restore an explicitly closed composition after reloading', async () => {
  saveRecovery('alice', {activeAccountDid: 'alice'}, composition('discard me'))
  clearRecovery('alice')
  expect(await reloadedTab().readRecovery('alice')).toBeUndefined()
})

it('restores cached image bytes with fresh blob URLs before reopening', async () => {
  const blob = new Blob(['photo'], {type: 'image/jpeg'})
  const mockFetch = jest.fn(() =>
    Promise.resolve({ok: true, blob: () => Promise.resolve(blob)}),
  )
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: mockFetch,
  })
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: jest.fn(() => 'blob:restored-photo'),
  })
  const state = composition('')
  state.loadedMediaMap = new Map([['photo', 'blob:photo']])
  state.thread.posts[0].embed.media = {
    type: 'images',
    images: [
      {
        alt: 'photo description',
        source: {
          id: 'photo',
          path: 'blob:photo',
          width: 100,
          height: 100,
          mime: 'image/jpeg',
        },
      },
    ],
  }
  saveRecovery('alice', {activeAccountDid: 'alice'}, state)
  await waitFor(() => expect(mockMediaStorage.size).toBe(1))
  expect(mockFetch).toHaveBeenCalledTimes(1)
  saveRecovery('alice', {activeAccountDid: 'alice'}, state)
  expect(mockFetch).toHaveBeenCalledTimes(1)

  mockReadRecovery = reloadedTab().readRecovery
  const session = observeComposer()
  expect(session.state).toBeUndefined()
  await waitFor(() => expect(session.state?.recoveredState).toBeDefined())
  const media = session.state?.recoveredState?.thread.posts[0].embed.media
  expect(media?.type === 'images' && media.images[0].source.path).toBe(
    'blob:restored-photo',
  )
  expect(media?.type === 'images' && media.images[0].alt).toBe(
    'photo description',
  )
  expect(session.state?.recoveredState?.loadedMediaMap?.get('photo')).toBe(
    'blob:restored-photo',
  )
  act(() => {
    session.controls!.closeComposer()
  })
  expect(mockMediaStorage.size).toBe(0)
})

it('keeps gallery images and later alt edits across reloads with limited session storage', async () => {
  jest.spyOn(sessionStorage, 'setItem').mockImplementation((key, value) => {
    if (value.length > 5000) throw new Error('quota exceeded')
    mockSessionStorage.set(key, value)
  })
  let nextUrl = 0
  jest
    .spyOn(URL, 'createObjectURL')
    .mockImplementation(() => `blob:restored-${nextUrl++}`)
  const state = composition('gallery')
  const images = Array.from({length: 7}, (_, i) => ({
    alt: '',
    source: {
      id: String(i),
      path: `data:image/png;base64,${'AAAA'.repeat(400)}AAA${i}`,
      width: 100,
      height: 100,
      mime: 'image/png',
    },
  }))
  state.thread.posts[0].embed.media = {
    type: 'images',
    images: images.slice(0, 2),
  }
  saveRecovery('alice', {}, state)
  state.thread.posts[0].embed.media = {type: 'gallery', images}
  saveRecovery('alice', {}, state)
  images.forEach((image, i) => {
    image.alt = `description ${i}`
  })
  saveRecovery('alice', {}, state)
  expect(mockSessionStorage.get('composerRecovery')).not.toContain(
    'data:image/',
  )
  await waitFor(() =>
    expect(Object.keys([...mockMediaStorage.values()][0] ?? {})).toHaveLength(
      7,
    ),
  )

  const tab = reloadedTab()
  const restored = (await tab.readRecovery('alice'))!
  tab.saveRecovery('alice', {}, restored.state)
  const again = await reloadedTab().readRecovery('alice')
  const media = again?.state.thread.posts[0].embed.media
  if (media?.type !== 'gallery') throw new Error('missing gallery')
  expect(media.images.map(image => image.alt)).toEqual(
    images.map(image => image.alt),
  )
  expect(new Set(media.images.map(image => image.source.path)).size).toBe(7)
  expect(
    media.images.every(image => image.source.path.startsWith('blob:restored-')),
  ).toBe(true)
  expect(fetch).toHaveBeenCalledTimes(7)
})

it('does not replace a new composition with a delayed recovery', async () => {
  let finish: (
    recovery: Awaited<ReturnType<typeof readRecovery>>,
  ) => void = () => {}
  mockReadRecovery = () =>
    new Promise(resolve => {
      finish = resolve
    })
  const session = observeComposer()
  act(() => session.open!({text: 'new composition'}))
  await act(() => {
    finish({
      version: 1,
      opts: {activeAccountDid: 'alice'},
      state: composition('old composition'),
    })
    return Promise.resolve()
  })
  expect(session.state?.text).toBe('new composition')
  expect(session.state?.recoveredState).toBeUndefined()
})

it('restores browser files and caption metadata after a reload', async () => {
  const file = new File(['WEBVTT\n\ncaption'], 'captions.vtt', {
    type: 'text/vtt',
    lastModified: 123,
  })
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: jest.fn(() =>
      Promise.resolve({ok: true, blob: () => Promise.resolve(file)}),
    ),
  })
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: jest.fn(() => 'blob:caption-file'),
  })
  const state = composition('captioned video')
  state.thread.posts[0].embed.media = {
    type: 'video',
    video: {
      status: 'done',
      progress: 100,
      abortController: new AbortController(),
      asset: null,
      altText: 'video description',
      captions: [{lang: 'en', file}],
    } as VideoState,
  }
  saveRecovery('alice', {activeAccountDid: 'alice'}, state)
  await waitFor(() => expect(mockMediaStorage.size).toBe(1))
  const restored = await reloadedTab().readRecovery('alice')
  const media = restored?.state.thread.posts[0].embed.media
  expect(media?.type).toBe('video')
  if (media?.type !== 'video') throw new Error('missing video')
  expect(media.video.altText).toBe('video description')
  expect(media.video.captions[0].lang).toBe('en')
  expect(media.video.captions[0].file).toBeInstanceOf(File)
  expect(media.video.captions[0].file.name).toBe('captions.vtt')
  expect(media.video.captions[0].file.type).toBe('text/vtt')
  expect(media.video.captions[0].file.lastModified).toBe(123)
  expect(await media.video.captions[0].file.text()).toBe('WEBVTT\n\ncaption')
})

it('preserves post text that happens to match an attachment URL', async () => {
  const state = composition('blob:photo')
  state.loadedMediaMap = new Map([['photo', 'blob:photo']])
  saveRecovery('alice', {activeAccountDid: 'alice'}, state)
  await waitFor(() => expect(mockMediaStorage.size).toBe(1))
  const restored = await reloadedTab().readRecovery('alice')
  expect(restored?.state.thread.posts[0].richtext.text).toBe('blob:photo')
  expect(restored?.state.loadedMediaMap?.get('photo')).not.toBe('blob:photo')
})

it('does not resurrect a cleared composition when a media copy finishes', async () => {
  let finish: (blob: Blob) => void = () => {}
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: jest.fn(() =>
      Promise.resolve({
        ok: true,
        blob: () =>
          new Promise<Blob>(resolve => {
            finish = resolve
          }),
      }),
    ),
  })
  const state = composition('discard me')
  state.loadedMediaMap = new Map([['photo', 'blob:photo']])
  saveRecovery('alice', {activeAccountDid: 'alice'}, state)
  await Promise.resolve()
  clearRecovery('alice')
  finish(new Blob(['photo']))
  await Promise.resolve()
  expect(mockMediaStorage.size).toBe(0)
  expect(await reloadedTab().readRecovery('alice')).toBeUndefined()
})

it('keeps the composer usable if browser storage is unavailable', async () => {
  jest.spyOn(sessionStorage, 'setItem').mockImplementation(() => {
    throw new Error('quota exceeded')
  })
  saveRecovery(
    'alice',
    {activeAccountDid: 'alice'},
    composition('keep in memory'),
  )
  expect(
    (await readRecovery('alice'))?.state.thread.posts[0].richtext.text,
  ).toBe('keep in memory')
})

it('restores the tab composer through a signed-out transition into another account', () => {
  let composer: ReturnType<typeof useComposerState>
  let openComposer: ReturnType<typeof useOpenComposer>['openComposer']
  let closeComposer: ReturnType<typeof useComposerControls>['closeComposer']

  function Observer() {
    composer = useComposerState()
    ;({openComposer} = useOpenComposer())
    ;({closeComposer} = useComposerControls())
    return null
  }

  function Shell({did}: {did: string | undefined}) {
    return (
      <Provider key={did}>
        <Observer />
      </Provider>
    )
  }

  const screen = render(<Shell did={mockCurrentDid} />)
  act(() => openComposer({activeAccountDid: 'alice'}))
  const state = composition('unfinished thread')
  saveRecovery('alice', composer!, state)

  mockCurrentDid = undefined
  screen.rerender(<Shell did={mockCurrentDid} />)
  expect(composer).toBeUndefined()

  mockCurrentDid = 'bob'
  screen.rerender(<Shell did={mockCurrentDid} />)
  expect(composer?.activeAccountDid).toBe('alice')
  expect(composer?.recoveredState?.thread).toBe(state.thread)
  expect(composer?.recoveredState?.mutableNeedsFocusActive).toBe(true)

  act(() => {
    closeComposer()
  })
  mockCurrentDid = undefined
  screen.rerender(<Shell did={mockCurrentDid} />)
  mockCurrentDid = 'alice'
  screen.rerender(<Shell did={mockCurrentDid} />)
  expect(composer).toBeUndefined()
})

function observeComposer(handle?: ComposerHandle) {
  const session: {
    state?: ReturnType<typeof useComposerState>
    controls?: ReturnType<typeof useComposerControls>
    open?: ReturnType<typeof useOpenComposer>['openComposer']
  } = {}

  function Observer() {
    session.state = useComposerState()
    session.controls = useComposerControls()
    session.open = useOpenComposer().openComposer
    // Stands in for the mounted composer
    const register = useRegisterComposerHandle()
    if (handle) register(handle)
    return null
  }

  render(
    <Provider>
      <Observer />
    </Provider>,
  )
  return session
}

it('keeps minimized content and callbacks through navigation and restores it', () => {
  const session = observeComposer()
  const onPost = jest.fn()
  const recoveredState = composition('unfinished post')
  act(() => session.open!({text: 'original', onPost, recoveredState}))
  act(() => session.controls!.minimizeComposer())

  expect(session.state?.isMinimized).toBe(true)
  expect(session.state?.recoveredState).toBe(recoveredState)
  act(() => expect(session.controls!.closeComposer()).toBe(false))
  expect(mockRemoveQueries).not.toHaveBeenCalled()

  act(() => session.controls!.restoreComposer())
  expect(session.state?.isMinimized).toBe(false)
  expect(session.state?.onPost).toBe(onPost)

  act(() => expect(session.controls!.closeComposer()).toBe(true))
  expect(session.state).toBeUndefined()
  expect(mockRemoveQueries).toHaveBeenCalledTimes(2)
})

it('asks before replacing a minimized session, and can keep it as it was', () => {
  const session = observeComposer()
  act(() =>
    session.open!({
      text: 'keep me',
      openGallery: true,
      openAccountSwitcher: true,
    }),
  )
  act(() => session.controls!.minimizeComposer())
  act(() => session.open!({text: 'replacement'}))

  expect(mockSwitchOpen).toHaveBeenCalledTimes(1)
  expect(session.state?.isMinimized).toBe(true)
  act(() => mockSwitchPrompt.onClose())
  expect(session.state?.isMinimized).toBe(true)
  act(() => session.controls!.restoreComposer())
  expect(session.state?.isMinimized).toBe(false)
  expect(session.state?.text).toBe('keep me')
  expect(session.state?.openGallery).toBe(false)
  expect(session.state?.openAccountSwitcher).toBe(false)
})

it('reopens a minimized session when opened without anything new', () => {
  const session = observeComposer()
  act(() => session.open!({text: 'keep me'}))
  act(() => session.controls!.minimizeComposer())
  act(() => session.open!({logContext: 'Fab'}))

  expect(mockSwitchOpen).not.toHaveBeenCalled()
  expect(session.state?.isMinimized).toBe(false)
  expect(session.state?.text).toBe('keep me')
})

function summary(
  overrides: Partial<ReturnType<ComposerHandle['getSummary']>> = {},
) {
  return {
    isEmpty: false,
    preview: 'my post',
    canSaveDraft: true,
    hasPoll: false,
    isBusy: false,
    ...overrides,
  }
}

it('replaces an empty minimized session without asking', () => {
  const session = observeComposer({
    getSummary: () => summary({isEmpty: true}),
    saveDraft: jest.fn(),
    snapshot: () => ({}),
  })
  act(() => session.open!({}))
  const minimized = session.state
  act(() => session.controls!.minimizeComposer())
  act(() => session.open!({quote: targetPost()}))

  expect(mockSwitchOpen).not.toHaveBeenCalled()
  expect(session.state?.isMinimized).toBeFalsy()
  expect(session.state?.quote?.uri).toBe(targetPost().uri)
  expect(session.state?.sessionKey).not.toBe(minimized?.sessionKey)
})

it('reopens a minimized reply to the same post without asking', () => {
  const post = targetPost()
  const session = observeComposer({
    getSummary: () => summary({replyToUri: post.uri}),
    saveDraft: jest.fn(),
    snapshot: () => ({}),
  })
  act(() => session.open!({replyTo: {...post, text: 'target post'}}))
  act(() => session.controls!.minimizeComposer())
  act(() => session.open!({replyTo: {...post, text: 'target post'}}))

  expect(mockSwitchOpen).not.toHaveBeenCalled()
  expect(session.state?.isMinimized).toBe(false)
})

it('saves the minimized session as a draft before starting another', async () => {
  const saveDraft = jest.fn(() => Promise.resolve(true))
  const session = observeComposer({
    getSummary: () => summary({hasPoll: true}),
    saveDraft,
    snapshot: () => ({}),
  })
  act(() => session.open!({text: 'first post'}))
  act(() => session.controls!.minimizeComposer())
  act(() => session.open!({quote: targetPost()}))
  expect(mockSwitchPrompt.hasPoll).toBe(true)
  act(() => mockSwitchPrompt.onSaveAndStartNew())

  await waitFor(() => expect(session.state?.quote).toBeDefined())
  expect(saveDraft).toHaveBeenCalledTimes(1)
  expect(session.state?.text).toBeUndefined()
  expect(session.state?.isMinimized).toBeFalsy()
})

it('keeps the minimized post’s quote when moving it to a reply', () => {
  const session = observeComposer({
    getSummary: () =>
      summary({quoteUri: 'https://witchsky.app/profile/c/post/q'}),
    saveDraft: jest.fn(),
    snapshot: () => ({}),
  })
  act(() => session.open!({text: 'quoting carol'}))
  act(() => session.controls!.minimizeComposer())
  act(() => session.open!({replyTo: {...targetPost(), text: 'target post'}}))
  act(() => mockSwitchPrompt.onMove())

  expect(session.state?.replyTo?.uri).toBe(targetPost().uri)
  expect(session.state?.target?.keepQuote).toBe(true)
})

it('sets a minimized post aside for an edit and brings it back after', () => {
  const recoveredState = composition('keep me for later')
  const session = observeComposer({
    getSummary: () => summary(),
    saveDraft: jest.fn(),
    snapshot: () => ({recoveredState, activeAccountDid: 'alice'}),
  })
  act(() => session.open!({text: 'keep me for later'}))
  act(() => session.controls!.minimizeComposer())
  const editPost = targetPost()
  act(() => session.open!({editPost}))

  expect(mockSwitchOpen).not.toHaveBeenCalled()
  expect(session.state?.editPost).toBe(editPost)
  act(() => expect(session.controls!.closeComposer()).toBe(true))

  expect(session.state?.isMinimized).toBe(true)
  expect(session.state?.editPost).toBeUndefined()
  expect(session.state?.recoveredState).toBe(recoveredState)
  expect(mockRemoveQueries).not.toHaveBeenCalled()
})

it('keeps a minimized redraft replacing its original when moved', () => {
  const session = observeComposer({
    getSummary: () => summary(),
    saveDraft: jest.fn(),
    snapshot: () => ({}),
  })
  const replaceOriginal = jest.fn()
  const onPost = jest.fn()
  act(() =>
    session.open!({
      text: 'redrafted',
      redraftOf: 'at://did:plc:alice/app.bsky.feed.post/old',
      onPost: replaceOriginal,
    }),
  )
  act(() => session.controls!.minimizeComposer())
  act(() =>
    session.open!({replyTo: {...targetPost(), text: 'target post'}, onPost}),
  )
  expect(mockSwitchPrompt.isRedraft).toBe(true)
  act(() => mockSwitchPrompt.onMove())

  session.state?.onPost?.('at://did:plc:alice/app.bsky.feed.post/new')
  expect(replaceOriginal).toHaveBeenCalledTimes(1)
  expect(onPost).toHaveBeenCalledTimes(1)
})

it('does not create a session when minimizing or restoring a closed composer', () => {
  const session = observeComposer()
  act(() => session.controls!.minimizeComposer())
  act(() => session.controls!.restoreComposer())
  expect(session.state).toBeUndefined()
})

it('can finish and clean up a post that publishes while minimized', () => {
  const session = observeComposer()
  act(() => session.open!({text: 'publishing in the background'}))
  act(() => session.controls!.minimizeComposer())
  act(() =>
    expect(session.controls!.closeComposer({includeMinimized: true})).toBe(
      true,
    ),
  )
  expect(session.state).toBeUndefined()
  expect(mockRemoveQueries).toHaveBeenCalledTimes(2)
})

function targetPost(): NonNullable<ComposerOpts['quote']> {
  return {
    uri: 'at://did:plc:bob/app.bsky.feed.post/target',
    cid: 'target-cid',
    author: {did: 'did:plc:bob', handle: 'bob.test'},
    record: {text: 'target post'},
    indexedAt: '2026-10-31T12:00:00.000Z',
  }
}

it.each(['replyTo', 'quote'] as const)(
  'confirms switching a minimized post to %s without replacing its contents',
  kind => {
    const session = observeComposer()
    const recoveredState = composition('keep this post')
    const oldOnPost = jest.fn()
    const onPost = jest.fn()
    const post = targetPost()
    const target =
      kind === 'quote'
        ? {quote: post}
        : {replyTo: {...post, text: 'target post'}}
    act(() => session.open!({recoveredState, onPost: oldOnPost}))
    act(() => session.controls!.minimizeComposer())
    act(() => session.open!({...target, onPost, logContext: 'PostReply'}))

    expect(mockSwitchOpen).toHaveBeenCalledTimes(1)
    expect(session.state?.isMinimized).toBe(true)
    expect(session.state?.target).toBeUndefined()
    expect(session.state?.onPost).toBe(oldOnPost)

    const confirm = mockSwitchPrompt.onMove
    act(() => mockSwitchPrompt.onClose())
    act(() => confirm())

    expect(session.state?.isMinimized).toBe(false)
    expect(session.state?.recoveredState).toBe(recoveredState)
    expect(session.state?.target).toEqual({
      ...target,
      keepQuote: kind === 'replyTo',
    })
    expect(session.state?.[kind]?.uri).toBe(post.uri)
    expect(session.state?.onPost).toBe(onPost)
  },
)

it('keeps the original target and contents minimized when switching is cancelled', () => {
  const session = observeComposer()
  const recoveredState = composition('keep this post')
  const original = targetPost()
  act(() => session.open!({quote: original, recoveredState}))
  act(() => session.controls!.minimizeComposer())
  const minimized = session.state
  act(() =>
    session.open!({replyTo: {...targetPost(), text: 'new reply target'}}),
  )
  act(() => mockSwitchPrompt.onClose())

  expect(session.state).toBe(minimized)
  act(() => session.open!({}))
  expect(session.state?.quote).toBe(original)
  expect(session.state?.recoveredState).toBe(recoveredState)
})

it('does not apply a pending target to a different composition', () => {
  const session = observeComposer()
  act(() => session.open!({text: 'first post'}))
  act(() => session.controls!.minimizeComposer())
  act(() => session.open!({quote: targetPost()}))
  const confirm = mockSwitchPrompt.onMove
  act(() => {
    session.controls!.closeComposer({includeMinimized: true})
  })
  act(() => session.open!({text: 'another post'}))
  act(() => confirm())

  expect(session.state?.text).toBe('another post')
  expect(session.state?.quote).toBeUndefined()
})

it('recovers a minimized tab draft without reopening it or clearing its cached post', () => {
  saveRecovery(
    'alice',
    {activeAccountDid: 'alice', isMinimized: true},
    composition('keep this minimized post'),
  )
  mockReadRecovery = reloadedTab().readRecovery
  const session = observeComposer()
  expect(session.state?.isMinimized).toBe(true)
  expect(session.state?.recoveredState?.thread.posts[0].richtext.text).toBe(
    'keep this minimized post',
  )
  act(() => expect(session.controls!.closeComposer()).toBe(false))
  expect(mockSessionStorage.size).toBe(1)
  act(() => session.controls!.restoreComposer())
  expect(session.state?.isMinimized).toBe(false)
  expect(session.state?.recoveredState?.thread.posts[0].richtext.text).toBe(
    'keep this minimized post',
  )
  act(() => {
    session.controls!.closeComposer()
  })
  expect(mockSessionStorage.size).toBe(0)
})
