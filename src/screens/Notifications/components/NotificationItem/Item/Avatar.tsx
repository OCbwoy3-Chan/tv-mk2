import {View} from 'react-native'
import {moderateProfile} from '@bsky/sdk/moderation'

import {getShapeStyle} from '#/lib/shapes'
import {useEnableSquareAvatars} from '#/state/preferences/enable-square-avatars'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {PreviewableUserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme, web} from '#/alf'
import {BellRinging_Filled_Corner0_Rounded as BellRingingIcon} from '#/components/icons/BellRinging'
import {sizes} from '#/components/icons/common'
import {Contacts_Filled_Corner2_Rounded as ContactsIcon} from '#/components/icons/Contacts'
import {Heart2_Filled_Stroke2_Corner0_Rounded as HeartIcon} from '#/components/icons/Heart2'
import {LikeRepost_Stroke2_Corner2_Rounded as LikeRepostIcon} from '#/components/icons/LikeRepost'
import {PersonPlus_Filled_Corner2_Rounded as PersonPlusIcon} from '#/components/icons/Person'
import {
  Repost_Stroke2_Corner3_Rounded as RepostIcon,
  RepostRepost_Stroke2_Corner2_Rounded as RepostRepostIcon,
} from '#/components/icons/Repost'
import {StarterPack_Stroke2_Corner0_Rounded as StarterPackIcon} from '#/components/icons/StarterPack'
import {VerifiedCheck} from '#/components/icons/VerifiedCheck'
import * as Skele from '#/components/Skeleton'
import type * as bsky from '#/types/bsky'
import {PREVIEW_AVATAR_SIZE} from './avatarRow'
import {Timestamp} from './text'

/**
 * The icon that a row has in its left column instead of an avatar, saying
 * what happened.
 */
export type Glyph =
  | 'like'
  | 'repost'
  | 'likeViaRepost'
  | 'repostViaRepost'
  | 'follow'
  | 'activity'
  | 'verified'
  | 'unverified'
  | 'starterPack'
  | 'contact'

/**
 * The size of `Item.Avatar`'s avatar, for anything that stands in for it.
 */
export const AVATAR_SIZE = 42

/**
 * The left column's styles: as wide as an avatar, with everything centred
 * so that timestamps line up from row to row. It's lifted over the row's
 * content on web, where every View is a stacking context, as the content
 * would otherwise paint over the timestamp's hover tooltip.
 */
const COLUMN = [
  a.align_center,
  a.gap_xs,
  {width: AVATAR_SIZE},
  web({zIndex: 1}),
]

/**
 * The author's avatar, for rows about one person's post, with the time
 * under it.
 */
export function Avatar({
  profile,
  date,
}: {
  profile: bsky.profile.AnyProfileView
  /** When the notification happened, shown under the avatar. */
  date?: string
}) {
  const moderationOpts = useModerationOpts()
  const moderation = moderationOpts
    ? moderateProfile(profile, moderationOpts)
    : undefined

  return (
    <View style={COLUMN}>
      <PreviewableUserAvatar
        size={AVATAR_SIZE}
        profile={profile}
        moderation={moderation?.ui('avatar')}
        type={profile.associated?.labeler ? 'labeler' : 'user'}
        // It would overlap the timestamp. The red ring still says they're live
        hideLiveBadge
      />
      {date && <Timestamp date={date} />}
    </View>
  )
}

/**
 * The size of an `Icon`, the `xl` icon size its glyphs are drawn at.
 */
const ICON_SIZE = sizes.xl

/**
 * Where an `Icon` sits: in the avatar's column, pulled up so that it's
 * centred on the smaller avatars of the `Item.AvatarRow` beside it.
 */
const ICON_SLOT = [COLUMN, {marginTop: (PREVIEW_AVATAR_SIZE - ICON_SIZE) / 2}]

/**
 * The left column of a row about what someone did, as in v1: a large icon
 * saying what happened, where the avatar would be, with the time under it.
 * The people are in the row's `Item.AvatarRow` instead.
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
    case 'verified':
      return <VerifiedCheck size="xl" fill={t.palette.primary_500} />
    case 'unverified':
      return <VerifiedCheck size="xl" fill={t.palette.contrast_500} />
    case 'starterPack':
      return <StarterPackIcon size="xl" fill={t.palette.primary_500} />
    case 'contact':
      return <ContactsIcon size="xl" fill={t.palette.primary_500} />
  }
}

/**
 * Stands in for an `Avatar` while the row loads.
 */
export function AvatarSkeleton({
  withTimestamp = false,
}: {
  withTimestamp?: boolean
}) {
  const avatarShape = useEnableSquareAvatars()

  return (
    <View style={COLUMN}>
      <Skele.Circle
        size={AVATAR_SIZE}
        style={getShapeStyle(avatarShape, a.rounded_sm, a.rounded_full)}
      />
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
