import {type StyleProp, type TextStyle} from 'react-native'
import {moderateProfile} from '@bsky/sdk/moderation'
import {type I18n} from '@lingui/core'
import {defineMessage} from '@lingui/core/macro'
import {useLingui} from '@lingui/react/macro'

import {dateDiff, formatDateDiff} from '#/lib/hooks/useTimeAgo'
import {makeProfileLink} from '#/lib/routes/links'
import {forceLTR} from '#/lib/strings/bidi'
import {getAuthorPrimaryName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {niceDate} from '#/lib/strings/time'
import {useHideDisplayNames} from '#/state/preferences/hide-display-names'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {TimeElapsed} from '#/view/com/util/TimeElapsed'
import {atoms as a, select, useTheme, web} from '#/alf'
import {HoverTooltip} from '#/components/HoverTooltip'
import {InlineLinkText} from '#/components/Link'
import {ProfileBadges} from '#/components/ProfileBadges'
import {ProfileHoverCard} from '#/components/ProfileHoverCard'
import {Text} from '#/components/Typography'
import {useNameGradient, useNameStyle} from '#/deltas/feat/avatarDecorations'
import type * as bsky from '#/types/bsky'

/**
 * The headline sentence of a row, e.g. "**alice** and **3 others** liked
 * your post". Compose it from `Item.Name` and `Item.Strong` inside a
 * `<Trans>`, so that translators get the whole sentence.
 */
export function PrimaryText({
  style,
  children,
}: {
  style?: StyleProp<TextStyle>
  children: React.ReactNode
}) {
  const t = useTheme()
  return (
    <Text emoji style={[a.text_md, a.leading_snug, t.atoms.text, style]}>
      {children}
    </Text>
  )
}

/**
 * Muted supporting text, e.g. a preview of the post that was liked.
 */
export function SecondaryText({
  numberOfLines,
  style,
  children,
}: {
  numberOfLines?: number
  style?: StyleProp<TextStyle>
  children: React.ReactNode
}) {
  const t = useTheme()
  return (
    <Text
      emoji
      numberOfLines={numberOfLines}
      style={[a.text_md, a.leading_snug, t.atoms.text_contrast_medium, style]}>
      {children}
    </Text>
  )
}

/**
 * Emphasised inline text within `Item.PrimaryText`, e.g. "**3 others**".
 * Pass `style` to match smaller text around it, e.g. its size.
 */
export function Strong({
  children,
  style,
}: {
  children: React.ReactNode
  style?: StyleProp<TextStyle>
}) {
  return (
    <Text emoji style={[a.text_md, a.leading_snug, a.font_semi_bold, style]}>
      {children}
    </Text>
  )
}

/**
 * Display name for a profile, respecting moderation, and falling back to the
 * handle if the name is empty or hidden.
 */
export function useDisplayName(profile: bsky.profile.AnyProfileView) {
  const hideDisplayNames = useHideDisplayNames()
  const moderationOpts = useModerationOpts()
  const moderation = moderationOpts
    ? moderateProfile(profile, moderationOpts)
    : undefined
  return (
    getAuthorPrimaryName(profile, {
      hideDisplayNames,
      moderation: moderation?.ui('displayName'),
    }) || sanitizeHandle(profile.handle)
  )
}

/**
 * A profile's name inside `Item.PrimaryText`. Links to their profile and
 * shows a hover card on web.
 */
export function Name({profile}: {profile: bsky.profile.AnyProfileView}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const name = useDisplayName(profile)
  const moderationOpts = useModerationOpts()
  const hideDisplayNames = useHideDisplayNames()
  const decorated =
    !!moderationOpts &&
    !hideDisplayNames &&
    !moderateProfile(profile, moderationOpts).ui('displayName').blur
  const gradient = useNameGradient(profile.did)
  const nameStyle = useNameStyle(profile.did)

  return (
    <ProfileHoverCard did={profile.did} inline>
      <InlineLinkText
        to={makeProfileLink(profile)}
        label={l`Go to ${name}’s profile`}
        disableMismatchWarning
        disableUnderline
        emoji
        style={[
          a.text_md,
          a.leading_snug,
          a.font_semi_bold,
          t.atoms.text,
          web({direction: 'ltr', unicodeBidi: 'isolate'}),
        ]}>
        <Text
          emoji
          gradient={decorated ? gradient : undefined}
          style={[
            a.text_md,
            a.leading_snug,
            a.font_semi_bold,
            t.atoms.text,
            decorated && nameStyle,
          ]}>
          {forceLTR(name)}
        </Text>
        <ProfileBadges
          profile={profile}
          size="sm"
          inline
        />
      </InlineLinkText>
    </ProfileHoverCard>
  )
}

/**
 * How long ago a notification happened, as narrowly as possible to fit
 * under the row's avatar, e.g. "7m" or "2y".
 */
function formatTimeNarrow(i18n: I18n, timestamp: string) {
  const diff = dateDiff(timestamp, Date.now())
  if (diff.unit === 'month' && diff.value >= 12) {
    const years = Math.floor(diff.value / 12)
    return i18n._(
      defineMessage({
        message: `${years}y`,
        comment: 'How many years have passed, displayed in a narrow form',
      }),
    )
  }
  return formatDateDiff({diff, i18n})
}

/**
 * Relative time a notification happened, e.g. "7m", shown under the row's
 * avatar or icon. Shows the full date on hover on web.
 */
export function Timestamp({date}: {date: string}) {
  const t = useTheme()
  const {i18n} = useLingui()
  /*
   * The dark themes use `contrast_500` (`#667B99` in dark, per design), as
   * the lower steps are too faint against them, especially on the unread tint.
   */
  const color = select(t.name, {
    light: t.palette.contrast_400,
    dim: t.palette.contrast_500,
    dark: t.palette.contrast_500,
  })

  return (
    <TimeElapsed timestamp={date} timeToString={formatTimeNarrow}>
      {({timeElapsed}) => (
        <HoverTooltip label={niceDate(i18n, date)}>
          <Text
            numberOfLines={1}
            style={[
              a.text_sm,
              a.text_center,
              t.atoms.text_contrast_low,
              {color},
            ]}>
            {timeElapsed}
          </Text>
        </HoverTooltip>
      )}
    </TimeElapsed>
  )
}
