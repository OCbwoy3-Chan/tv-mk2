import {createContext, useContext, useSyncExternalStore} from 'react'
import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {type ThreadItem} from '#/state/queries/usePostThread/types'
import {
  OUTER_SPACE,
  TREE_AVI_WIDTH,
  TREE_INDENT,
} from '#/screens/PostThread/const'
import {type ReplyBranch} from '#/screens/PostThread/replyBranches'
import {atoms as a, useTheme} from '#/alf'
import {Button} from '#/components/Button'
import {
  ChevronBottom_Stroke2_Corner0_Rounded as ChevronDown,
  ChevronTop_Stroke2_Corner0_Rounded as ChevronUp,
} from '#/components/icons/Chevron'
import {Pressable} from '#/components/Pressable'
import {IS_WEB} from '#/env'

/** Straight replies share a column, but their two stems belong to different posts. */
type Segment = number | 'above' | 'below'
const ActiveSegment = createContext<Segment | undefined>(undefined)

/** Only rows containing the highlighted branch need to render again. */
export function createBranchHighlight() {
  let active: string | undefined
  const listeners = new Set<() => void>()
  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set(uri: string | undefined) {
      if (active === uri) return
      active = uri
      listeners.forEach(listener => listener())
    },
    segment(branch?: ReplyBranch): Segment | undefined {
      if (!active || !branch) return
      if (branch.uri === active) return 'below'
      if (branch.straightParent?.uri === active) return 'above'
      for (let rail = branch.outer; rail; rail = rail.outer) {
        if (rail.uri === active) return rail.indent
      }
    },
  }
}

export function useReplyLineStyle() {
  const active = useContext(ActiveSegment)
  const t = useTheme()
  return (segment: Segment) =>
    active === segment
      ? {borderColor: t.palette.primary_500}
      : t.atoms.border_contrast_low
}

/** Keep line targets beside the post link, not nested inside it. */
export function ReplyBranchRow({
  item,
  branch,
  highlight,
  collapsed,
  toggle,
  children,
}: {
  item: Extract<ThreadItem, {type: 'threadPost' | 'readMore'}>
  branch: ReplyBranch | undefined
  highlight: ReturnType<typeof createBranchHighlight>
  collapsed: boolean
  toggle: (uri: string) => void
  children: React.ReactNode
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const active = useSyncExternalStore(highlight.subscribe, () =>
    highlight.segment(branch),
  )
  if (!branch) return children
  const skipped =
    item.type === 'threadPost'
      ? item.ui.skippedIndentIndices
      : item.skippedIndentIndices
  const rails = []
  const headerTop = OUTER_SPACE / 2
  const headerHeight = headerTop + TREE_AVI_WIDTH

  // The stem under the parent is the keyboard target. Further segments
  // of that same line are pointer targets, not additional tab stops.
  function line(owner: ReplyBranch, top = 0, height?: number) {
    const primary = owner === branch
    const single =
      primary && item.type === 'threadPost' && !item.ui.showChildReplyLine
    const activate = () => highlight.set(owner.uri)
    const clear = () => highlight.set(undefined)
    return (
      <Pressable
        key={owner.uri}
        role="button"
        accessibilityLabel={single ? l`Collapse post` : l`Collapse replies`}
        accessibilityHint=""
        testID="threadReplyLine"
        accessible={primary}
        aria-hidden={!primary}
        tabIndex={primary ? 0 : -1}
        onHoverIn={activate}
        onHoverOut={clear}
        onFocus={activate}
        onBlur={clear}
        onPressIn={activate}
        onPressOut={IS_WEB ? undefined : clear}
        onPress={() => {
          clear()
          toggle(owner.uri)
        }}
        style={[
          a.absolute,
          a.align_center,
          {
            left: (owner.indent - 0.5) * TREE_INDENT,
            width: TREE_INDENT,
            top,
            height,
            bottom: height === undefined ? 0 : undefined,
          },
        ]}>
        {single && active === 'below' && (
          <View pointerEvents="none" style={a.mt_xs}>
            <ChevronUp size="sm" fill={t.palette.primary_500} />
          </View>
        )}
      </Pressable>
    )
  }

  for (let rail = branch.outer; rail; rail = rail.outer) {
    if (!skipped.has(rail.indent - 1)) {
      rails.push(line(rail))
    } else if (
      item.type === 'threadPost' &&
      !branch.straightParent &&
      rail === branch.outer
    ) {
      // The last elbow ends at the avatar, not at the bottom of the row.
      rails.push(line(rail, 0, headerHeight))
    }
  }

  return (
    <View>
      <ActiveSegment value={active}>{children}</ActiveSegment>
      {item.type === 'threadPost' &&
        branch.straightParent &&
        line(branch.straightParent, 0, headerTop)}
      {item.type === 'readMore'
        ? line(branch)
        : !collapsed &&
          !item.isBlurred &&
          line(
            branch,
            headerHeight +
              (item.depth === 1 && !item.ui.showParentReplyLine
                ? OUTER_SPACE / 6 + 1
                : 0),
          )}
      {collapsed && (
        <Button
          label={
            item.type === 'threadPost' && !item.ui.showChildReplyLine
              ? l`Show post`
              : l`Show post and replies`
          }
          testID="showThreadReplies"
          {...{
            dataSet: {
              keyboardNavigationItem: 'true',
              keyboardNavigationClickable: 'true',
            },
          }}
          onPress={() => toggle(branch.uri)}
          style={[a.absolute, a.right_0, a.top_0, a.bottom_0, a.px_lg]}>
          {({interacting}) => (
            <ChevronDown
              size="sm"
              style={interacting ? t.atoms.text : t.atoms.text_contrast_medium}
            />
          )}
        </Button>
      )}
      {rails}
    </View>
  )
}
