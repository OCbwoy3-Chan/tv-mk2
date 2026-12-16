import {useWindowDimensions, View} from 'react-native'
import {type ModerationOpts} from '@bsky/sdk/moderation'
import {useLingui} from '@lingui/react/macro'

import {HITSLOP_10} from '#/lib/constants'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {atoms as a, useBreakpoints, useTheme} from '#/alf'
import {Button, ButtonIcon} from '#/components/Button'
import {CircleGrid_Stroke2_Corner0_Rounded as GridIcon} from '#/components/icons/CircleGrid'
import {CENTER_COLUMN_WIDTH} from '#/components/Layout/const'
import * as ProfileCard from '#/components/ProfileCard'
import {ProfileHoverCard} from '#/components/ProfileHoverCard'
import {device, useStorage} from '#/storage'
import type * as bsky from '#/types/bsky'

const STORAGE_KEY: ['profileListGrid'] = ['profileListGrid']

/** About how wide each column of the grid is. */
const CELL_WIDTH = 96
const AVATAR_SIZE = 64

/**
 * Whether lists of accounts, such as who liked or reposted a post, show as a
 * grid of avatars rather than rows. Remembered on this device.
 */
export function useProfileGridEnabled() {
  const [enabled = false, setEnabled] = useStorage(device, STORAGE_KEY)
  return [enabled, setEnabled] as const
}

/**
 * Header button that switches lists of accounts between rows and a grid.
 */
export function ProfileGridToggle() {
  const {t: l} = useLingui()
  const enableSquareButtons = useEnableSquareButtons()
  const [enabled, setEnabled] = useProfileGridEnabled()

  return (
    <Button
      testID="profileGridToggle"
      label={enabled ? l`Show as list` : l`Show as grid`}
      size="small"
      variant="ghost"
      color={enabled ? 'primary' : 'secondary'}
      shape={enableSquareButtons ? 'square' : 'round'}
      hitSlop={HITSLOP_10}
      onPress={() => setEnabled(!enabled)}>
      <ButtonIcon icon={GridIcon} size="md" />
    </Button>
  )
}

/** How many accounts fit in a row of the grid. */
export function useProfileGridColumns() {
  const {width} = useWindowWidth()
  return Math.max(3, Math.floor(width / CELL_WIDTH))
}

function useWindowWidth() {
  const {gtMobile} = useBreakpoints()
  const {width} = useWindowDimensions()
  return {width: gtMobile ? Math.min(width, CENTER_COLUMN_WIDTH) : width}
}

/** Splits items into rows of `columns`, for rendering a grid in a list. */
export function toGridRows<T>(items: T[], columns: number): T[][] {
  const rows: T[][] = []
  for (let i = 0; i < items.length; i += columns) {
    rows.push(items.slice(i, i + columns))
  }
  return rows
}

/**
 * A row of the grid: each account's avatar with its name and handle below.
 * Short rows keep their cells the same width as full ones.
 */
export function ProfileGridRow({
  profiles,
  columns,
  moderationOpts,
  isFirst = false,
}: {
  profiles: bsky.profile.AnyProfileView[]
  columns: number
  moderationOpts: ModerationOpts
  isFirst?: boolean
}) {
  return (
    <View
      style={[
        a.flex_row,
        a.px_sm,
        a.pt_2xs,
        // The first row's cells sit as far below the header as from the sides
        isFirst && {paddingTop: a.px_sm.paddingLeft},
      ]}>
      {profiles.map(profile => (
        <View key={profile.did} style={{width: `${100 / columns}%`}}>
          <ProfileGridCell profile={profile} moderationOpts={moderationOpts} />
        </View>
      ))}
    </View>
  )
}

function ProfileGridCell({
  profile,
  moderationOpts,
}: {
  profile: bsky.profile.AnyProfileView
  moderationOpts: ModerationOpts
}) {
  const t = useTheme()

  return (
    <ProfileHoverCard did={profile.did} style={[a.w_full]}>
      <ProfileCard.Link profile={profile} style={[a.w_full]}>
        {({hovered, pressed}) => (
          <View
            style={[
              a.w_full,
              a.align_center,
              a.gap_xs,
              a.px_xs,
              a.py_md,
              a.rounded_md,
              (hovered || pressed) && t.atoms.bg_contrast_25,
            ]}>
            <ProfileCard.Avatar
              profile={profile}
              moderationOpts={moderationOpts}
              size={AVATAR_SIZE}
              disabledPreview
            />
            <View style={[a.w_full, a.align_center]}>
              <ProfileCard.Name
                profile={profile}
                moderationOpts={moderationOpts}
                style={[
                  a.w_full,
                  a.justify_center,
                  // Keeps rows lined up when moderation hides a name
                  {minHeight: a.text_sm.fontSize * a.leading_snug.lineHeight},
                ]}
                textStyle={[a.text_sm, a.self_center, a.text_center]}
              />
              <ProfileCard.Handle
                profile={profile}
                textStyle={[a.w_full, a.text_xs, a.text_center]}
              />
            </View>
          </View>
        )}
      </ProfileCard.Link>
    </ProfileHoverCard>
  )
}

/**
 * Props for a `List` of accounts that shows as rows of `renderItem`, or as a
 * grid of avatars when the grid is on. In the grid, each list item is a row
 * of accounts. Pass `listKey` as the list's `key`, so it remounts when the
 * layout changes, and `footerStyle` to its `ListFooter`.
 */
export function useProfileGridList<T>({
  items,
  getProfile,
  renderItem,
  keyExtractor,
  onItemSeen,
}: {
  items: T[]
  getProfile: (item: T) => bsky.profile.AnyProfileView
  renderItem: (info: {item: T; index: number}) => React.ReactNode
  keyExtractor: (item: T) => string
  onItemSeen?: (item: T) => void
}) {
  const moderationOpts = useModerationOpts()
  const [enabled] = useProfileGridEnabled()
  const columns = useProfileGridColumns()
  const grid = enabled && moderationOpts ? {columns, moderationOpts} : null

  return {
    listKey: grid ? `grid-${grid.columns}` : 'list',
    /**
     * For the list's `ListFooter`: the grid has no dividers, so the footer
     * drops its own.
     */
    footerStyle: grid ? {borderTopWidth: 0} : undefined,
    listProps: {
      data: (grid ? toGridRows(items, grid.columns) : items) as (T | T[])[],
      renderItem: ({item, index}: {item: T | T[]; index: number}) =>
        Array.isArray(item)
          ? grid && (
              <ProfileGridRow
                isFirst={index === 0}
                profiles={item.map(getProfile)}
                columns={grid.columns}
                moderationOpts={grid.moderationOpts}
              />
            )
          : renderItem({item, index}),
      keyExtractor: (item: T | T[]) =>
        Array.isArray(item)
          ? `row-${keyExtractor(item[0])}`
          : keyExtractor(item),
      onItemSeen: onItemSeen
        ? (item: T | T[]) => {
            if (Array.isArray(item)) item.forEach(onItemSeen)
            else onItemSeen(item)
          }
        : undefined,
    },
  }
}
