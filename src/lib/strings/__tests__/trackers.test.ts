import {describe, expect, it} from '@jest/globals'

import {
  untrackedInsertion,
  untrackedText,
  untrackedUrl,
} from '#/lib/strings/trackers'

describe('untrackedUrl', () => {
  it('drops tracking params and keeps the rest', () => {
    expect(
      untrackedUrl('https://youtu.be/abc?si=xyz&t=42&utm_source=share'),
    ).toBe('https://youtu.be/abc?t=42')
    expect(untrackedUrl('https://example.com/a?fbclid=1#top')).toBe(
      'https://example.com/a#top',
    )
  })

  it('only drops site-specific params on that site', () => {
    expect(untrackedUrl('https://example.com/?si=1&s=2')).toBe(
      'https://example.com/?si=1&s=2',
    )
    expect(untrackedUrl('https://x.com/a/status/1?s=20&t=abc')).toBe(
      'https://x.com/a/status/1',
    )
  })

  it('leaves untracked links and non-URLs alone', () => {
    expect(untrackedUrl('https://tangled.org/juliet.paris/parfait')).toBe(
      'https://tangled.org/juliet.paris/parfait',
    )
    expect(untrackedUrl('not a url')).toBe('not a url')
  })
})

describe('untrackedText', () => {
  it('cleans each link and keeps trailing punctuation', () => {
    expect(
      untrackedText(
        'see https://open.spotify.com/track/1?si=abc. and (https://a.com/?utm_medium=x)',
      ),
    ).toBe('see https://open.spotify.com/track/1. and (https://a.com/)')
  })

  it('keeps a closing bracket the link opened', () => {
    expect(
      untrackedText(
        '(see https://en.wikipedia.org/wiki/Foo_(bar)?utm_source=x)',
      ),
    ).toBe('(see https://en.wikipedia.org/wiki/Foo_(bar))')
  })
})

describe('untrackedInsertion', () => {
  it('cleans only the pasted text', () => {
    const before = 'typed https://a.com/?utm_source=x and '
    expect(
      untrackedInsertion(before, `${before}https://youtu.be/v?si=1 here`),
    ).toBe(`${before}https://youtu.be/v here`)
  })
})
