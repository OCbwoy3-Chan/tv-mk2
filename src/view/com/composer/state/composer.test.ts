import {composerReducer, createComposerState, type PostAction} from './composer'

jest.mock('#/state/gallery', () => ({
  createInitialImages: jest.fn(),
}))
jest.mock('#/logger', () => ({
  logger: {
    warn: jest.fn(),
  },
}))
jest.mock('#/state/queries/postgate/util', () => ({
  createPostgateRecord: jest.fn(() => ({})),
}))
jest.mock('#/state/queries/threadgate', () => ({
  threadgateRecordToAllowUISetting: jest.fn(() => []),
}))

function createState() {
  return createComposerState({
    initText: undefined,
    initMention: undefined,
    initImageUris: undefined,
    initQuoteUri: undefined,
    initInteractionSettings: undefined,
  })
}

describe('composerReducer', () => {
  it.each([3, 6])('moves an image with its edits in a set of %i', count => {
    const state = createState()
    const post = state.thread.posts[0]
    const images = Array.from({length: count}, (_, i) => {
      const source = {
        id: String(i),
        path: `file://${i}`,
        width: 100,
        height: 100,
        mime: 'image/jpeg',
      }
      return {source, alt: `Photo ${i}`, transformed: {...source, width: 80}}
    })
    const type = count > 4 ? 'gallery' : 'images'
    post.embed.media = {type, images}
    const move = (id: string, targetId: string) =>
      composerReducer(state, {
        type: 'update_post',
        postId: post.id,
        postAction: {type: 'embed_move_image', id, targetId},
      }).thread.posts[0].embed.media
    const [first, ...rest] = images
    expect(move('0', String(count - 1))).toEqual({
      type,
      images: [...rest, first],
    })
    expect(move('0', 'removed')).toBe(post.embed.media)
    expect(images[0]).toBe(first)
  })

  describe('retarget', () => {
    it.each(['reply', 'quote'])(
      'switches to a %s while preserving thread contents and media',
      kind => {
        const initial = createComposerState({
          initText: 'keep my words',
          initMention: undefined,
          initImageUris: undefined,
          initQuoteUri: 'at://did:plc:alice/app.bsky.feed.post/original',
          initInteractionSettings: undefined,
        })
        initial.thread.posts[0].embed.media = {type: 'images', images: []}
        initial.draftId = 'saved-draft'
        initial.loadedMediaMap = new Map([['photo', 'cached-photo']])
        const state = composerReducer(initial, {type: 'add_post'})
        const first = state.thread.posts[0]
        const next = composerReducer(state, {
          type: 'retarget',
          quoteUri:
            kind === 'quote'
              ? 'at://did:plc:bob/app.bsky.feed.post/target'
              : undefined,
        })

        expect(next.thread.posts[0].richtext).toBe(first.richtext)
        expect(next.thread.posts[0].embed.media).toBe(first.embed.media)
        expect(next.thread.posts[0].embed.link).toBe(first.embed.link)
        if (kind === 'quote') {
          expect(next.thread.posts[0].embed.quote?.uri).toContain(
            '/post/target',
          )
        } else {
          expect(next.thread.posts[0].embed.quote).toBeUndefined()
        }
        expect(next.thread.posts[1]).toBe(state.thread.posts[1])
        expect(next.draftId).toBe('saved-draft')
        expect(next.loadedMediaMap).toBe(state.loadedMediaMap)
        expect(next.activePostIndex).toBe(0)
        expect(next.isDirty).toBe(true)
        expect(next.mutableNeedsFocusActive).toBe(true)
      },
    )
  })
  it('preselects the requested topic for the first post only', () => {
    const topic = {value: 'Config2026'}
    const state = createComposerState({
      initText: undefined,
      initTopic: topic,
      initMention: undefined,
      initImageUris: undefined,
      initQuoteUri: undefined,
      initInteractionSettings: undefined,
    })

    const next = composerReducer(state, {type: 'add_post'})
    expect(next.thread.posts.map(post => post.topic)).toEqual([
      topic,
      undefined,
    ])
  })

  it('keeps a topic on the post it was selected for and lets it be cleared', () => {
    let state = composerReducer(createState(), {type: 'add_post'})
    const first = state.thread.posts[0]
    const topic = {value: 'Config2026'}
    state = composerReducer(state, {
      type: 'update_post',
      postId: first.id,
      postAction: {type: 'update_topic', topic},
    })

    expect(state.thread.posts[0].topic).toEqual(topic)
    expect(state.thread.posts[0].richtext).toBe(first.richtext)
    expect(state.thread.posts[1].topic).toBeUndefined()

    state = composerReducer(state, {
      type: 'update_post',
      postId: first.id,
      postAction: {type: 'update_topic', topic: undefined},
    })

    expect(state.thread.posts[0].topic).toBeUndefined()
  })

  describe('add_post', () => {
    it('selects the appended post and requests focus', () => {
      const state = createState()

      const nextState = composerReducer(state, {type: 'add_post'})

      expect(nextState.thread.posts).toHaveLength(2)
      expect(nextState.activePostIndex).toBe(1)
      expect(nextState.mutableNeedsFocusActive).toBe(true)
    })

    it('selects a post inserted in the middle of a thread', () => {
      let state = createState()
      state = composerReducer(state, {type: 'add_post'})
      state = composerReducer(state, {type: 'add_post'})

      const lastPostId = state.thread.posts[2].id
      state = composerReducer(state, {
        type: 'focus_post',
        postId: state.thread.posts[0].id,
      })

      const nextState = composerReducer(state, {type: 'add_post'})

      expect(nextState.thread.posts).toHaveLength(4)
      expect(nextState.activePostIndex).toBe(1)
      expect(nextState.thread.posts[2].id).not.toBe(lastPostId)
      expect(nextState.thread.posts[3].id).toBe(lastPostId)
      expect(nextState.mutableNeedsFocusActive).toBe(true)
    })
  })

  describe('poll', () => {
    function updatePost(
      state: ReturnType<typeof createState>,
      postAction: PostAction,
    ) {
      return composerReducer(state, {
        type: 'update_post',
        postId: state.thread.posts[0].id,
        postAction,
      })
    }

    it('adds a link card alongside a poll', () => {
      let state = updatePost(createState(), {type: 'poll_add'})
      state = updatePost(state, {
        type: 'embed_add_uri',
        uri: 'https://example.com',
      })

      expect(state.thread.posts[0].poll).toBeDefined()
      expect(state.thread.posts[0].embed.link?.uri).toBe('https://example.com')
    })

    it('adds a poll to a post with a link card', () => {
      let state = updatePost(createState(), {
        type: 'embed_add_uri',
        uri: 'https://example.com',
      })
      state = updatePost(state, {type: 'poll_add'})

      expect(state.thread.posts[0].poll).toBeDefined()
      expect(state.thread.posts[0].embed.link).toBeDefined()
    })

    it('ignores a quote added while a poll is attached', () => {
      let state = updatePost(createState(), {type: 'poll_add'})
      state = updatePost(state, {
        type: 'embed_add_uri',
        uri: 'https://bsky.app/profile/bob.test/post/3kquote',
      })

      expect(state.thread.posts[0].poll).toBeDefined()
      expect(state.thread.posts[0].embed.quote).toBeUndefined()
    })

    it.each([
      'https://bsky.app/profile/bob.test/feed/hot',
      'https://bsky.app/profile/bob.test/lists/3klist',
      'https://bsky.app/starter-pack/bob.test/3kpack',
      'https://bsky.app/start/bob.test/3kpack',
      'https://go.bsky.app/AbCdEf',
    ] as const)(
      'ignores a record link added while a poll is attached: %s',
      uri => {
        let state = updatePost(createState(), {type: 'poll_add'})
        state = updatePost(state, {type: 'embed_add_uri', uri})

        expect(state.thread.posts[0].poll).toBeDefined()
        expect(state.thread.posts[0].embed.link).toBeUndefined()
      },
    )

    it('does not add a poll to a post with a feed card', () => {
      let state = updatePost(createState(), {
        type: 'embed_add_uri',
        uri: 'https://bsky.app/profile/bob.test/feed/hot',
      })
      state = updatePost(state, {type: 'poll_add'})

      expect(state.thread.posts[0].poll).toBeUndefined()
    })

    it('does not add a poll to a post with a quote', () => {
      let state = updatePost(createState(), {
        type: 'embed_add_uri',
        uri: 'https://bsky.app/profile/bob.test/post/3kquote',
      })
      state = updatePost(state, {type: 'poll_add'})

      expect(state.thread.posts[0].poll).toBeUndefined()
    })

    it('starts with the default theme and keeps a chosen one', () => {
      let state = updatePost(createState(), {type: 'poll_add'})
      expect(state.thread.posts[0].poll?.theme).toBe('default')

      state = updatePost(state, {type: 'poll_set_theme', theme: 'green'})
      state = updatePost(state, {type: 'poll_add_option'})

      expect(state.thread.posts[0].poll?.theme).toBe('green')
    })
  })
})

describe('createComposerState', () => {
  const quoteUri = 'at://did:plc:alice/app.bsky.feed.post/3kquote'

  it('quotes the post at initQuoteUri', () => {
    const state = createComposerState({
      initText: undefined,
      initMention: undefined,
      initImageUris: undefined,
      initQuoteUri: quoteUri,
      initInteractionSettings: undefined,
    })

    expect(state.thread.posts[0].embed.quote).toEqual({
      type: 'link',
      uri: 'https://witchsky.app/profile/did:plc:alice/post/3kquote',
    })
  })

  it('prefers initQuoteUri over a post link in initText', () => {
    const state = createComposerState({
      initText: 'look https://bsky.app/profile/bob.test/post/3kother',
      initMention: undefined,
      initImageUris: undefined,
      initQuoteUri: quoteUri,
      initInteractionSettings: undefined,
    })

    expect(state.thread.posts[0].embed.quote?.uri).toBe(
      'https://witchsky.app/profile/did:plc:alice/post/3kquote',
    )
  })
})

it('focuses adjacent posts without moving or dirtying the thread', () => {
  let state = composerReducer(createState(), {type: 'add_post'})
  state = {...state, isDirty: false}
  const focused = composerReducer(state, {
    type: 'focus_adjacent_post',
    direction: 'up',
  })
  expect(focused.activePostIndex).toBe(0)
  expect(focused.thread).toBe(state.thread)
  expect(focused.isDirty).toBe(false)
  expect(focused.mutableNeedsFocusActive).toBe(true)
  expect(
    composerReducer(focused, {type: 'focus_adjacent_post', direction: 'up'}),
  ).toBe(focused)
})

it('restores video ownership, alt text and caption tracks when redrafting', () => {
  const captions = [
    {lang: 'en', file: {name: 'en.vtt'} as File},
    {lang: 'fr', file: {name: 'fr.vtt'} as File},
  ]
  const state = createComposerState({
    initText: 'Redrafted post',
    initMention: undefined,
    initImageUris: undefined,
    initQuoteUri: undefined,
    initInteractionSettings: undefined,
    initVideoUri: {
      uri: 'https://video.test/playlist.m3u8',
      width: 1920,
      height: 1080,
      blobRef: {cid: 'original', mimeType: 'video/mp4'} as never,
      ownerDid: 'did:plc:source',
      altText: 'Video description',
      captions,
      originalCaptions: [
        {lang: 'de', file: {cid: 'caption', mimeType: 'text/vtt'}},
      ],
    },
  })
  const media = state.thread.posts[0].embed.media
  expect(media?.type).toBe('video')
  if (media?.type !== 'video') throw new Error('Missing video')
  expect(media.video.status).toBe('done')
  expect(media.video.captions).toEqual(captions)
  expect(media.video.altText).toBe('Video description')
  if (media.video.status !== 'done') throw new Error('Video not ready')
  expect(media.video.pendingPublish.ownerDid).toBe('did:plc:source')
  expect(
    'originalCaptions' in media.video && media.video.originalCaptions?.[0].lang,
  ).toBe('de')
})
