import {type Messages, setupI18n} from '@lingui/core'

import {applyPostReplacements} from '#/locale/linguiHook'

jest.mock('#/state/persisted', () => ({
  get: () => ({enabled: true, postName: 'skeet', postsName: 'skeets'}),
}))

it('renames the Trending noun without renaming its count placeholders', () => {
  const messages: Messages = {
    trending: [
      ['formattedPostCount'],
      ' ',
      ['postCount', 'plural', {one: ['post'], other: ['posts']}],
    ],
  }
  const i18n = setupI18n({
    locale: 'en',
    messages: {en: applyPostReplacements(messages, 'en')},
  })
  expect(
    i18n._('trending', {formattedPostCount: '1.2K', postCount: 1200}),
  ).toBe('1.2K skeets')
  expect(i18n._('trending', {formattedPostCount: '1', postCount: 1})).toBe(
    '1 skeet',
  )
})
