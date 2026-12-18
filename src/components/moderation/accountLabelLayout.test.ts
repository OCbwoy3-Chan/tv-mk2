import {accountLabelLayout} from './accountLabelLayout'

function layout(width: number, labels: [string, number][]) {
  return accountLabelLayout({
    width,
    labels: labels.map(([src, w]) => ({src, width: w})),
    avatarSize: 12,
    countWidth: 20,
    totalWidth: 60,
  })
}

it('fits interleaved labels with one avatar per source and no counter', () => {
  expect(
    layout(143, [
      ['a', 30],
      ['b', 30],
      ['a', 30],
    ]),
  ).toEqual({
    visible: [
      {src: 'a', indices: [0, 2]},
      {src: 'b', indices: [1]},
    ],
    sources: [],
    hiddenCount: 0,
    overlap: 0,
  })
})

it('shows both sources for +2 when one is also visible inline', () => {
  expect(
    layout(110, [
      ['a', 300],
      ['b', 300],
      ['a', 30],
    ]),
  ).toEqual({
    visible: [{src: 'a', indices: [2]}],
    sources: ['a', 'b'],
    hiddenCount: 2,
    overlap: 8,
  })
})

it('repeats the avatar for +1 when the hidden label has the same source', () => {
  expect(
    layout(103, [
      ['a', 30],
      ['a', 300],
    ]),
  ).toEqual({
    visible: [{src: 'a', indices: [0]}],
    sources: ['a'],
    hiddenCount: 1,
    overlap: 5,
  })
})

it('keeps distinct avatars with a total when no names fit', () => {
  expect(
    layout(140, [
      ['a', 300],
      ['a', 300],
      ['b', 300],
      ['c', 300],
      ['d', 300],
    ]),
  ).toEqual({
    visible: [],
    sources: ['a', 'b', 'c', 'd'],
    hiddenCount: 5,
    overlap: 5,
  })
})
