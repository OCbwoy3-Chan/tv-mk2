import {View} from 'react-native'
import {Image} from 'expo-image'
import {Plural, useLingui} from '@lingui/react/macro'

import {
  formatCountsMetricNumber,
  isFollowedByMetricHidden,
  shouldShowCountsMetricLabelOnly,
  shouldShowProfileCountsMetric,
} from '#/lib/metrics-display'
import {getShapeRadius} from '#/lib/shapes'
import {useEnableSquareAvatars} from '#/state/preferences/enable-square-avatars'
import {
  maybeModifyImageCdnHost,
  useImageCdnHost,
} from '#/state/preferences/image-cdn-host'
import {
  useFollowedByMetricsDisplay,
  useFollowersMetricsDisplay,
} from '#/state/preferences/metrics-display-preference'
import {atoms as a, useTheme} from '#/alf'
import {AvatarStack} from '#/components/AvatarStack'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'
import {useAtmosphereAppCategories} from './categories'

export function AppIdentity({
  app,
  size = 'lg',
}: {
  app: app.bsky.unspecced.getAtmosphereApps.AppCard
  size?: 'sm' | 'lg'
}) {
  const t = useTheme()
  const avatarShape = useEnableSquareAvatars()
  const imageCdnHost = useImageCdnHost()
  const categories = useAtmosphereAppCategories()
  const category = categories.find(({key}) => key === app.category)?.label
  const {logoSize, titleStyle} = {
    sm: {logoSize: 48, titleStyle: a.text_lg},
    lg: {logoSize: 64, titleStyle: a.text_2xl},
  }[size]
  const logoRadius = {
    borderRadius: getShapeRadius(
      avatarShape,
      a.rounded_lg.borderRadius,
      a.rounded_lg.borderRadius,
    ),
  }

  return (
    <View style={[a.flex_row, a.align_center, a.gap_md]}>
      {app.logo ? (
        <View style={[a.relative, {width: logoSize, height: logoSize}]}>
          <Image
            source={maybeModifyImageCdnHost(app.logo, imageCdnHost)}
            contentFit="cover"
            style={[logoRadius, {width: logoSize, height: logoSize}]}
            accessible={false}
          />
          <MediaInsetBorder style={logoRadius} />
        </View>
      ) : undefined}
      <View style={[a.flex_1, a.gap_2xs]}>
        <Text
          numberOfLines={1}
          style={[a.font_bold, a.leading_snug, titleStyle]}>
          {app.title}
        </Text>
        {category ? (
          <Text
            numberOfLines={1}
            style={[a.text_sm, t.atoms.text_contrast_medium]}>
            {category}
          </Text>
        ) : undefined}
      </View>
    </View>
  )
}

export function AppFollowers({
  profile,
  size = 'md',
  color,
  borderColor,
}: {
  profile?: app.bsky.actor.defs.ProfileViewDetailed
  size?: 'sm' | 'md'
  /** The count's color, e.g. on a colored card. */
  color?: string
  /** Rings each face, e.g. in a colored card's color. */
  borderColor?: string
}) {
  const t = useTheme()
  const {i18n} = useLingui()
  const display = useFollowersMetricsDisplay()
  const followedBy = useFollowedByMetricsDisplay()
  const followers = isFollowedByMetricHidden(followedBy)
    ? []
    : (profile?.viewer?.knownFollowers?.followers ?? [])
  const count = profile?.followersCount
  const showCount =
    count != null && shouldShowProfileCountsMetric(display, count)
  if (!showCount && !followers.length) return null
  const formattedCount =
    showCount && formatCountsMetricNumber(i18n, display, count)

  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      {followers.length > 0 ? (
        <AvatarStack
          profiles={followers.slice(0, 3)}
          size={18}
          backgroundColor={borderColor}
        />
      ) : undefined}
      {showCount ? (
        <Text
          numberOfLines={1}
          style={[
            a.flex_shrink,
            size === 'sm' ? a.text_xs : a.text_sm,
            a.leading_snug,
            t.atoms.text_contrast_medium,
            color && {color},
          ]}>
          {shouldShowCountsMetricLabelOnly(display, count) ? (
            <Plural
              value={count}
              one="follower on Bluesky"
              other="followers on Bluesky"
            />
          ) : (
            <Plural
              value={count}
              one={`${formattedCount} follower on Bluesky`}
              other={`${formattedCount} followers on Bluesky`}
            />
          )}
        </Text>
      ) : undefined}
    </View>
  )
}
