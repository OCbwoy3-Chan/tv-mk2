import {Router} from '#/lib/routes/router'

const router = new Router<{PostThread: unknown}>({
  PostThread: '/profile/:name/post/:rkey',
})
const did = 'did:web:vessel.darkworld.download'

it.each([did, encodeURIComponent(did), 'kris.kralsei.stream'])(
  'decodes the post route identifier %s',
  name => {
    expect(router.matchPath(`/profile/${name}/post/test-post`)).toEqual([
      'PostThread',
      {name: decodeURIComponent(name), rkey: 'test-post'},
    ])
  },
)

it('decodes path parameters once and query parameters independently', () => {
  expect(
    router.matchPath('/profile/alice.test/post/a%252Fb?view=reader&name=other'),
  ).toEqual(['PostThread', {name: 'alice.test', rkey: 'a%2Fb', view: 'reader'}])
})

it('does not match malformed percent encoding', () => {
  expect(router.matchPath('/profile/did%ZZ/post/test')).toEqual([
    'NotFound',
    {},
  ])
})
