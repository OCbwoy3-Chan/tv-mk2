import {type ThreadItem} from '#/state/queries/usePostThread/types'
import {buildReplyBranches} from '../replyBranches'

function post(
  uri: string,
  depth: number,
  indent: number,
  straightReply = false,
) {
  return {
    type: 'threadPost',
    key: uri,
    uri,
    depth,
    ui: {indent, straightReply},
  } as ThreadItem
}
const items = [
  post('a', 1, 1),
  post('b', 2, 1, true),
  post('c', 3, 2),
  post('d', 4, 2, true),
  {type: 'readMore', key: 'more-d', depth: 4} as ThreadItem,
  post('e', 3, 2),
  {type: 'readMore', key: 'more-b', depth: 2} as ThreadItem,
  post('f', 1, 1),
]

it('uses the fork owner, not the first post in its column', () => {
  const {branches} = buildReplyBranches(items, new Set())
  expect(branches.get('d')?.straightParent?.uri).toBe('c')
  expect(branches.get('d')?.outer?.uri).toBe('b')
  expect(branches.get('more-b')?.uri).toBe('b')
})

it('folds descendants and their continuations without hiding sibling branches', () => {
  const collapsed = new Set(['b', 'c'])
  const visible = () =>
    buildReplyBranches(items, collapsed).visible.map(item => item.key)
  expect(visible()).toEqual(['a', 'b', 'f'])
  collapsed.delete('b')
  expect(visible()).toEqual(['a', 'b', 'c', 'e', 'more-b', 'f'])
  collapsed.clear()
  expect(visible()).toEqual(items.map(item => item.key))
})
