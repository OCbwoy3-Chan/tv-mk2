import {useMemo} from 'react'
import {View} from 'react-native'
import Svg, {Circle, Path} from 'react-native-svg'
import {AtUri} from '@atproto/syntax'
import {useLingui} from '@lingui/react/macro'

import {makeProfileLink} from '#/lib/routes/links'
import {useCompactPosts} from '#/state/preferences/compact-posts'
import {
  type ThreadItemPostNumbering,
  useHasThreadItemPostNumber,
} from '#/screens/PostThread/components/ThreadItemPostNumber'
import {atoms as a, select, useTheme} from '#/alf'
import {PageText_Stroke2_Corner0_Rounded as PageText} from '#/components/icons/PageText'
import {Link} from '#/components/Link'
import {SubtleHover} from '#/components/SubtleHover'
import {Text} from '#/components/Typography'

export function ViewFullThread({
  root: {uri, postNumbering},
}: {
  root: {uri: string; postNumbering?: ThreadItemPostNumbering}
}) {
  const showReader = useHasThreadItemPostNumber(postNumbering)
  const t = useTheme()
  const compactPosts = useCompactPosts()
  const itemHref = useMemo(() => {
    const urip = new AtUri(uri)
    return makeProfileLink({did: urip.hostname, handle: ''}, 'post', urip.rkey)
  }, [uri])
  const {t: l} = useLingui()

  const fullThreadLabel = l`View full thread`
  const readerLabel = l`Read thread`

  return (
    <View style={[a.flex_row, a.flex_wrap]}>
      <Link
        to={itemHref}
        label={fullThreadLabel}
        testID="viewFullThread"
        style={[
          a.flex_row,
          a.flex_grow,
          a.flex_shrink,
          a.align_center,
          a.pr_sm,
          {
            gap: compactPosts ? 8 : 10,
            paddingLeft: compactPosts ? 16 : 18,
          },
        ]}>
        {({hovered}) => (
          <>
            <SubtleHover hover={hovered} />
            {/* Top-aligned, so its line meets the post's reply line above */}
            <View
              style={[
                a.self_start,
                a.align_center,
                {width: compactPosts ? 34 : 42},
              ]}>
              <Svg width="4" height="40">
                <Path
                  d="M2 0V7 M2 33V40"
                  stroke={select(t.name, {
                    light: t.palette.contrast_100,
                    dim: t.palette.contrast_200,
                    dark: t.palette.contrast_200,
                  })}
                  strokeWidth="2"
                />
                <Circle cx="2" cy="14" r="1.5" fill={t.palette.contrast_200} />
                <Circle cx="2" cy="20" r="1.5" fill={t.palette.contrast_200} />
                <Circle cx="2" cy="26" r="1.5" fill={t.palette.contrast_200} />
              </Svg>
            </View>
            <Text style={[a.flex_shrink, a.text_md, t.atoms.text_link]}>
              {fullThreadLabel}
            </Text>
          </>
        )}
      </Link>
      {showReader && (
        <Link
          to={`${itemHref}?view=reader`}
          label={readerLabel}
          testID="readThread"
          style={[
            a.flex_row,
            a.flex_shrink,
            a.align_center,
            a.gap_xs,
            a.px_lg,
            {minHeight: 40, marginLeft: 'auto'},
          ]}>
          {({hovered}) => (
            <>
              <SubtleHover hover={hovered} />
              <PageText size="sm" fill={t.atoms.text_contrast_medium.color} />
              <Text
                style={[
                  a.flex_shrink,
                  a.text_sm,
                  t.atoms.text_contrast_medium,
                ]}>
                {readerLabel}
              </Text>
            </>
          )}
        </Link>
      )}
    </View>
  )
}
