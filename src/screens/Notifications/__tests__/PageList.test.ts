import {createElement} from 'react'
import {describe, expect, it, jest} from '@jest/globals'
import {fireEvent, render} from '@testing-library/react-native'

import {type NotificationView} from '#/state/queries/notifications/grouped/types'
import {Root} from '#/screens/Notifications/components/NotificationItem/Item/Root'
import {
  buildRows,
  followsSameAuthor,
  getPlaceholderRow,
} from '#/screens/Notifications/components/PageList'

// The placeholder helper doesn't need the native runtime or analytics setup.
jest.mock('#/lib/hooks/useBottomBarOffset', () => ({}))
jest.mock('#/state/queries/notifications/grouped', () => ({}))
jest.mock('#/state/queries/notifications/unread', () => ({}))
jest.mock('#/view/com/util/List', () => ({}))
jest.mock('#/screens/Notifications/components/NotificationItem', () => ({}))
jest.mock('#/screens/Notifications/components/PagerView', () => ({}))
jest.mock('#/screens/Notifications/components/RefreshPill', () => ({}))
jest.mock('#/components/Link', () => ({
  useLink: () => ({onPress: mockFollowLink}),
}))
jest.mock('#/analytics', () => ({}))

describe('getPlaceholderRow', () => {
  it('shows the skeleton before the first load', () => {
    expect(getPlaceholderRow({isError: false, isEmpty: false}).type).toBe(
      'loading',
    )
  })

  it('keeps the skeleton while more pages are on the way', () => {
    // isEmpty is false whenever hasNextPage is true, see PageList
    expect(getPlaceholderRow({isError: false, isEmpty: false}).type).toBe(
      'loading',
    )
  })

  it('shows the empty message once the feed is settled and empty', () => {
    expect(getPlaceholderRow({isError: false, isEmpty: true}).type).toBe(
      'empty',
    )
  })

  it('shows the error over everything else', () => {
    expect(getPlaceholderRow({isError: true, isEmpty: false}).type).toBe(
      'error',
    )
    expect(getPlaceholderRow({isError: true, isEmpty: true}).type).toBe('error')
  })
})

describe('buildRows', () => {
  const today = new Date().toISOString()
  const lastYear = new Date(
    Date.now() - 365 * 24 * 60 * 60 * 1000,
  ).toISOString()

  // Only the fields `buildRows` reads
  function notification(id: string, indexedAt: string, isRead = true) {
    return {id, type: 'like', indexedAt, isRead} as unknown as NotificationView
  }

  it('quiets consecutive post authors across kinds but not other rows or sections', () => {
    function post(
      type: 'reply' | 'mention' | 'quote',
      did: string,
      indexedAt = today,
    ) {
      return {type, indexedAt, post: {author: {did}}} as NotificationView
    }
    const rows = buildRows(
      [
        post('reply', 'alice'),
        post('quote', 'alice'),
        post('mention', 'alice'),
        post('reply', 'bob'),
        notification('like', today),
        post('reply', 'bob'),
        post('reply', 'bob', lastYear),
      ],
      'all',
    )
    expect(rows.map((_, index) => followsSameAuthor(rows, index))).toEqual([
      false,
      false,
      true,
      true,
      false,
      false,
      false,
      false,
      false,
    ])
  })

  function layout(notifications: NotificationView[]) {
    return buildRows(notifications, 'all').map(row =>
      row.type === 'section' ? row.section : row.key,
    )
  }

  it('splits notifications into today and earlier', () => {
    expect(
      layout([
        notification('a', today),
        notification('b', today),
        notification('c', lastYear),
      ]),
    ).toEqual(['today', 'a', 'b', 'earlier', 'c'])
  })

  it('leaves the headers out when nothing happened today', () => {
    expect(
      layout([notification('a', lastYear), notification('b', lastYear)]),
    ).toEqual(['a', 'b'])
  })

  function dividers(notifications: NotificationView[]) {
    return buildRows(notifications, 'all').map(row =>
      row.type === 'notification' ? row.hasDivider : row.type,
    )
  }

  it('divides notifications from the one above, but not from a header', () => {
    expect(
      dividers([
        notification('a', today),
        notification('b', today),
        notification('c', lastYear),
        notification('d', lastYear),
      ]),
    ).toEqual(['section', false, true, 'section', false, true])
  })

  it('divides every notification but the first without headers', () => {
    expect(
      dividers([notification('a', lastYear), notification('b', lastYear)]),
    ).toEqual([false, true])
  })
})

const mockFollowLink = jest.fn()

it('exposes post notification actions without losing the row navigation callback', () => {
  const beforePress = jest.fn()
  const href = '/profile/did:plc:author/post/abc'
  const postUri = 'at://did:plc:author/app.bsky.feed.post/abc'
  const rootProps: React.ComponentProps<typeof Root> = {
    href,
    postUri,
    isRead: false,
    accessible: false,
    onBeforePress: beforePress,
    testID: 'notification',
    children: null,
  }
  const {getByTestId} = render(createElement(Root, rootProps))
  const row = getByTestId('notification')
  expect(row.props.dataSet).toEqual({
    keyboardNavigationItem: 'true',
    keyboardNavigationPost: postUri,
    keyboardNavigationHref: href,
    keyboardNavigationClickable: 'true',
  })
  fireEvent.press(row, {type: 'press'})
  expect(beforePress).toHaveBeenCalledTimes(1)
  expect(mockFollowLink).toHaveBeenCalledWith({type: 'press'})
})

it('keeps expandable notification row activation separate from opening its link', () => {
  mockFollowLink.mockClear()
  const expand = jest.fn()
  const rootProps: React.ComponentProps<typeof Root> = {
    href: '/profile/did:plc:author',
    isRead: true,
    onPress: expand,
    testID: 'notification-group',
    children: null,
  }
  const {getByTestId} = render(createElement(Root, rootProps))
  const row = getByTestId('notification-group')
  expect(row.props.dataSet).toMatchObject({keyboardNavigationPost: undefined})
  fireEvent.press(row, {type: 'press'})
  expect(expand).toHaveBeenCalledTimes(1)
  expect(mockFollowLink).not.toHaveBeenCalled()
})
