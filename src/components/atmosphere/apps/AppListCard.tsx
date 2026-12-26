import {View} from 'react-native'
import {Image} from 'expo-image'
import {useLingui} from '@lingui/react/macro'

import {
  isFollowedByMetricHidden,
  shouldShowFollowedByText,
} from '#/lib/metrics-display'
import {getShapeRadius, getShapeStyle} from '#/lib/shapes'
import {useEnableSquareAvatars} from '#/state/preferences/enable-square-avatars'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {
  maybeModifyImageCdnHost,
  useImageCdnHost,
} from '#/state/preferences/image-cdn-host'
import {useFollowedByMetricsDisplay} from '#/state/preferences/metrics-display-preference'
import {atoms as a, useTheme} from '#/alf'
import {type AppMetric} from '#/components/atmosphere/apps/utils'
import {FacePile} from '#/components/atmosphere/FacePile'
import {useAtmosphereMetricContext} from '#/components/atmosphere/metrics/context'
import {Button} from '#/components/Button'
import {useDialogControl} from '#/components/Dialog'
import {shouldShowKnownFollowers} from '#/components/KnownFollowers'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {type app} from '#/lexicons'
import {AppDialog} from './AppDialog'
import {useAtmosphereAppCategories} from './categories'

const LOGO_SIZE = 52
const RANK_SIZE = 24
/** How far the rank badge hangs off the logo's top-left corner. */
const RANK_OFFSET = -6

/**
 * An app as a row in the apps listing: logo, name and category, a line of
 * description, and the viewer's follows who follow it. The entire row opens
 * the app's detail sheet.
 */
export function AppListCard({
  app,
  metric,
  rank,
}: {
  app: app.bsky.unspecced.getAtmosphereApps.AppCard
  metric: AppMetric
  /** The app's place in a ranked list, shown as a badge on its logo. */
  rank?: number
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const shape = useEnableSquareButtons()
  const avatarShape = useEnableSquareAvatars()
  const imageCdnHost = useImageCdnHost()
  const logoRadius = {
    borderRadius: getShapeRadius(
      avatarShape,
      a.rounded_md.borderRadius,
      a.rounded_md.borderRadius,
    ),
  }
  const ax = useAnalytics()
  const metricContext = useAtmosphereMetricContext()
  const control = useDialogControl()
  const categories = useAtmosphereAppCategories()
  const category = categories.find(({key}) => key === app.category)?.label
  const display = useFollowedByMetricsDisplay()
  const knownFollowers = isFollowedByMetricHidden(display)
    ? undefined
    : app.profile?.viewer?.knownFollowers

  if (!app.title) return null

  return (
    <>
      <Button
        testID="appListCard"
        {...{dataSet: {keyboardNavigationItem: 'true'}}}
        label={l`View details for ${app.title}`}
        accessibilityHint=""
        onPress={() => {
          if (metricContext) {
            ax.metric('atmosphere:appCard:detailsOpened', {
              ...metricContext,
              ...metric,
            })
          }
          control.open()
        }}
        style={[a.w_full]}>
        {({hovered, pressed}) => {
          const bg = hovered || pressed ? t.atoms.bg_contrast_25 : t.atoms.bg
          return (
            <View
              style={[
                a.flex_1,
                a.flex_row,
                a.align_center,
                a.gap_md,
                a.px_lg,
                a.py_sm,
                bg,
              ]}>
              <View>
                <View
                  style={[
                    logoRadius,
                    a.overflow_hidden,
                    t.atoms.bg_contrast_50,
                    {width: LOGO_SIZE, height: LOGO_SIZE},
                  ]}>
                  {app.logo ? (
                    <>
                      <Image
                        source={maybeModifyImageCdnHost(app.logo, imageCdnHost)}
                        contentFit="cover"
                        accessible={false}
                        style={[a.absolute, a.inset_0]}
                      />
                      <MediaInsetBorder style={[logoRadius]} />
                    </>
                  ) : undefined}
                </View>
                {rank !== undefined ? (
                  <View
                    style={[
                      a.absolute,
                      a.align_center,
                      a.justify_center,
                      getShapeStyle(shape, a.rounded_sm, a.rounded_full),
                      {
                        top: RANK_OFFSET,
                        left: RANK_OFFSET,
                        minWidth: RANK_SIZE,
                        height: RANK_SIZE,
                        paddingHorizontal: 4,
                        borderWidth: 1.5,
                      },
                      t.atoms.bg_contrast_25,
                      t.atoms.border_contrast_low,
                      t.atoms.shadow_sm,
                    ]}>
                    <Text
                      style={[
                        a.text_xs,
                        a.font_bold,
                        t.atoms.text,
                        {lineHeight: RANK_SIZE - 3},
                      ]}>
                      {l({
                        message: `#${rank}`,
                        comment: 'Rank of an app in a ranked list, e.g. “#1”.',
                      })}
                    </Text>
                  </View>
                ) : undefined}
              </View>
              <View style={[a.flex_1, a.gap_2xs]}>
                <Text numberOfLines={1} style={[a.text_md, a.leading_snug]}>
                  <Text style={[a.text_md, a.font_bold, t.atoms.text]}>
                    {app.title}
                  </Text>
                  {category ? (
                    <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                      {` · ${category}`}
                    </Text>
                  ) : undefined}
                </Text>
                {app.description ? (
                  <Text
                    numberOfLines={1}
                    style={[
                      a.text_sm,
                      a.leading_snug,
                      t.atoms.text_contrast_medium,
                    ]}>
                    {app.description}
                  </Text>
                ) : undefined}
              </View>
              {knownFollowers && shouldShowKnownFollowers(knownFollowers) ? (
                <FacePile
                  profiles={
                    shouldShowFollowedByText(display)
                      ? knownFollowers.followers
                      : knownFollowers.followers.slice(0, 3)
                  }
                  count={
                    shouldShowFollowedByText(display)
                      ? knownFollowers.count
                      : undefined
                  }
                  borderColor={bg.backgroundColor}
                />
              ) : undefined}
            </View>
          )
        }}
      </Button>
      <AppDialog control={control} app={app} metric={metric} />
    </>
  )
}
