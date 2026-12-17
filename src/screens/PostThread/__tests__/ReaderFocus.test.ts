import {pickFocusedPart} from '../components/ReaderFocus'

const readingLine = 400

describe('pickFocusedPart', () => {
  it('focuses the post under the reading line', () => {
    const ranges = [
      {uri: 'a', top: -500, bottom: 420},
      {uri: 'b', top: 440, bottom: 900},
    ]
    expect(pickFocusedPart(ranges, {readingLine, offset: 600})).toBe('a')
  })

  it('gives short posts that start above the reading line a turn', () => {
    // At the top, a and b sit above the line, and c spans it
    const ranges = [
      {uri: 'a', top: 100, bottom: 150},
      {uri: 'b', top: 170, bottom: 210},
      {uri: 'c', top: 230, bottom: 1200},
    ]
    const at = (offset: number) =>
      pickFocusedPart(
        ranges.map(r => ({
          ...r,
          top: r.top - offset,
          bottom: r.bottom - offset,
        })),
        {readingLine, offset},
      )
    expect([0, 47, 48, 95, 96, 500].map(at)).toEqual([
      'a',
      'a',
      'b',
      'b',
      'c',
      'c',
    ])
  })

  it('gives short posts at the end of the scrolling a turn', () => {
    // At the end, c is still below the line
    const ranges = [
      {uri: 'a', top: -800, bottom: 420},
      {uri: 'b', top: 440, bottom: 480},
    ]
    const at = (offset: number) =>
      pickFocusedPart(
        ranges.map(r => ({
          ...r,
          top: r.top + 1000 - offset,
          bottom: r.bottom + 1000 - offset,
        })),
        {readingLine, offset, maxOffset: 1000},
      )
    expect([900, 952, 953, 1000].map(at)).toEqual(['a', 'a', 'b', 'b'])
  })

  it('shares out scrolling that is too short for every post a turn', () => {
    // Scrolls just 60px, with a and b above the line and c below it at the end
    const ranges = [
      {uri: 'a', top: 120, bottom: 440},
      {uri: 'b', top: 450, bottom: 490},
      {uri: 'c', top: 510, bottom: 550},
    ]
    const at = (offset: number) =>
      pickFocusedPart(
        ranges.map(r => ({
          ...r,
          top: r.top - offset,
          bottom: r.bottom - offset,
        })),
        {readingLine, offset, maxOffset: 60},
      )
    expect([0, 19, 20, 39, 40, 60].map(at)).toEqual([
      'a',
      'a',
      'b',
      'b',
      'c',
      'c',
    ])
  })
})
