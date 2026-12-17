import {type StyleProp, Text, type TextStyle, View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {atoms as a, ios, platform, useTheme} from '#/alf'
import {useNativeFontScale} from '#/alf/util/dimensions'
import {Text as TypographyText} from '#/components/Typography'
import {type app} from '#/lexicons'

/**
 * Map of Android font scale values to inline offsets.
 */
const ANDROID_INLINE_OFFSETS = [
  [0.85, 2],
  [1, 4],
  [1.15, 6],
  [1.3, 8],
  [1.5, 10],
  [1.8, 12],
  [2, 14],
] as const

/**
 * Max amount the inline badge is nudged below the text baseline. Android's
 * containing `RichText` reserves matching room via `suffixOffset`.
 */
export const POST_NUMBER_INLINE_OFFSET = 14

/**
 * Descent of the iOS system font (SF Pro), as a fraction of the font size.
 */
const IOS_SYSTEM_FONT_DESCENT = 0.2412

function getAndroidInlineOffset(fontScale: number) {
  return ANDROID_INLINE_OFFSETS.reduce((nearest, candidate) =>
    Math.abs(candidate[0] - fontScale) < Math.abs(nearest[0] - fontScale)
      ? candidate
      : nearest,
  )[1]
}

export type ThreadItemPostNumbering = Pick<
  app.bsky.unspecced.defs.ThreadItemPost,
  'opThreadPostIndex' | 'opThreadPostCount'
>

export function useHasThreadItemPostNumber(
  value: ThreadItemPostNumbering | undefined,
) {
  const index = value?.opThreadPostIndex
  const count = value?.opThreadPostCount

  return (
    index !== undefined &&
    count !== undefined &&
    index >= 1 &&
    count >= 1 &&
    index <= count
  )
}

export function ThreadItemPostNumber({
  value,
  inline = true,
}: {
  value: ThreadItemPostNumbering | undefined
  inline?: boolean
}) {
  const t = useTheme()
  const square = useEnableSquareButtons()
  const {t: l} = useLingui()
  const nativeFontScale = useNativeFontScale()
  const shouldRender = useHasThreadItemPostNumber(value)
  const index = value?.opThreadPostIndex
  const count = value?.opThreadPostCount

  if (!shouldRender) {
    return null
  }

  return (
    <View
      style={[
        a.flex_shrink_0,
        square ? a.rounded_xs : a.rounded_full,
        t.atoms.bg_contrast_50,
        !inline && a.self_start,
        ios(a.py_2xs),
        {
          paddingLeft: 5,
          paddingRight: 5,
        },
        inline
          ? platform({
              android: {
                /*
                 * Android aligns the inline view's bottom to the surrounding
                 * text baseline.
                 * We want it to align the inline view's child/text baseline.
                 */
                transform: [
                  {translateY: getAndroidInlineOffset(nativeFontScale)},
                ],
              },
              ios: {
                /*
                 * Like Android, iOS puts the inline view's bottom on the
                 * text baseline (with our inline-view-baseline RN patch).
                 * Move it down by the padding plus the descent of the badge
                 * text so the two baselines line up.
                 */
                transform: [
                  {
                    translateY:
                      a.py_2xs.paddingBottom +
                      a.text_xs.fontSize *
                        nativeFontScale *
                        IOS_SYSTEM_FONT_DESCENT,
                  },
                ],
              },
              web: {
                /*
                 * Inline views inherit the surrounding line height on web. Keep
                 * the badge at its usual size when emoji-only text enlarges it.
                 */
                lineHeight: a.text_xs.fontSize * a.leading_normal.lineHeight,
              },
            })
          : {top: -2, marginBottom: -2},
      ]}>
      <Text
        accessibilityLabel={l({
          message: `Post ${index} of ${count}`,
          context: 'post-number-in-thread',
          comment:
            "Screen reader label indicating post count in a thread, e.g., the 3rd post of 5 total is 'Post 3 of 5'",
        })}
        accessibilityHint=""
        style={[
          a.text_xs,
          a.font_medium,
          t.atoms.text_contrast_medium,
          {
            fontVariant: ['tabular-nums'],
          },
        ]}>
        <Trans
          context="post-number-in-thread"
          comment="Badge indicating post count in a thread, e.g., the 3rd post of 5 total is '3/5'">
          {index}/{count}
        </Trans>
      </Text>
    </View>
  )
}

/**
 * A post's place in its author's thread as plain muted text, e.g. "3/5", for
 * posts without an avatar column, at the end of their header.
 */
export function ThreadItemPostNumberText({
  value,
  style,
}: {
  value: ThreadItemPostNumbering | undefined
  style?: StyleProp<TextStyle>
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const shouldRender = useHasThreadItemPostNumber(value)
  if (!shouldRender) return null
  const index = value?.opThreadPostIndex
  const count = value?.opThreadPostCount

  return (
    <TypographyText
      accessibilityLabel={l({
        message: `Post ${index} of ${count}`,
        context: 'post-number-in-thread',
        comment:
          "Screen reader label indicating post count in a thread, e.g., the 3rd post of 5 total is 'Post 3 of 5'",
      })}
      accessibilityHint=""
      numberOfLines={1}
      style={[
        a.text_sm,
        a.font_medium,
        a.flex_shrink_0,
        t.atoms.text_contrast_medium,
        {fontVariant: ['tabular-nums']},
        style,
      ]}>
      <Trans
        context="post-number-in-thread"
        comment="Badge indicating post count in a thread, e.g., the 3rd post of 5 total is '3/5'">
        {index}/{count}
      </Trans>
    </TypographyText>
  )
}

/**
 * How far past the avatar's edges the number under it may reach, into the
 * column's padding, e.g. for "118/120" under a 34px avatar.
 */
const UNDER_AVATAR_OVERHANG = 8

/**
 * A post's place in its author's thread, e.g. "3/5", centred under its
 * avatar. It never widens the column: anything wider than the avatar
 * overflows evenly into the padding either side.
 */
export function ThreadItemPostNumberUnderAvatar({
  value,
  avatarSize,
}: {
  value: ThreadItemPostNumbering | undefined
  avatarSize: number
}) {
  const shouldRender = useHasThreadItemPostNumber(value)
  if (!shouldRender) return null

  return (
    <View style={[a.align_center, {marginTop: 6, width: avatarSize}]}>
      <ThreadItemPostNumberText
        value={value}
        style={[
          a.text_xs,
          a.text_center,
          {width: avatarSize + UNDER_AVATAR_OVERHANG * 2},
        ]}
      />
    </View>
  )
}
