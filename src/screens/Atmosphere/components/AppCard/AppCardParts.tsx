import {View} from 'react-native'
import {Image} from 'expo-image'
import {Plural, useLingui} from '@lingui/react/macro'

import {
  formatCountsMetricNumber,
  isFollowedByMetricHidden,
  shouldShowCountsMetricLabelOnly,
  shouldShowProfileCountsMetric,
} from '#/lib/metrics-display'
import {getShapeRadius, getShapeStyle} from '#/lib/shapes'
import {toNiceDomain} from '#/lib/strings/url-helpers'
import {useEnableSquareAvatars} from '#/state/preferences/enable-square-avatars'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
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
import {ChainLink_Stroke2_Corner0_Rounded as ChainLinkIcon} from '#/components/icons/ChainLink'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'
import {useAtmosphereAppCategories} from './appCategories'

export function AppIdentity({
  app,
  size = 'lg',
}: {
  app: app.bsky.unspecced.getAtmosphereApps.AppCard
  size?: 'sm' | 'lg'
}) {
  const t = useTheme()
  const shape = useEnableSquareButtons()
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
        <View style={[a.flex_row, a.align_center, a.gap_sm]}>
          <Text
            emoji
            numberOfLines={1}
            style={[a.flex_shrink, a.font_bold, a.leading_snug, titleStyle]}>
            {app.title}
          </Text>
          {category ? (
            <View
              style={[
                a.flex_shrink_0,
                a.px_sm,
                a.py_2xs,
                getShapeStyle(shape, a.rounded_xs, a.rounded_full),
                t.atoms.bg_contrast_200,
                {backgroundColor: t.palette.primary_100},
              ]}>
              <Text
                numberOfLines={1}
                style={[
                  a.text_xs,
                  a.font_medium,
                  {color: t.palette.primary_700},
                ]}>
                {category}
              </Text>
            </View>
          ) : undefined}
        </View>
        {app.url ? (
          <View style={[a.flex_row, a.align_center, a.gap_xs]}>
            <ChainLinkIcon
              size="xs"
              fill={t.atoms.text_contrast_medium.color}
            />
            <Text
              emoji
              numberOfLines={1}
              style={[a.flex_1, a.text_sm, t.atoms.text_contrast_medium]}>
              {toNiceDomain(app.url)}
            </Text>
          </View>
        ) : undefined}
      </View>
    </View>
  )
}

export function AppFollowers({
  profile,
}: {
  profile?: app.bsky.actor.defs.ProfileViewDetailed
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
        <AvatarStack profiles={followers.slice(0, 3)} size={18} />
      ) : undefined}
      {showCount ? (
        <Text
          numberOfLines={1}
          style={[
            a.flex_shrink,
            a.text_xs,
            a.leading_snug,
            t.atoms.text_contrast_medium,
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
