import {View} from 'react-native'
import {moderateProfile} from '@bsky/sdk/moderation'

import {getShapeRadius, getShapeStyle} from '#/lib/shapes'
import {useEnableSquareAvatars} from '#/state/preferences/enable-square-avatars'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {PreviewableUserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme, web} from '#/alf'
import {BellRinging_Filled_Corner0_Rounded as BellRingingIcon} from '#/components/icons/BellRinging'
import {type Props as SVGIconProps, sizes} from '#/components/icons/common'
import {Heart2_Filled_Stroke2_Corner0_Rounded as HeartIcon} from '#/components/icons/Heart2'
import {LikeRepost_Stroke2_Corner2_Rounded as LikeRepostIcon} from '#/components/icons/LikeRepost'
import {PersonPlus_Filled_Corner2_Rounded as PersonPlusIcon} from '#/components/icons/Person'
import {
  Repost_Stroke2_Corner3_Rounded as RepostIcon,
  RepostRepost_Stroke2_Corner2_Rounded as RepostRepostIcon,
} from '#/components/icons/Repost'
import * as Skele from '#/components/Skeleton'
import {
  accentForeground,
  contrastForeground,
} from '#/features/themes/accentForeground'
import type * as bsky from '#/types/bsky'
import {PREVIEW_AVATAR_SIZE} from './avatarRow'
import {useItemBackgroundColor} from './Root'
import {Timestamp} from './text'

/**
 * The colour family of a notification's icon badge.
 */
export type BadgeTone = 'follow' | 'conversation' | 'activity' | 'neutral'

/**
 * The v1-style icon that a groupable row has in its left column instead of an
 * avatar.
 */
export type Glyph =
  | 'like'
  | 'repost'
  | 'likeViaRepost'
  | 'repostViaRepost'
  | 'follow'
  | 'activity'

/**
 * The size of `Item.Avatar`'s avatar, for anything that stands in for it.
 */
export const AVATAR_SIZE = 42
const BADGE_SIZE = 20
/**
 * The width of the ring around the badge, in the row's background colour,
 * which sets it apart from the avatar.
 */
const BADGE_RING = 2

/**
 * The space the avatar sits in, with room below for the badge to overlap its
 * bottom-end corner. It's only as wide as the avatar: the badge hangs out of
 * its end side into the gap rather than pushing the text along.
 */
const SLOT_SIZE = {
  width: AVATAR_SIZE,
  height: AVATAR_SIZE + 4 + BADGE_RING,
}

/**
 * Where the badge's ring sits in the slot. The badge itself sticks out 2px
 * past the avatar's end edge.
 */
const BADGE_POSITION = {
  end: -(2 + BADGE_RING),
  bottom: 0,
}

/**
 * The primary actor's avatar, with an icon badge overlapping its bottom-end
 * corner that says what kind of notification this is. Omit `icon` for an
 * unbadged avatar. Rows that can be about a group of people, e.g. likes, have
 * an `Icon` instead.
 */
export function Avatar({
  profile,
  icon: Icon,
  tone = 'follow',
  date,
}: {
  profile: bsky.profile.AnyProfileView
  icon?: React.ComponentType<SVGIconProps>
  tone?: BadgeTone
  /** When the notification happened, shown under the avatar. */
  date?: string
}) {
  const t = useTheme()
  const shape = useEnableSquareButtons()
  const badgeRadius = getShapeRadius(shape, 4, BADGE_SIZE / 2)
  const ringColor = useItemBackgroundColor()
  const moderationOpts = useModerationOpts()
  const moderation = moderationOpts
    ? moderateProfile(profile, moderationOpts)
    : undefined

  const badgeColor = {
    follow: t.palette.primary_500,
    conversation: t.palette.primary_700,
    activity: t.palette.yellow,
    neutral: t.palette.contrast_500,
  }[tone]

  return (
    /*
     * Every View on web is a stacking context, so without the lift the row's
     * content paints over the timestamp's hover tooltip
     */
    <View style={[a.align_center, {width: AVATAR_SIZE}, web({zIndex: 1})]}>
      <View
        style={[
          SLOT_SIZE,
          // Without a badge, the avatar sits vertically centred in its slot
          !Icon && a.justify_center,
        ]}>
        <PreviewableUserAvatar
          size={AVATAR_SIZE}
          profile={profile}
          moderation={moderation?.ui('avatar')}
          type={profile.associated?.labeler ? 'labeler' : 'user'}
          // It would cover the badge. The red ring still says they're live
          hideLiveBadge
        />
        {Icon && (
          /*
           * The ring is a padded circle behind the badge rather than a border
           * on it. A view's background is drawn under its border too, so it
           * would show through the anti-aliased edge of the ring.
           */
          <View
            style={[
              a.absolute,
              {borderRadius: badgeRadius === 0 ? 0 : badgeRadius + BADGE_RING},
              BADGE_POSITION,
              {padding: BADGE_RING, backgroundColor: ringColor},
            ]}>
            <View
              style={[
                {borderRadius: badgeRadius},
                a.align_center,
                a.justify_center,
                {
                  width: BADGE_SIZE,
                  height: BADGE_SIZE,
                  backgroundColor: badgeColor,
                },
              ]}>
              <Icon
                size="xs"
                fill={
                  tone === 'follow'
                    ? accentForeground(t, badgeColor)
                    : contrastForeground(badgeColor)
                }
              />
            </View>
          </View>
        )}
      </View>
      {date && <Timestamp date={date} />}
    </View>
  )
}

/**
 * For `Item.Content` in rows that are a single short line: centres it on the
 * avatar, rather than on the avatar and the timestamp under it.
 */
export const CENTERED_ON_AVATAR = [a.justify_center, {minHeight: AVATAR_SIZE}]

/**
 * The size of an `Icon`, the `xl` icon size its glyphs are drawn at.
 */
const ICON_SIZE = sizes.xl

/**
 * Where an `Icon` sits: centred in the avatar's column, so that its timestamp
 * lines up with those under avatars, and pulled up so that it's centred on
 * the smaller avatars of the `Item.AvatarRow` beside it.
 */
const ICON_SLOT = [
  a.align_center,
  a.gap_xs,
  // Lifted over the row's content, as in `Avatar`, for the timestamp's tooltip
  web({zIndex: 1}),
  {width: AVATAR_SIZE, marginTop: (PREVIEW_AVATAR_SIZE - ICON_SIZE) / 2},
]

/**
 * The left column of a row that can be about a group of people, e.g. a like,
 * as in v1: an icon saying what happened, where the avatar would be. The
 * people are in the row's `Item.AvatarRow` instead.
 */
export function Icon({glyph, date}: {glyph: Glyph; date?: string}) {
  return (
    <View style={ICON_SLOT}>
      <GlyphIcon glyph={glyph} />
      {date && <Timestamp date={date} />}
    </View>
  )
}

function GlyphIcon({glyph}: {glyph: Glyph}) {
  const t = useTheme()

  switch (glyph) {
    case 'like':
      return <HeartIcon size="xl" fill={t.palette.pink} />
    case 'repost':
      return <RepostIcon size="xl" fill={t.palette.positive_500} />
    case 'likeViaRepost':
      return <LikeRepostIcon size="xl" fill={t.palette.pink} />
    case 'repostViaRepost':
      return <RepostRepostIcon size="xl" fill={t.palette.positive_500} />
    case 'follow':
      return <PersonPlusIcon size="xl" fill={t.palette.primary_500} />
    case 'activity':
      return <BellRingingIcon size="xl" fill={t.palette.yellow} />
  }
}

/**
 * Stands in for a badged `Avatar` while the row loads, in the same slot, with
 * a faint circle where the badge goes.
 */
export function AvatarSkeleton({
  withTimestamp = false,
}: {
  withTimestamp?: boolean
}) {
  const shape = useEnableSquareButtons()
  const avatarShape = useEnableSquareAvatars()
  const badgeRadius = getShapeRadius(shape, 4, BADGE_SIZE / 2)
  const ringColor = useItemBackgroundColor()

  return (
    <View style={[a.align_center, {width: AVATAR_SIZE}]}>
      <View style={SLOT_SIZE}>
        <Skele.Circle
          size={AVATAR_SIZE}
          style={getShapeStyle(avatarShape, a.rounded_sm, a.rounded_full)}
        />
        <View
          style={[
            a.absolute,
            {borderRadius: badgeRadius === 0 ? 0 : badgeRadius + BADGE_RING},
            BADGE_POSITION,
            {padding: BADGE_RING, backgroundColor: ringColor},
          ]}>
          <Skele.Circle
            blend
            size={BADGE_SIZE}
            style={{borderRadius: badgeRadius}}
          />
        </View>
      </View>
      {withTimestamp && <TimestampSkeleton />}
    </View>
  )
}

/**
 * Stands in for an `Icon` while the row loads.
 */
export function IconSkeleton({
  withTimestamp = false,
}: {
  withTimestamp?: boolean
}) {
  return (
    <View style={ICON_SLOT}>
      <Skele.Circle size={ICON_SIZE} />
      {withTimestamp && <TimestampSkeleton />}
    </View>
  )
}

/**
 * Stands in for `Item.Timestamp`, e.g. "7m".
 */
function TimestampSkeleton() {
  return <Skele.Text blend style={[a.text_sm, {width: 20}]} />
}
