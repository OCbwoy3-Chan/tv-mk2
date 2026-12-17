import {useMemo} from 'react'
import {View} from 'react-native'
import Animated, {FadeIn, useAnimatedStyle} from 'react-native-reanimated'
import {AtUri} from '@atproto/syntax'
import {RichText as RichTextAPI} from '@bsky/sdk/richtext'
import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {HITSLOP_10} from '#/lib/constants'
import {useOpenComposer} from '#/lib/hooks/useOpenComposer'
import {type NavigationProp} from '#/lib/routes/types'
import {getShapeStyle} from '#/lib/shapes'
import {POST_TOMBSTONE, usePostShadow} from '#/state/cache/post-shadow'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {type OnPostSuccessData} from '#/state/shell/composer'
import {useShellLayout} from '#/state/shell/shell-layout'
import {READER_BAR_ACTIONS} from '#/screens/PostThread/const'
import {type ThreadPostItem} from '#/screens/PostThread/reader'
import {atoms as a, useGutters, useTheme} from '#/alf'
import {Button} from '#/components/Button'
import {SquareArrowTopRight_Stroke2_Corner0_Rounded as OpenIcon} from '#/components/icons/Square'
import * as Layout from '#/components/Layout'
import {PostControls} from '#/components/PostControls'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'

/** Matches the screen header's height. */
const READER_BAR_HEIGHT = 52

/**
 * The room to leave under the reader thread's content so the bar doesn't
 * cover its end.
 */
export const READER_BAR_SPACE = READER_BAR_HEIGHT + 16

/**
 * Bar docked at the bottom of the reader view, like the header at the top:
 * the focused post's place in the thread, its actions, and a way back into
 * the normal thread view at that post. On phones it sits where the reply
 * prompt would be.
 */
export function ReaderBar({
  part,
  position,
  total,
  threadgateRecord,
  onPostSuccess,
}: {
  part: ThreadPostItem
  /** The 1-based position of `part` in the reader thread. */
  position: number
  total: number
  threadgateRecord?: app.bsky.feed.threadgate.Main
  onPostSuccess?: (data: OnPostSuccessData) => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const {footerHeight} = useShellLayout()
  const navigation = useNavigation<NavigationProp>()
  const {openComposer} = useOpenComposer()
  const post = usePostShadow(part.value.post)
  const record = part.value.post.record
  const richText = useMemo(
    () => new RichTextAPI({text: record.text, facets: record.facets}),
    [record],
  )

  const gutters = useGutters([0, 'base'])
  const enableSquareButtons = useEnableSquareButtons()
  const animatedStyle = useAnimatedStyle(() => ({
    bottom: footerHeight.get(),
  }))

  if (post === POST_TOMBSTONE) return null

  const onPressReply = () => {
    openComposer({
      replyTo: {
        uri: post.uri,
        cid: post.cid,
        text: record.text,
        facets: record.facets,
        author: post.author,
        embed: post.embed,
        moderation: part.moderation,
        langs: record.langs,
      },
      onPostSuccess,
      logContext: 'PostReply',
    })
  }

  const onPressOpen = () => {
    navigation.push('PostThread', {
      name: post.author.did,
      rkey: new AtUri(post.uri).rkey,
    })
  }

  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      pointerEvents="box-none"
      style={[a.fixed, a.left_0, a.right_0, animatedStyle]}>
      {/* Lines up with the header and the center column */}
      <Layout.Center>
        <View
          {...{
            dataSet: {keyboardNavigationActionsTarget: READER_BAR_ACTIONS},
          }}
          style={[
            a.flex_row,
            a.align_center,
            a.gap_md,
            a.border_t,
            gutters,
            a.py_xs,
            {minHeight: READER_BAR_HEIGHT},
            t.atoms.bg,
            t.atoms.border_contrast_low,
          ]}>
          <PostControls
            /*
             * A fresh instance per post, so moving to a post that's liked or
             * reposted doesn't play the animation for toggling it
             */
            key={post.uri}
            style={[a.flex_1, a.pt_0]}
            post={post}
            record={record}
            richText={richText}
            onPressReply={onPressReply}
            logContext="PostThreadItem"
            threadgateRecord={threadgateRecord}
            postNumbering={part.value}
            hideMenu
            leading={
              /*
               * The post's number and opening it share one button, so it
               * reads as "this post" and says which post opens
               */
              <Button
                testID="readerBarOpenBtn"
                label={l({
                  message: `Open post ${position} of ${total} in thread`,
                  comment:
                    'Reader bar button showing the focused post number, opens it in the normal thread view',
                })}
                onPress={onPressOpen}
                hitSlop={HITSLOP_10}
                style={[
                  a.flex_row,
                  a.align_center,
                  a.gap_xs,
                  a.pl_sm,
                  a.pr_xs,
                  a.py_2xs,
                  a.border,
                  getShapeStyle(
                    enableSquareButtons,
                    a.rounded_sm,
                    a.rounded_full,
                  ),
                  t.atoms.border_contrast_low,
                ]}>
                {({hovered, pressed}) => (
                  <>
                    <Text
                      style={[
                        a.text_md,
                        a.font_semi_bold,
                        hovered || pressed
                          ? t.atoms.text
                          : t.atoms.text_contrast_medium,
                        {fontVariant: ['tabular-nums']},
                      ]}>
                      {position}
                    </Text>
                    <OpenIcon
                      size="sm"
                      style={[
                        hovered || pressed
                          ? t.atoms.text
                          : t.atoms.text_contrast_medium,
                      ]}
                    />
                  </>
                )}
              </Button>
            }
          />
        </View>
      </Layout.Center>
    </Animated.View>
  )
}
